import { LEGEND } from '../../data/weapons';
import { codeOf } from '../discipline';
import { applyEventChoice, EVENT } from '../events';
import { markGuide } from '../guide';
import { GENERATED_MAX, bandStage } from '../foeRealm';
import { isRefusal, lethalQuest, TWIST_CHOICES } from '../quests';
import { MISC_ARTS, SECT, SECTS, realmName, statCap } from '../rules';
import { chronicle, notify, withWorldRng } from '../state';
import { type GameState, type Person, type Quest, type QuestChoice, type Tag, type Weapon } from '../types';
import { PLAYER_ID } from './player';
import { addFame, applyTags, block, busy, grantTitle, injuredBlock, isInjured, updateRank } from './common';
import { learnRaw } from './sect';
import { applyAffair } from './affairs';
import { addItem } from './equipment';
import type { AfterSpec } from '../aftermath';
import { type FightOutcome, TOURNEY_HEAL, fight, groupFight, killPlayer, makeEnemy, makeHorde, nextRoundHp, recordStrongest } from './battle';

// ───────── 의뢰 ─────────
export function acceptQuest(s: GameState, q: Quest): string | null {
  const b = block(s); if (b) return b;
  const p = s.player;
  if (p.activeQuests.length >= 5) return '맡은 의뢰가 너무 많다';
  if (p.activeQuests.some((x) => x.id === q.id)) return '이미 맡았다';
  p.activeQuests.push(q);
  markGuide(s, 'accept');
  const board = s.world.boards[q.regionId];
  if (board) board.quests = board.quests.filter((x) => x.id !== q.id);
  return null;
}

export interface QuestResult {
  text: string[];
  fight?: FightOutcome;
  twist?: boolean;
  silver: number;
  fame: number;
  tags: Partial<Record<Tag, number>>;
  success: boolean;
}

function statCheck(s: GameState, q: Quest, kind: NonNullable<QuestChoice['check']>) {
  const p = s.player;
  const v = p.stats[kind === 'luck' ? 'luck' : kind];
  const need = kind === 'luck' ? 30 : statCap(q.enemyStage) * 0.6;
  const chance = Math.max(0.2, Math.min(0.95, 0.5 * (v / need) + (kind === 'luck' ? 0.3 : 0.1)));
  return withWorldRng(s, (r) => r.chance(chance));
}

export function resolveQuest(s: GameState, questId: string, choiceIdx: number, twistChoice = false): QuestResult | string {
  const b = block(s); if (b) return b;
  const p = s.player;
  const q = p.activeQuests.find((x) => x.id === questId);
  if (!q) return '맡은 의뢰가 아니다';
  const choice = (twistChoice ? TWIST_CHOICES : q.choices)[choiceIdx];
  if (!choice) return '잘못된 선택';
  if (choice.fight && isInjured(s)) return injuredBlock(s)!;
  const res: QuestResult = { text: [], silver: 0, fame: 0, tags: {}, success: true };

  // 반전 확인: 20% 확률로 산적이 굶주린 농민이었다
  if (choice.twist) {
    const twist = withWorldRng(s, (r) => r.chance(0.2));
    if (twist) { res.twist = true; res.text.push('캐보니 산적들은 굶주린 농민이었다. 새 선택지가 열렸다.'); return res; }
    res.text.push('딱히 사연은 없었다. 그냥 도적일 뿐이다.');
    return res;
  }

  const lethal = choice.lethal || lethalQuest(q, p.stage);
  if (choice.fight && q.eventId === 'tournament') return tournamentRun(s, q);
  if (choice.fight && q.legendId) return legendTrial(s, q);
  if (choice.fight) {
    const enemy = questEnemy(s, q);
    const horde = questHorde(s, q);
    const after = questAfter(q, choice, lethal);
    const out = horde ? groupFight(s, horde, { lethal, after }) : fight(s, enemy, { lethal, duel: q.type === 'duel', after });
    res.fight = out;
    res.success = out.won;
    res.text.push(out.text);
    if (out.died) { killPlayer(s, `${q.title}에서 ${enemy.name}에게 쓰러졌다.`, true); finishQuest(s, q); return res; }
    if (q.type === 'duel' && q.enemySectId && out.won) recordStrongest(s, q.enemySectId, enemy);
  } else if (choice.check) {
    res.success = statCheck(s, q, choice.check);
    res.text.push(res.success ? '뜻대로 해냈다.' : '일이 틀어졌다.');
  }

  if (q.eventId) applyEventChoice(s, q.eventId, choiceIdx, res.success);
  if (q.affair && !twistChoice) res.text.push(...applyAffair(s, q, choiceIdx, res.success));

  // 실패해도 선택 자체의 태그는 붙는다 (싸우다 진 것은 살생이 아니다)
  const tags = { ...choice.tags };
  if (choice.fight && !res.success) for (const k of Object.keys(tags) as Tag[]) if (k.startsWith('kill_')) delete tags[k];
  if (q.type === 'duel' || q.type === 'mission') tags.duel = q.type === 'duel' ? 1 : tags.duel;
  if (q.enemySectId && p.membership?.sectId === q.enemySectId) for (const k of ['kill_orthodox', 'kill_evil'] as Tag[]) if (tags[k]) { tags.kill_samesect = tags[k]; delete tags[k]; }
  // 처분을 고르는 중이면 살생 태그는 숨통을 끊을 때까지 미룬다
  if (p.aftermath && res.success) {
    const kt: Partial<Record<Tag, number>> = {};
    for (const k of Object.keys(tags) as Tag[]) if (k.startsWith('kill_')) { kt[k] = tags[k]; delete tags[k]; }
    p.aftermath.killTags = kt;
  }
  res.tags = tags;

  if (res.success) {
    if (choice.reward < 0) { const cost = Math.round(q.silver * 0.8); p.silver = Math.max(0, p.silver - cost); res.text.push(`은자 ${cost}냥을 풀었다.`); }
    res.silver = Math.max(0, Math.round(q.silver * choice.reward));
    res.fame = choice.reward === 0 && !choice.fight && !Object.keys(tags).length ? 0 : q.fame;
    p.silver += res.silver;
    const encouraged = !p.membership || Object.keys(tags).some((t) => codeOf(SECT[p.membership!.sectId]).encouraged.includes(t as Tag));
    const forbidden = p.membership && Object.keys(tags).some((t) => t in codeOf(SECT[p.membership!.sectId]).forbidden);
    res.fame = Math.max(1, Math.round(res.fame * Math.max(0.1, 1 - p.fame / 10000))); // 이름이 날수록 작은 의뢰로는 명성이 덜 오른다
    addFame(s, res.fame, false);
    if (p.membership && !forbidden) { p.membership.sectFame = Math.min(1000, p.membership.sectFame + (encouraged ? res.fame * 2 : res.fame / 2)); updateRank(s); }
    if (res.silver) res.text.push(`은자 ${res.silver}냥과 강호 명성 ${res.fame}을 얻었다.`);
    // 문파의 부탁을 들어주면 그 문파와 가까워지고, 상대 문파와는 멀어진다
    if (q.patronId && s.world.sects[q.patronId]) {
      const pt = s.world.sects[q.patronId];
      pt.relation = Math.min(100, pt.relation + 12);
      if (q.enemySectId && s.world.sects[q.enemySectId]) s.world.sects[q.enemySectId].relation = Math.max(-100, s.world.sects[q.enemySectId].relation - 8);
      res.text.push(`${SECT[q.patronId].name}이(가) 이 일을 잊지 않겠다고 전해 왔다.`);
    }
    // 기연 확률 = 2% + 행운÷50 (%), 탐색은 3배
    const luckChance = (0.02 + p.stats.luck / 5000) * (q.type === 'explore' ? 3 : 1);
    if (withWorldRng(s, (r) => r.chance(luckChance))) res.text.push(fortune(s));
  } else res.text.push('의뢰를 이루지 못했다.');

  if (q.type === 'mission') {
    const m = p.membership; // 임무를 들고 있는 사이 파문됐으면 넘어간다
    if (isRefusal(choice) && m) {
      m.missionRefused++;
      if (m.missionRefused >= 2) { applyTags(s, { disobey: 1 }); m.missionRefused = 0; notify(s, '태만', '문파 임무를 두 번 연속 거절해 경고를 받았다.', 'warn', true); if (p.membership) m.warnings = Math.max(1, m.warnings); } // applyTags에서 파문될 수 있다
    } else if (m) m.missionRefused = 0;
  }
  applyTags(s, tags, choice.align);
  busy(s, q.days, q.title);
  finishQuest(s, q);
  markGuide(s, 'resolve');
  return res;
}

/** 의뢰 싸움의 처분 정보: 우두머리 일은 그 성격대로, 나머지는 생사결·비무·일반 */
function questAfter(q: Quest, choice: QuestChoice, lethal: boolean): AfterSpec {
  const AFFAIR: Partial<Record<string, AfterSpec['kind']>> = { rebellion: 'usurp', challenger: 'duel', alliance: 'conquer' };
  const kind = (q.affair && AFFAIR[q.affair]) || (lethal ? 'lethal' : q.type === 'duel' ? 'duel' : 'fight');
  const foeKind = ({ civilian: 'civilian', orthodox: 'righteous', evil: 'evil', samesect: 'samesect' } as const)[q.enemyKind as 'civilian'];
  return { kind, foeKind, title: q.title, fate: choice.fate };
}

export const ROUND_NAMES = ['예선', '준결승', '결승'];
/** 무림대회 상대 셋: 한 번 정하면 의뢰에 붙여 두어 직접 싸울 때와 결과가 같다 */
export function tournamentBracket(s: GameState, q: Quest): Person[] {
  const p = s.player;
  // 참가자는 지어낸 고수라 화경 극을 넘지 않는다 (foeRealm.ts)
  q.bracket ??= [0, 1, 2].map((round) => makeEnemy(s, bandStage(p.stage, round - 1 + withWorldRng(s, (r) => r.int(0, 1)), 'tournament'), withWorldRng(s, (r) => r.pick(SECTS).id)));
  return q.bracket;
}

function tournamentRun(s: GameState, q: Quest): QuestResult {
  const p = s.player;
  const res: QuestResult = { text: [], silver: 0, fame: 0, tags: { duel: 3 }, success: true };
  if (p.regionId !== 'henan') return { ...res, success: false, text: ['무림대회는 하남에서 열린다. 먼저 하남으로 가야 한다.'] };
  let hp0: number | undefined;
  for (const [round, e] of tournamentBracket(s, q).entries()) {
    const out = fight(s, e, { duel: true, hp0, after: round === 2 ? { kind: 'duel', title: '무림대회 결승' } : undefined });
    res.fight = out;
    res.text.push(`${ROUND_NAMES[round]}: ${out.text}`);
    if (!out.won) { res.success = false; break; }
    hp0 = nextRoundHp(out.result);
    if (round < 2) res.text.push(`숨을 고르고 기력을 조금 되찾았다 (체력 +${Math.round(TOURNEY_HEAL * 100)}%).`);
  }
  if (res.success) {
    res.silver = q.silver; res.fame = q.fame;
    p.silver += q.silver; addFame(s, q.fame);
    grantTitle(s, '무림대회 우승');
    chronicle(s, `${p.name}이(가) 무림대회에서 우승했다.`, true, true);
  }
  applyTags(s, res.tags);
  busy(s, q.days, '무림대회');
  finishQuest(s, q);
  return res;
}

function legendTrial(s: GameState, q: Quest): QuestResult {
  const p = s.player;
  const l = LEGEND[q.legendId!];
  const res: QuestResult = { text: [], silver: 0, fame: 0, tags: {}, success: false };
  if (l.id === 'breaksky' && p.weapon) return { ...res, text: ['맨손으로만 시련을 통과할 수 있다. 병기를 내려놓아야 한다.'] };
  if (l.id === 'heavenfan' && p.stats.int < 200) return { ...res, text: ['지식 200 이상이어야 시험을 받는다.'] };
  const guardian = questEnemy(s, q);
  const out = fight(s, guardian, { lethal: false });
  res.fight = out;
  res.text.push(out.text);
  busy(s, q.days, '전설의 시련');
  if (out.won) {
    res.success = true;
    const w: Weapon = { uid: `w${s.world.nextId++}`, kind: l.kind, grade: 4, legendId: l.id, name: l.name };
    p.inventory.push(w);
    s.world.legendOwner[l.id] = PLAYER_ID;
    if (!p.legendsSeen.includes(l.id)) p.legendsSeen.push(l.id);
    addFame(s, q.fame);
    res.fame = q.fame;
    res.text.push(`${l.name}을(를) 손에 넣었다! ${p.stage < l.reqStage ? `아직 봉인되어 있다. ${realmName(l.reqStage)}에 이르면 깨어난다.` : l.effectText}`);
    notify(s, '전설 병기', `${l.name}을(를) 얻었다.`, 'good', true);
    chronicle(s, `${p.name}이(가) 전설의 병기 ${l.name}을(를) 얻었다.`, true, true);
    finishQuest(s, q);
  }
  return res;
}

/** 의뢰의 상대. 한 번 만들면 의뢰에 붙여 두어 수동 전투와 결과가 같은 상대가 된다 */
export function questEnemy(s: GameState, q: Quest): Person {
  // 세상 인물이 상대면 그 사람 그대로 (그동안 자랐거나 다쳤을 수 있다). 이미 죽었으면 같은 문파의 이름 없는 고수가 대신 나온다
  if (q.enemyId) {
    const live = s.world.people[q.enemyId];
    if (live?.alive) return live;
    delete q.enemyId;
    q.enemyStage = Math.min(GENERATED_MAX, q.enemyStage);
  }
  if (q.enemy) return q.enemy;
  let e = q.eventId ? EVENT_PERSON(s, q) : null;
  if (!e && q.legendId) { e = makeEnemy(s, q.enemyStage, null, 'sword', 'guardian'); e.name = `${LEGEND[q.legendId].name}의 수호자`; }
  e ??= makeEnemy(s, q.enemyStage, q.enemySectId, q.enemyFamily, q.enemyKind === 'beast' ? 'beast' : 'wanderer');
  if (q.enemyKind === 'beast') { e.name = q.target; e.role = 'beast'; }
  q.enemy = e;
  return e;
}

/** 다대일 의뢰의 상대 무리 (첫째가 questEnemy). 다대일이 아니면 null. 한 번 만들면 의뢰에 붙여 둔다 */
export function questHorde(s: GameState, q: Quest): Person[] | null {
  if (!q.hordeSize || q.hordeSize < 2) return null;
  if (q.horde) return q.horde;
  const leader = questEnemy(s, q);
  q.horde = makeHorde(s, leader.stage, q.hordeSize, q.hordeKind ?? 'bandits', { leader, sectId: leader.sectId, family: q.enemyKind === 'beast' ? 'fist' : q.enemyFamily });
  return q.horde;
}

function EVENT_PERSON(s: GameState, q: Quest): Person | null {
  const ev = s.world.events.find((e) => e.uid === q.eventId);
  if (ev?.id === 'hidden_master' && ev.data?.personId) return s.world.people[ev.data.personId as string] ?? null;
  if (ev && EVENT[ev.id]) return null;
  return null;
}

function finishQuest(s: GameState, q: Quest) {
  s.player.activeQuests = s.player.activeQuests.filter((x) => x.id !== q.id);
}

export function abandonQuest(s: GameState, questId: string) {
  const q = s.player.activeQuests.find((x) => x.id === questId);
  if (!q) return;
  if (q.type === 'escort' || q.type === 'mission') applyTags(s, q.type === 'escort' ? { contract_break: 1 } : { disobey: 1 });
  finishQuest(s, q);
  notify(s, '의뢰 포기', `${q.title}을(를) 포기했다.`, 'warn');
}

// ───────── 기연 ─────────
export function fortune(s: GameState): string {
  const p = s.player;
  const roll = withWorldRng(s, (r) => r.next());
  if (roll < 0.3) { addItem(p, 'qipill'); return '기연! 동굴 속 옥함에서 선단 한 알을 얻었다.'; }
  if (roll < 0.45) { const k = withWorldRng(s, (r) => r.pick(['sense', 'intuition', 'aura', 'alert', 'bone'] as const)); p.special[k] = Math.min(300, p.special[k] + 20); return '기연! 은거 고수에게 한 수 가르침을 받아 깨달음을 얻었다.'; }
  if (roll < 0.6) {
    const missing = Object.entries(s.world.legendOwner).filter(([id, o]) => !o && (p.legendClues[id] ?? 0) < 3).map(([id]) => id);
    if (missing.length) {
      const id = withWorldRng(s, (r) => r.pick(missing));
      p.legendClues[id] = (p.legendClues[id] ?? 0) + 1;
      if (!p.legendHeard.includes(id)) p.legendHeard.push(id);
      return `기연! 전설 병기 ${LEGEND[id].name}의 단서를 얻었다. (${p.legendClues[id]}/3)`;
    }
  }
  if (roll < 0.7) {
    const hidden = SECTS.filter((x) => x.name === '무명곡' && !p.secretFound.includes(x.id));
    if (hidden.length) { p.secretFound.push(hidden[0].id); return '기연! 지도에 없는 골짜기, 무명곡으로 가는 길을 알게 되었다.'; }
  }
  if (roll < 0.8) { addItem(p, 'greatpill'); return '기연! 고인의 유해 곁에서 대환단을 얻었다.'; }
  if (roll < 0.9) {
    const art = withWorldRng(s, (r) => r.pick(MISC_ARTS.filter((a) => !p.arts.some((k) => k.artId === a.id))));
    if (art) { learnRaw(s, art.id, 30); return `기연! 떠돌이 고수의 비급으로 ${art.name}을(를) 익혔다.`; }
  }
  p.silver += 300;
  return '기연! 묻혀 있던 은자 300냥을 찾았다.';
}

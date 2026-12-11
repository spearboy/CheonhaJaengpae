// 플레이어 행동. 화면은 이 함수들만 부른다
import { FAMILY_WEAPON, GRADE_NAMES, GRADE_PRICE, LEGEND, WEAPON_TYPES, type WeaponGrade, type WeaponKind } from '../data/weapons';
import { REGION, REGIONS, WINTER_REGIONS, isWaterway } from '../data/world';
import { Battle, BATTLE_ITEMS, natureConflict, npcItems, type BattleResult } from './combat';
import { TAG_ALIGN, TAG_NAMES, canJoin, codeOf, judge } from './discipline';
import { applyEventChoice, EVENT } from './events';
import { masterWelcome } from './dialogue';
import { markGuide } from './guide';
import { makePerson, tierRank, typicalFill, zeroSpecial } from './people';
import { isRefusal, lethalQuest, TWIST_CHOICES } from './quests';
import type { Rng } from './rng';
import {
  ART, DAYS_PER_MONTH, MISC_ARTS, SECT, SECTS, STAGE_MONTHS, ageOf, artsOfSect, gradeLabel, leaderTitle, masteryCap, monthOf, realmIndex, realmName, statCap, tierOf, type Tier,
} from './rules';
import { chronicle, curMonth, notify, withWorldRng } from './state';
import type { ArtData, Expulsion, Fighter, GameState, Person, Player, Quest, QuestChoice, SuccessionOffer, Tag, Weapon } from './types';
import { computeTop10 } from './worldgen';

export const PLAYER_ID = 'player';

// ───────── 체질·출신 ─────────
export const CONSTITUTIONS: { id: string; name: string; desc: string; weight: number }[] = [
  { id: 'none', name: '평범한 체질', desc: '특별한 것이 없다', weight: 60 },
  { id: 'yinyang', name: '음양조화체', desc: '상반 심법 습득 확률 +30%p (영구)', weight: 6 },
  { id: 'heavenbone', name: '천골(天骨)', desc: '재능 최대 2.0. 수련이 매우 빠르다', weight: 4 },
  { id: 'diamond', name: '금강체', desc: '체력 +5, 노화가 5년 늦게 온다', weight: 8 },
  { id: 'innate', name: '선천진기', desc: '내공 +6', weight: 8 },
  { id: 'spirit', name: '영안(靈眼)', desc: '지식 +5, 감각 +20', weight: 8 },
  { id: 'nine_yin', name: '구음절맥', desc: '수명이 짧지만(−15년) 내공 성장 ×1.3', weight: 3 },
  { id: 'lucky', name: '복성(福星)', desc: '행운 +8', weight: 6 },
];
export const ORIGINS = {
  commoner: { name: '평민', desc: '평범한 농가 출신. 능력치 8~12, 은자 20', silver: 20 },
  clan: { name: '무가 출신', desc: '이름 있는 무가의 방계. 능력치 10~15, 은자 200', silver: 200 },
  orphan: { name: '고아', desc: '저잣거리에서 자랐다. 능력치 5~12, 행운 +5', silver: 0 },
  merchant: { name: '상인 집안', desc: '셈이 밝다. 지식 +4, 은자 600', silver: 600 },
} as const;

export const ITEMS: Record<string, { name: string; desc: string; price: number }> = {
  salve: { name: '금창약', desc: '외상 회복 기간을 절반으로', price: 30 },
  qipill: { name: '선단', desc: '내공 1년치. 상반 심법 판정 +10%p(1회)', price: 800 },
  greatpill: { name: '대환단', desc: '내공 10년치', price: 0 },
  map: { name: '낡은 지도', desc: '전설 병기의 단서', price: 0 },
  dart: { name: '비표', desc: '전투 중 던지는 암기. 민첩 비례 피해, 명중 90%', price: 5 },
  poison: { name: '독분', desc: '전투 중 상대를 중독시킨다 (3회 생명력 6%). 쓰면 독 사용으로 기록된다', price: 40 },
};

export function rollConstitution(r: Rng) {
  return r.weighted(CONSTITUTIONS.map((c) => [c.id, c.weight] as const));
}

export function createPlayer(r: Rng, opts: { name: string; origin: Player['origin']; constitution: string; regionId: string; month: number; generation?: 1 | 2 }): Player {
  const o = opts.origin;
  const lo = o === 'clan' ? 10 : o === 'orphan' ? 5 : 8, hi = o === 'clan' ? 15 : 12;
  const st = () => r.int(lo, hi);
  const stats = { con: st(), str: st(), agi: st(), int: st() + (o === 'merchant' ? 4 : 0), qi: st(), luck: r.int(5, 15) + (o === 'orphan' ? 5 : 0) };
  const special = zeroSpecial();
  let talent: Player['talent'] = r.weighted([[1, 55], [1.2, 30], [1.5, 15]] as const);
  let lifespan = r.int(60, 80), agingShift = 0;
  const c = opts.constitution;
  if (c === 'heavenbone') talent = 2;
  if (c === 'diamond') { stats.con += 5; agingShift += 5; }
  if (c === 'innate') stats.qi += 6;
  if (c === 'spirit') { stats.int += 5; special.sense += 20; }
  if (c === 'nine_yin') lifespan -= 15;
  if (c === 'lucky') stats.luck += 8;
  return {
    id: PLAYER_ID, name: opts.name, stage: 1, stats, special, arts: [], loadout: { attack: [null, null], move: null, mind: null, conds: [{ when: 'hp30', act: 'recover' }] },
    weapon: null, shield: null, sectId: null, role: 'wanderer', birthMonth: opts.month, lifespan, talent, alignment: 0, fame: 0, alive: true, wins: 0, losses: 0, agingShift,
    regionId: opts.regionId, silver: ORIGINS[o].silver, membership: null, pastSects: [], descents: 0, expulsions: [], rejoinCount: {}, tagTotals: {}, confiscated: {},
    inventory: [], items: [], titles: [], mainTitle: null, nickname: null, endings: [], origin: o, gender: 'm', constitution: c, activeQuests: [], travel: null, busyUntilDay: 0, busyLabel: '',
    seclusion: null, trainingFocus: 'inner', masteryTarget: null, enlightenProgress: 0, breakthroughReady: false, masterId: null, rivalIds: [], legendClues: {}, legendHeard: [],
    legendsSeen: [], tower: { best: 0, bestDays: null }, generation: opts.generation ?? 1, retired: false, combatsWon: 0, sectsVisited: [], ngPlus: 0, beatStrongest: [], secretFound: [],
  };
}

// ───────── 공통 도우미 ─────────
export const age = (s: GameState) => ageOf(s.player, curMonth(s));
export const isBusy = (s: GameState) => s.world.day < s.player.busyUntilDay || !!s.player.travel || !!s.player.seclusion;
export const isInjured = (s: GameState) => (s.player.injuryUntil ?? -1) > curMonth(s);
export const personById = (s: GameState, id: string): Person | undefined => (id === PLAYER_ID ? s.player : s.world.people[id]);

function block(s: GameState): string | null {
  if (!s.player.alive || s.player.retired) return '이 인물의 강호 행보는 끝났다';
  if (s.player.travel) return '이동 중이다';
  if (s.player.seclusion) return '폐관수련 중이다';
  if (s.world.day < s.player.busyUntilDay) return `${s.player.busyLabel} 중이다`;
  return null;
}
const injuredBlock = (s: GameState) => (isInjured(s) ? '부상 중이라 싸울 수 없다' : null);

function busy(s: GameState, days: number, label: string) {
  s.player.busyUntilDay = s.world.day + Math.max(1, Math.round(days));
  s.player.busyLabel = label;
}

/** 행동 태그 적용: 문파 누적, 전체 누적, 성향, 계율 판정 */
export function applyTags(s: GameState, tags: Partial<Record<Tag, number>>, alignDelta = 0) {
  const p = s.player;
  const warTime = s.world.events.some((e) => ['demon_war', 'righteous_war', 'blood_revival'].includes(e.id));
  let al = alignDelta;
  for (const [t, n0] of Object.entries(tags) as [Tag, number][]) {
    if (!n0) continue;
    let n = n0;
    p.tagTotals[t] = (p.tagTotals[t] ?? 0) + n;
    al += (TAG_ALIGN[t] ?? 0) * n;
    // 전쟁 중에는 적 세력 무인 살생이 계율 수치에 세지 않는다
    if (warTime && (t === 'kill_evil' || t === 'kill_orthodox')) continue;
    if (p.membership) {
      const code = codeOf(SECT[p.membership.sectId]);
      if (code.double?.includes(t)) n *= 2;
      p.membership.tags[t] = (p.membership.tags[t] ?? 0) + n;
      // 속죄: 공덕 행동이 금지 태그 누적을 줄인다 (즉시 파문 기준은 지울 수 없음)
      if (['relief', 'chivalry', 'mediate'].includes(t)) {
        for (const [ft, th] of Object.entries(code.forbidden) as [Tag, (number | null)[]][]) {
          if (th[3] != null && !th[0] && !th[1] && !th[2]) continue;
          const c = p.membership.tags[ft] ?? 0;
          if (c > 0 && withWorldRng(s, (r) => r.chance(0.25))) p.membership.tags[ft] = c - 1;
        }
      }
    }
  }
  p.alignment = Math.max(-100, Math.min(100, p.alignment + al));
  updateNickname(s);
  checkDiscipline(s);
}

function checkDiscipline(s: GameState) {
  const p = s.player;
  if (!p.membership) return;
  const sect = SECT[p.membership.sectId];
  const j = judge(codeOf(sect), p.membership.tags);
  if (j.stage === 3 && j.tag) { expel(s, j.tag, p.membership.tags[j.tag] ?? 0, j.instant); return; }
  if (j.stage > p.membership.warnings && j.tag) {
    p.membership.warnings = j.stage;
    const name = j.stage === 1 ? '경고' : '근신';
    notify(s, `계율 ${name}`, `${sect.name}에서 '${TAG_NAMES[j.tag]}'(${p.membership.tags[j.tag]}회)을(를) 문제 삼아 ${name}을 내렸다.${j.stage === 2 ? ' 반년 동안 문파 명성을 얻지 못한다.' : ''}`, 'warn', true);
    if (j.stage === 2) p.membership.sectFame = Math.max(0, p.membership.sectFame - 100);
  }
}

/** 파문: 그 문파 무공·하사 병기·칭호 몰수, 능력치와 경지는 유지 */
export function expel(s: GameState, tag: Tag, count: number, instant: boolean) {
  const p = s.player;
  const m = p.membership!;
  const sect = SECT[m.sectId];
  const lost = p.arts.filter((a) => ART[a.artId]?.sectId === m.sectId);
  p.confiscated[m.sectId] = lost;
  p.arts = p.arts.filter((a) => ART[a.artId]?.sectId !== m.sectId);
  cleanLoadout(p);
  const takeBack = (w: Weapon | null) => (w?.fromSectId === m.sectId ? null : w);
  p.weapon = takeBack(p.weapon); p.shield = takeBack(p.shield);
  p.inventory = p.inventory.filter((w) => w.fromSectId !== m.sectId);
  if (sect.title) { p.titles = p.titles.filter((t) => t !== sect.title); if (p.mainTitle === sect.title) p.mainTitle = null; }
  const rec: Expulsion = { sectId: m.sectId, month: curMonth(s), tag, count, permanent: tag === 'kill_samesect' || (p.rejoinCount[m.sectId] ?? 0) >= 2 };
  p.expulsions.push(rec);
  p.pastSects.push(m.sectId);
  p.membership = null;
  p.sectId = null;
  s.world.sects[sect.id].relation -= 50;
  notify(s, '파문', `${sect.name}에서 '${TAG_NAMES[tag]}' ${count}회를 사유로 ${instant ? '즉시 ' : ''}파문당했다. ${lost.length}개의 무공을 몰수당했다.${rec.permanent ? ' 다시는 받아주지 않는다.' : ''}`, 'bad', true);
  chronicle(s, `${p.name}이(가) ${sect.name}에서 파문당했다. (사유: ${TAG_NAMES[tag]})`, false, true);
}

export function cleanLoadout(p: Player) {
  const has = (id: string | null) => (id && p.arts.some((a) => a.artId === id) ? id : null);
  p.loadout.attack = [has(p.loadout.attack[0]), has(p.loadout.attack[1])];
  p.loadout.move = has(p.loadout.move);
  p.loadout.mind = has(p.loadout.mind);
  if (p.masteryTarget && !p.arts.some((a) => a.artId === p.masteryTarget)) p.masteryTarget = null;
}

function updateNickname(s: GameState) {
  const p = s.player;
  if (p.fame < 300) return;
  const surname = p.name.slice(0, 1);
  const kill = (p.tagTotals.kill_civilian ?? 0) * 3 + (p.tagTotals.kill_orthodox ?? 0) + (p.tagTotals.betray ?? 0) * 2;
  const good = (p.tagTotals.chivalry ?? 0) + (p.tagTotals.relief ?? 0);
  let nick: string | null = null;
  if (p.alignment >= 60 && good >= 30) nick = `${surname}대협`;
  else if (p.alignment <= -60 && kill >= 20) nick = `${surname}혈마`;
  else if ((p.tagTotals.duel ?? 0) >= 20) nick = `비무광 ${surname}`;
  else if ((p.tagTotals.relief ?? 0) >= 30) nick = `${surname}활불`;
  else if (p.alignment <= -30) nick = `${surname}마두`;
  else if (p.fame >= 1000) nick = `${surname}검`;
  if (nick && nick !== p.nickname) {
    p.nickname = nick;
    notify(s, '별호', `강호가 그대를 '${nick}'(이)라 부르기 시작했다.`, 'info');
  }
}

export function grantTitle(s: GameState, title: string) {
  if (s.player.titles.includes(title)) return;
  s.player.titles.push(title);
  if (!s.player.mainTitle) s.player.mainTitle = title;
  notify(s, '칭호', `'${title}' 칭호를 얻었다.`, 'good');
}

export function addFame(s: GameState, fame: number, encouraged = true) {
  const p = s.player;
  p.fame = Math.max(0, Math.min(10000, Math.round(p.fame + fame)));
  if (p.membership && encouraged) {
    const m = p.membership;
    const onProbation = m.warnings >= 2;
    if (!onProbation) m.sectFame = Math.min(1000, m.sectFame + fame);
    updateRank(s);
  }
}

function updateRank(s: GameState) {
  const m = s.player.membership!;
  const sect = SECT[m.sectId];
  const newRank = m.rank >= 3 ? 3 : m.sectFame >= 600 ? 2 : m.sectFame >= 200 ? 1 : 0;
  if (newRank > m.rank) {
    m.rank = newRank;
    const kind = FAMILY_WEAPON[sectMainFamily(sect.id)] ?? 'sword';
    const grade: WeaponGrade = newRank === 2 ? 3 : 2;
    const wpn: Weapon = { uid: `w${s.world.nextId++}`, kind, grade, fromSectId: sect.id };
    s.player.inventory.push(wpn);
    notify(s, newRank === 1 ? '핵심 제자' : '장로급', `${sect.name}에서 그대를 ${newRank === 1 ? '핵심 제자' : '장로급'}으로 인정했다. 병기고에서 ${GRADE_NAMES[grade]} ${WEAPON_TYPES[kind].name}을(를) 하사받았다.`, 'good', true);
  }
}

export function sectMainFamily(sectId: string) {
  const counts: Record<string, number> = {};
  for (const a of artsOfSect(sectId)) if (a.family !== 'mind' && a.family !== 'movement') counts[a.family] = (counts[a.family] ?? 0) + 1;
  return (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'sword') as ArtData['family'];
}

// ───────── 문파 ─────────
export function joinCheck(s: GameState, sectId: string) {
  const p = s.player;
  const sect = SECT[sectId];
  const st = s.world.sects[sectId];
  if (st.destroyed) return { ok: false, reason: '이미 봉문한 문파다' };
  const where = sect.name === '소요파' ? s.world.wanderingRegion : st.regionId;
  if (where && where !== p.regionId) return { ok: false, reason: `${REGION[where].name}에 가야 입문할 수 있다` };
  return canJoin(p, sectId, { top10: s.world.top10.includes(PLAYER_ID), secretFound: p.secretFound });
}

export function joinSect(s: GameState, sectId: string): string | null {
  const b = block(s); if (b) return b;
  const c = joinCheck(s, sectId);
  if (!c.ok) return c.reason ?? '입문할 수 없다';
  const p = s.player;
  const sect = SECT[sectId];
  p.membership = { sectId, joinedMonth: curMonth(s), sectFame: 0, learnedCore: false, tags: {}, warnings: 0, missionMonth: curMonth(s) + 3, missionRefused: 0, rank: 0 };
  p.sectId = sectId;
  if (!p.sectsVisited.includes(sectId)) p.sectsVisited.push(sectId);
  // 입문하면 기본 심법을 받는다
  const mind = artsOfSect(sectId).find((a) => a.grade === 'basic' && a.family === 'mind');
  if (mind && !p.arts.some((k) => k.artId === mind.id)) learnRaw(s, mind.id);
  // 첫 기본 공격 무공도 함께 받는다
  const basicAtk = artsOfSect(sectId).find((a) => a.grade === 'basic' && !['mind', 'movement'].includes(a.family));
  if (basicAtk && !p.arts.some((k) => k.artId === basicAtk.id)) learnRaw(s, basicAtk.id);
  // 범철 병기 지급
  const kind = FAMILY_WEAPON[sectMainFamily(sectId)];
  if (kind && !p.weapon) p.weapon = { uid: `w${s.world.nextId++}`, kind, grade: 0, fromSectId: sectId };
  const adapt = p.pastSects.length ? 2 : 0;
  if (adapt) busy(s, adapt * DAYS_PER_MONTH, '새 문파 적응');
  const master = s.world.sects[sectId].leaderId ? s.world.people[s.world.sects[sectId].leaderId!]?.name : null;
  notify(s, '입문', `${sect.name}에 입문했다. ${sect.intro}

${master ?? '장로'}: ${masterWelcome(sectId, s.world.day + p.name.length)}`, 'good', true);
  chronicle(s, `${p.name}이(가) ${sect.name}에 입문했다.`, false, true);
  return null;
}

export function descend(s: GameState): string | null {
  const b = block(s); if (b) return b;
  const p = s.player, m = p.membership;
  if (!m) return '소속 문파가 없다';
  if (m.learnedCore) return '핵심 무공을 배운 뒤에는 스스로 떠날 수 없다. 떠나는 길은 파문뿐이다';
  if (m.rank >= 3) return `${leaderTitle(m.sectId)}은(는) 하산할 수 없다`;
  const sect = SECT[m.sectId];
  p.pastSects.push(m.sectId);
  p.descents++;
  p.membership = null;
  p.sectId = null;
  notify(s, '하산', `${sect.name}을(를) 떠나 하산했다. 문파 명성은 사라졌지만 배운 무공은 그대로다.`, 'info');
  chronicle(s, `${p.name}이(가) ${sect.name}에서 하산했다.`, false, true);
  return null;
}

/** 문파 명성에 따른 해금 */
export function unlockOf(a: ArtData) {
  const t = tierOf(a);
  return { misc: 0, basic: 0, core: 100, coreUp: 300, secret: 700 }[t];
}

export interface LearnInfo {
  ok: boolean;
  reason?: string;
  conflict?: { chance: number };
  closesDescent?: boolean;
  cost?: number;
}

export function learnInfo(s: GameState, artId: string): LearnInfo {
  const p = s.player;
  const a = ART[artId];
  if (p.arts.some((k) => k.artId === artId)) return { ok: false, reason: '이미 익혔다' };
  if (a.grade === 'misc') {
    const cost = 20 + realmIndex(p.stage) * 10;
    if (p.silver < cost) return { ok: false, reason: `수강료 은자 ${cost}냥이 필요하다`, cost };
    return { ok: true, cost, ...conflictOf(s, a) };
  }
  const m = p.membership;
  if (!m || a.sectId !== m.sectId) return { ok: false, reason: '그 문파의 제자만 배울 수 있다' };
  if (m.warnings >= 2) return { ok: false, reason: '근신 중에는 새 무공을 전수받지 못한다' };
  const need = unlockOf(a);
  if (m.sectFame < need) return { ok: false, reason: `문파 명성 ${need} 이상이 필요하다` };
  if (a.grade === 'secret' && m.rank < 2) return { ok: false, reason: '비전은 장로급 이상에게만 전한다' };
  if (SECT[a.sectId].group === 'clan' && a.grade !== 'basic' && m.rank < 1) return { ok: false, reason: '세가의 핵심 무공은 가문이 인정한 사람(핵심 제자 이상)에게만 전한다' };
  return { ok: true, closesDescent: a.grade !== 'basic' && !m.learnedCore, ...conflictOf(s, a) };
}

function conflictOf(s: GameState, a: ArtData): { conflict?: { chance: number } } {
  if (a.family !== 'mind') return {};
  const p = s.player;
  const minds = p.arts.map((k) => ART[k.artId]).filter((x) => x?.family === 'mind');
  if (!minds.some((x) => natureConflict(x.natures, a.natures))) return {};
  let chance = 0.05 + p.stats.int / 5000 + p.stats.luck / 5000;
  if (p.constitution === 'yinyang') chance += 0.3;
  if (p.items.some((i) => i.id === 'qipill' && i.count > 0)) chance += 0.1;
  return { conflict: { chance: Math.min(0.6, chance) } };
}

function learnRaw(s: GameState, artId: string, mastery = 0) {
  const p = s.player;
  p.arts.push({ artId, mastery });
  const a = ART[artId];
  if (a.family === 'mind') { if (!p.loadout.mind || ART[p.loadout.mind].power < a.power) p.loadout.mind = artId; }
  else if (a.family === 'movement') { if (!p.loadout.move || ART[p.loadout.move].power < a.power) p.loadout.move = artId; }
  else if (!p.loadout.attack[0]) p.loadout.attack[0] = artId;
  else if (!p.loadout.attack[1]) p.loadout.attack[1] = artId;
  if (!p.masteryTarget) p.masteryTarget = artId;
}

export function learnArt(s: GameState, artId: string): string | null {
  const b = block(s); if (b) return b;
  const info = learnInfo(s, artId);
  if (!info.ok) return info.reason ?? '배울 수 없다';
  const p = s.player;
  const a = ART[artId];
  if (info.cost) p.silver -= info.cost;
  if (info.conflict) {
    // 판정은 시드로 고정 (불러오기로 바꿀 수 없음)
    const pill = p.items.find((i) => i.id === 'qipill' && i.count > 0);
    if (pill) pill.count--;
    const ok = withWorldRng(s, (r) => r.chance(info.conflict!.chance));
    if (!ok) { qiDeviation(s, a.name); return null; }
    notify(s, '상반 심법 성공', `성질이 상반되는 ${a.name}을(를) 몸에 받아들였다.`, 'good', true);
  }
  // 이전에 몰수당했던 무공이면 숙련도를 되찾는다
  const back = Object.values(p.confiscated).flat().find((k) => k.artId === artId);
  learnRaw(s, artId, back?.mastery ?? 0);
  if (p.membership && a.sectId === p.membership.sectId && a.grade !== 'basic') p.membership.learnedCore = true;
  if (a.natures.includes('demonic') && p.membership && SECT[p.membership.sectId].align === 'orthodox') applyTags(s, { demonic_art: 1 });
  busy(s, DAYS_PER_MONTH, `${a.name} 전수`);
  notify(s, '무공 습득', `${a.name}(${gradeLabel(a)})을(를) 배웠다. ${a.desc}`, 'good');
  return null;
}

/** 주화입마: 경상 70%(내상 3개월), 중상 25%(경지 1단계 하락), 폐인 5%(내공 절반 상실) */
export function qiDeviation(s: GameState, artName: string) {
  const p = s.player;
  const roll = withWorldRng(s, (r) => r.next());
  let text: string;
  if (roll < 0.7) { p.injuryUntil = curMonth(s) + 3; text = '내상을 입었다. 석 달 동안 수련과 싸움을 할 수 없다.'; }
  else if (roll < 0.95) { p.stage = Math.max(1, p.stage - 1); p.enlightenProgress = 0; p.injuryUntil = curMonth(s) + 6; text = `경지가 한 단계 떨어졌다. (${realmName(p.stage)})`; }
  else { p.stats.qi = Math.round(p.stats.qi / 2); p.injuryUntil = curMonth(s) + 12; text = '단전이 상해 내공의 절반을 잃었다.'; }
  notify(s, '주화입마', `${artName}을(를) 익히다 기혈이 뒤틀렸다. ${text}`, 'bad', true);
  chronicle(s, `${p.name}이(가) 주화입마에 빠졌다.`, false, true);
}

// ───────── 장비 ─────────
export function equip(s: GameState, uid: string | null, slot: 'weapon' | 'shield'): string | null {
  const p = s.player;
  const cur = p[slot];
  if (uid === null) { if (cur) p.inventory.push(cur); p[slot] = null; return null; }
  const w = p.inventory.find((x) => x.uid === uid);
  if (!w) return '그런 병기가 없다';
  if (slot === 'shield' && w.kind !== 'shield') return '방패가 아니다';
  if (slot === 'weapon' && w.kind === 'shield') return '방패는 보조 슬롯에 든다';
  p.inventory = p.inventory.filter((x) => x !== w);
  if (cur) p.inventory.push(cur);
  p[slot] = w;
  if (slot === 'weapon' && WEAPON_TYPES[w.kind].twoHanded && p.shield) { p.inventory.push(p.shield); p.shield = null; }
  if (slot === 'shield' && p.weapon && WEAPON_TYPES[p.weapon.kind].twoHanded) return '양손 병기와 함께 들 수 없다';
  return null;
}

export const weaponName = (w: Weapon) => w.legendId ? LEGEND[w.legendId].name : `${GRADE_NAMES[w.grade]} ${WEAPON_TYPES[w.kind].name}`;
export const weaponPrice = (w: { grade: WeaponGrade; kind: WeaponKind }) => Math.round(GRADE_PRICE[w.grade] * (WEAPON_TYPES[w.kind].twoHanded ? 1.2 : 1));

export function shopStock(s: GameState, regionId: string): { kind: WeaponKind; grade: WeaponGrade }[] {
  const big = ['henan', 'hebei', 'jiangnan', 'hubei', 'shaanxi', 'sichuan'].includes(regionId);
  const kinds = Object.keys(WEAPON_TYPES) as WeaponKind[];
  const out: { kind: WeaponKind; grade: WeaponGrade }[] = [];
  for (const k of kinds) {
    out.push({ kind: k, grade: 0 });
    out.push({ kind: k, grade: 1 });
    if (big) out.push({ kind: k, grade: 2 });
  }
  // 해마다 12월 대도시 경매: 신병이기
  if (big && monthOf(s.world.day) % 12 === 11) out.push({ kind: kinds[(monthOf(s.world.day) / 12 + regionId.length) % 12 | 0], grade: 3 });
  return out;
}

export function buyWeapon(s: GameState, kind: WeaponKind, grade: WeaponGrade): string | null {
  const price = weaponPrice({ kind, grade });
  if (s.player.silver < price) return '은자가 모자라다';
  s.player.silver -= price;
  s.player.inventory.push({ uid: `w${s.world.nextId++}`, kind, grade });
  notify(s, '구입', `${GRADE_NAMES[grade]} ${WEAPON_TYPES[kind].name}을(를) 샀다.`, 'info');
  return null;
}

export function sellWeapon(s: GameState, uid: string): string | null {
  const w = s.player.inventory.find((x) => x.uid === uid);
  if (!w) return '그런 병기가 없다';
  if (w.legendId) return '전설 병기는 값을 매길 수 없다';
  if (w.fromSectId) return '문파에서 하사받은 병기는 팔 수 없다';
  s.player.inventory = s.player.inventory.filter((x) => x !== w);
  s.player.silver += Math.round(weaponPrice(w) * 0.4);
  return null;
}

export function buyItem(s: GameState, id: string): string | null {
  const it = ITEMS[id];
  if (!it.price) return '팔지 않는 물건이다';
  if (s.player.silver < it.price) return '은자가 모자라다';
  s.player.silver -= it.price;
  addItem(s.player, id);
  return null;
}
export function addItem(p: Player, id: string, n = 1) {
  const it = p.items.find((i) => i.id === id);
  if (it) it.count += n; else p.items.push({ id, count: n });
}

export function consumeItem(s: GameState, id: string): string | null {
  const p = s.player;
  const it = p.items.find((i) => i.id === id && i.count > 0);
  if (!it) return '가진 것이 없다';
  if (id === 'salve') {
    if (!isInjured(s)) return '다친 데가 없다';
    const m = curMonth(s);
    p.injuryUntil = m + Math.ceil((p.injuryUntil! - m) / 2);
    notify(s, '치료', '금창약을 발랐다. 회복이 빨라진다.', 'info');
  } else if (id === 'qipill' || id === 'greatpill') {
    const years = id === 'qipill' ? 1 : 10;
    p.enlightenProgress += (years * 12) / STAGE_MONTHS[realmIndex(p.stage)];
    p.stats.qi = Math.min(statCap(p.stage), p.stats.qi + years * 3);
    notify(s, '영약', `${ITEMS[id].name}을(를) 복용했다. 내공이 ${years}년치 늘었다.`, 'good');
  } else return '지금 쓸 수 없다';
  it.count--;
  return null;
}

export function healAtDoctor(s: GameState): string | null {
  const p = s.player;
  if (!isInjured(s)) return '다친 데가 없다';
  const m = curMonth(s);
  const months = p.injuryUntil! - m;
  const cost = months * 15;
  if (p.silver < cost) return `의원비 은자 ${cost}냥이 필요하다`;
  p.silver -= cost;
  p.injuryUntil = m + Math.floor(months / 3);
  notify(s, '의원', '의원의 침술로 회복 기간이 크게 줄었다.', 'info');
  return null;
}

// ───────── 이동 ─────────
export function travelSpeed(p: Player, from: string, to: string, month: number) {
  let mult = 1.0;
  const moves = p.arts.map((k) => ART[k.artId]).filter((a) => a?.family === 'movement');
  const best = moves.reduce((m, a) => Math.min(m, tierOf(a) === 'secret' ? 0.6 : a.grade === 'core' ? 0.8 : 0.9), 1);
  mult *= best;
  if (isWaterway(from, to)) mult *= 0.6;
  if ((month % 12 >= 10 || month % 12 <= 1) && (WINTER_REGIONS.has(from) || WINTER_REGIONS.has(to))) mult *= 1.5;
  return mult;
}

export function route(p: Player, from: string, to: string, month: number): { path: string[]; days: number } | null {
  const dist: Record<string, number> = { [from]: 0 };
  const prev: Record<string, string> = {};
  const todo = new Set(REGIONS.map((r) => r.id));
  while (todo.size) {
    let u: string | null = null;
    for (const id of todo) if (dist[id] !== undefined && (u === null || dist[id] < dist[u])) u = id;
    if (u === null) break;
    todo.delete(u);
    if (u === to) break;
    for (const [v, d] of Object.entries(REGION[u].links)) {
      const nd = dist[u] + d * travelSpeed(p, u, v, month);
      if (dist[v] === undefined || nd < dist[v]) { dist[v] = nd; prev[v] = u; }
    }
  }
  if (dist[to] === undefined) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev[path[0]]);
  return { path, days: Math.max(1, Math.round(dist[to])) };
}

export function travel(s: GameState, to: string): string | null {
  const b = block(s); if (b) return b;
  const p = s.player;
  if (to === p.regionId) return '이미 여기에 있다';
  const r = route(p, p.regionId, to, curMonth(s));
  if (!r) return '갈 길이 없다';
  p.travel = { to, arriveDay: s.world.day + r.days, path: r.path, fromDay: s.world.day };
  notify(s, '출발', `${REGION[to].name}(으)로 떠났다. 약 ${r.days}일 걸린다.`, 'info');
  return null;
}

// ───────── 전투 공통 ─────────
export interface FightOutcome {
  result: BattleResult;
  enemy: Person;
  won: boolean;
  died: boolean;
  text: string;
}

/** 플레이어의 수련도: 체력·근력·민첩·내공이 경지 상한의 몇 %인가 */
export const trainedFill = (f: Fighter) => (['con', 'str', 'agi', 'qi'] as const).reduce((a, k) => a + f.stats[k], 0) / 4 / statCap(f.stage);

/** 플레이어가 주로 쓰는 공격 무공의 등급 */
const playerTier = (p: Player): Tier | null => (p.loadout.attack[0] && ART[p.loadout.attack[0]] ? tierOf(ART[p.loadout.attack[0]]) : null);
const UNORTHODOX_ARTS = () => [...SECTS.filter((x) => x.align === 'unorthodox').flatMap((x) => artsOfSect(x.id)), ...MISC_ARTS];

/**
 * 의뢰·조우 상대. 경지 차이(쉬움·보통·위험·생사결)가 실제 승률과 맞도록 플레이어에 맞춘다 (추정치: 1차 조정).
 * - 능력치: 플레이어 수련도의 93~103% (그 경지 평균의 80% 밑으로는 내리지 않음). 경지 차이만큼 상한이 높아 위 경지일수록 세다
 * - 무공: (삼류를 벗어나면) 절반은 플레이어 주 무공과 같은 등급, 절반은 한 등급 아래까지 올라온다. 문파 없는 흑도는 사파 무공을 쓴다
 * - 맹수: 무공 대신 사람보다 질긴 몸과 힘 (체력·근력 1.3배, 상한 무시)
 * 문파 장문인·장로 같은 세상 인물은 맞추지 않는다.
 */
export function makeEnemy(s: GameState, stage: number, sectId: string | null, family?: ArtData['family'], role: Person['role'] = 'wanderer'): Person {
  return withWorldRng(s, (r) => {
    const beast = role === 'beast';
    const pt = playerTier(s.player);
    const minTier = pt && !beast && s.player.stage > 3 ? (r.chance(0.5) ? pt : (['misc', 'misc', 'basic', 'core', 'coreUp'] as Tier[])[tierRank[pt]]) : undefined; // 절반은 같은 등급, 절반은 한 등급 아래
    const arts = beast ? { pool: MISC_ARTS, family: 'fist' as const } : { minTier, family, pool: sectId ? undefined : UNORTHODOX_ARTS() };
    const e = makePerson(r, `x${s.world.nextId++}`, { stage, sectId, role, age: r.int(20, 55), month: curMonth(s), arts });
    const base = typicalFill(stage), want = Math.max(base * 0.8, trainedFill(s.player) * r.range(0.93, 1.03));
    const cap = statCap(stage);
    for (const k of ['con', 'str', 'agi', 'int', 'qi'] as const) e.stats[k] = Math.round(Math.min(cap, e.stats[k] * (want / base)));
    if (beast) { e.stats.con = Math.round(e.stats.con * 1.3); e.stats.str = Math.round(e.stats.str * 1.3); e.weapon = null; e.shield = null; }
    return e;
  });
}

/** 플레이어 vs 적. 패배하면 중상과 기절(1~6개월), 생사결이면 사망 */
/** 수동 전투로 이미 치른 결과. 화면이 withPreset으로 넘긴다 */
let presets: BattleResult[] = [];
/** 화면에서 직접 싸운 결과를 차례로 쓰게 한다 (연전이면 여러 개) */
export function withPreset<T>(result: BattleResult | BattleResult[], fn: () => T): T {
  presets = Array.isArray(result) ? [...result] : [result];
  try { return fn(); } finally { presets = []; }
}
export const battleItems = (p: Player) => Object.fromEntries(p.items.filter((i) => BATTLE_ITEMS[i.id] && i.count > 0).map((i) => [i.id, i.count]));
/** 화면에서 수동 전투를 시작할 때 쓰는 전투 객체 */
export function startBattle(s: GameState, enemy: Person, self?: Fighter, hp0?: number) {
  return withWorldRng(s, (r) => new Battle(self ?? s.player, enemy, r, { items: battleItems(s.player), foeItems: npcItems(enemy), hp0 }));
}
/** 연전에서 이긴 뒤 다음 판 체력: 남은 체력 + 최대 체력의 10% */
export const TOURNEY_HEAL = 0.1;
export const nextRoundHp = (r: BattleResult) => Math.min(r.maxHp[0], r.hpLeft[0] + r.maxHp[0] * TOURNEY_HEAL);

export function fight(s: GameState, enemy: Person, opts: { lethal?: boolean; duel?: boolean; label?: string; hp0?: number } = {}): FightOutcome {
  const p = s.player;
  const result = presets.shift() ?? withWorldRng(s, (r) => new Battle(p, enemy, r, { items: battleItems(p), foeItems: npcItems(enemy), hp0: opts.hp0 }).runAuto());
  for (const [id, n] of Object.entries(result.itemsUsed)) { const it = p.items.find((x) => x.id === id); if (it) it.count = Math.max(0, it.count - n); }
  p.items = p.items.filter((x) => x.count > 0);
  if (result.itemsUsed.poison) applyTags(s, { poison: result.itemsUsed.poison });
  const won = result.winner === 0;
  let died = false;
  let text: string;
  const usedArt = p.loadout.attack[0];
  if (won) {
    p.wins++; p.combatsWon++;
    enemy.losses++;
    // 실전 승리로 숙련도가 조금 오른다
    for (const id of [usedArt, p.loadout.mind, p.loadout.move]) {
      const k = p.arts.find((a) => a.artId === id);
      if (k) k.mastery = Math.min(masteryCap(ART[k.artId], p.stage), k.mastery + 0.8);
    }
    text = `${enemy.name}을(를) 꺾었다.`;
  } else {
    p.losses++; enemy.wins++;
    if (opts.lethal) {
      died = true;
      text = `${enemy.name}에게 패해 목숨을 잃었다.`;
    } else {
      const months = withWorldRng(s, (r) => r.int(1, 6));
      p.injuryUntil = curMonth(s) + months;
      text = `${enemy.name}에게 패해 중상을 입고 기절했다. 회복에 ${months}개월이 걸린다.`;
    }
  }
  return { result, enemy, won, died, text };
}

export function killPlayer(s: GameState, cause: string, violent: boolean) {
  const p = s.player;
  p.alive = false;
  p.deathMonth = curMonth(s);
  p.deathCause = cause;
  const e = violent ? 'violent' : 'natural';
  if (!p.endings.includes(e)) p.endings.push(e);
  notify(s, violent ? '비명횡사' : '천수', `${p.name}이(가) ${cause} 향년 ${age(s)}세. 명예의 전당에 기록을 남길 수 있다.`, 'bad', true);
  chronicle(s, `${p.name}이(가) 세상을 떠났다. ${cause}`, true, true);
}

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
    const out = fight(s, enemy, { lethal, duel: q.type === 'duel' });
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

  // 실패해도 선택 자체의 태그는 붙는다 (싸우다 진 것은 살생이 아니다)
  const tags = { ...choice.tags };
  if (choice.fight && !res.success) for (const k of Object.keys(tags) as Tag[]) if (k.startsWith('kill_')) delete tags[k];
  if (q.type === 'duel' || q.type === 'mission') tags.duel = q.type === 'duel' ? 1 : tags.duel;
  if (q.enemySectId && p.membership?.sectId === q.enemySectId) for (const k of ['kill_orthodox', 'kill_evil'] as Tag[]) if (tags[k]) { tags.kill_samesect = tags[k]; delete tags[k]; }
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

export const ROUND_NAMES = ['예선', '준결승', '결승'];
/** 무림대회 상대 셋: 한 번 정하면 의뢰에 붙여 두어 직접 싸울 때와 결과가 같다 */
export function tournamentBracket(s: GameState, q: Quest): Person[] {
  const p = s.player;
  q.bracket ??= [0, 1, 2].map((round) => makeEnemy(s, Math.max(1, p.stage + round - 1 + withWorldRng(s, (r) => r.int(0, 1))), withWorldRng(s, (r) => r.pick(SECTS).id)));
  return q.bracket;
}

function tournamentRun(s: GameState, q: Quest): QuestResult {
  const p = s.player;
  const res: QuestResult = { text: [], silver: 0, fame: 0, tags: { duel: 3 }, success: true };
  if (p.regionId !== 'henan') return { ...res, success: false, text: ['무림대회는 하남에서 열린다. 먼저 하남으로 가야 한다.'] };
  let hp0: number | undefined;
  for (const [round, e] of tournamentBracket(s, q).entries()) {
    const out = fight(s, e, { duel: true, hp0 });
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
  if (q.enemy) return q.enemy;
  let e = q.eventId ? EVENT_PERSON(s, q) : null;
  if (!e && q.legendId) { e = makeEnemy(s, q.enemyStage, null, 'sword', 'guardian'); e.name = `${LEGEND[q.legendId].name}의 수호자`; }
  e ??= makeEnemy(s, q.enemyStage, q.enemySectId, q.enemyFamily, q.enemyKind === 'beast' ? 'beast' : 'wanderer');
  if (q.enemyKind === 'beast') { e.name = q.target; e.role = 'beast'; }
  q.enemy = e;
  return e;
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

// ───────── 비무와 도전 ─────────
/** 그 문파의 최강자 (살아 있는 인물 중 가장 높은 경지) */
export function strongestOf(s: GameState, sectId: string): Person | null {
  const ps = Object.values(s.world.people).filter((x) => x.alive && x.sectId === sectId && x.role !== 'guardian');
  return ps.sort((a, b) => b.stage - a.stage)[0] ?? null;
}

function recordStrongest(s: GameState, sectId: string, enemy: Person) {
  const top = strongestOf(s, sectId);
  if (top && top.id === enemy.id && !s.player.beatStrongest.includes(sectId)) {
    s.player.beatStrongest.push(sectId);
    notify(s, '최강자 격파', `${SECT[sectId].name}의 최강자 ${enemy.name}을(를) 꺾었다. (${s.player.beatStrongest.length}/${Object.values(s.world.sects).filter((x) => !x.destroyed).length})`, 'good');
  }
}

export function duelNeedFame(rank: number) { return 500 + (10 - rank) * 300; }

/** 천하십대고수나 문파 최강자에게 비무첩을 보낸다 */
export function challenge(s: GameState, targetId: string): FightOutcome | string {
  const b = block(s) ?? injuredBlock(s); if (b) return b;
  const p = s.player;
  const t = s.world.people[targetId];
  if (!t || !t.alive) return '그런 인물이 없다';
  const rank = s.world.top10.indexOf(targetId);
  if (rank >= 0 && p.fame < duelNeedFame(rank)) return `강호 명성 ${duelNeedFame(rank)} 이상이어야 비무첩을 받아준다`;
  if (rank < 0 && p.fame < 200) return '강호 명성 200 이상이어야 비무첩을 받아준다';
  const out = fight(s, t, { duel: true });
  busy(s, 10, '비무');
  applyTags(s, { duel: 1 });
  if (out.won) {
    addFame(s, rank >= 0 ? 300 + (10 - rank) * 50 : 80 + t.stage * 5);
    if (t.sectId) recordStrongest(s, t.sectId, t);
    legendChoice(s, t, out);
    if (rank >= 0) {
      const myRank = s.world.top10.indexOf(PLAYER_ID);
      if (myRank < 0 || myRank > rank) {
        s.world.top10 = s.world.top10.filter((x) => x !== PLAYER_ID);
        s.world.top10.splice(rank, 0, PLAYER_ID);
        s.world.top10 = s.world.top10.slice(0, 10);
        notify(s, '천하십대고수', `${t.name}을(를) 꺾고 천하십대고수 ${rank + 1}위에 올랐다.`, 'good', true);
        chronicle(s, `${p.name}이(가) 천하십대고수 ${rank + 1}위 ${t.name}을(를) 꺾었다.`, true, true);
        if (rank === 0) grantTitle(s, '천하제일인');
        else grantTitle(s, '천하십대고수');
      }
    }
  } else {
    // 비무에서 지면 중상
    p.injuryUntil = Math.max(p.injuryUntil ?? 0, curMonth(s) + 3);
  }
  return out;
}

/** 장문인이 된 뒤 다른 문파를 복속시킨다 (천하통일 엔딩) */
export function conquer(s: GameState, sectId: string): FightOutcome | string {
  const b = block(s) ?? injuredBlock(s); if (b) return b;
  const p = s.player;
  if (p.membership?.rank !== 3) return '문파의 우두머리(장문인·교주·가주…)만 다른 문파를 복속시킬 수 있다';
  const st = s.world.sects[sectId];
  if (st.vassalOf === PLAYER_ID) return '이미 복속시켰다';
  if (st.destroyed) return '이미 봉문한 문파다';
  const leader = st.leaderId ? s.world.people[st.leaderId] : strongestOf(s, sectId);
  if (!leader) { st.vassalOf = PLAYER_ID; return '주인 없는 문파를 거두었다'; }
  const out = fight(s, leader, {});
  busy(s, 30, '복속 원정');
  applyTags(s, { expand_power: 1, kill_orthodox: SECT[sectId].align === 'orthodox' ? 1 : 0, kill_evil: SECT[sectId].align !== 'orthodox' ? 1 : 0 }, -2);
  s.world.tension = Math.min(100, s.world.tension + 3);
  if (out.won) {
    st.vassalOf = PLAYER_ID;
    addFame(s, 250);
    legendChoice(s, leader, out);
    notify(s, '복속', `${SECT[sectId].name}이(가) 그대의 깃발 아래 들어왔다.`, 'good');
    chronicle(s, `${SECT[sectId].name}이(가) ${p.name}에게 복속했다.`, true, true);
  }
  return out;
}

/** 사파·마교·새외는 우두머리(장문인·교주·채주…)에게 도전해 자리를 빼앗을 수 있다 */
export function challengeLeader(s: GameState): FightOutcome | string {
  const b = block(s) ?? injuredBlock(s); if (b) return b;
  const p = s.player, m = p.membership;
  if (!m) return '소속 문파가 없다';
  const sect = SECT[m.sectId];
  const title = leaderTitle(m.sectId);
  if (!['unorthodox', 'demonic', 'outland'].includes(sect.align)) return `이 문파에서는 힘으로 ${title} 자리를 빼앗을 수 없다`;
  if (m.sectFame < 600) return '문파 명성 600 이상이어야 도전할 자격이 있다';
  const leader = s.world.sects[m.sectId].leaderId ? s.world.people[s.world.sects[m.sectId].leaderId!] : null;
  if (!leader) { becomeLeader(s); return '빈자리에 올랐다'; }
  const out = fight(s, leader, { lethal: false });
  busy(s, 15, `${title} 도전`);
  if (out.won) {
    leader.role = 'elder';
    out.text += ` ${sect.name}의 ${title} 자리를 빼앗았다.`;
    becomeLeader(s, leader, out);
  }
  return out;
}

/** 문파의 신물: 우두머리 자리와 함께 넘어가는 전설 병기 (문파 이름 → 전설 id) */
export const SECT_RELIC: Record<string, string> = { 천마신교: 'heavendemon' };
const relicOf = (sectId: string) => SECT_RELIC[SECT[sectId].name.replace(/\(.*\)/, '')] ?? null;

/** 인물이 들고 있는 전설 병기 */
export function heldLegends(holder: Person | Player) {
  return [holder.weapon, holder.shield].filter((w): w is Weapon => !!w?.legendId);
}

/** 전설 병기를 다른 사람에게 넘긴다. 잃은 NPC는 평범한 병기로 바꿔 든다 */
export function moveLegend(s: GameState, from: Person, legendId: string, to: Person | Player) {
  const slot = from.weapon?.legendId === legendId ? 'weapon' : from.shield?.legendId === legendId ? 'shield' : null;
  if (!slot) return null;
  const wpn = from[slot]!;
  from[slot] = slot === 'weapon' ? { uid: `w${s.world.nextId++}`, kind: wpn.kind, grade: 3 } : null;
  if (to.id === PLAYER_ID) {
    const p = to as Player;
    p.inventory.push(wpn);
    if (!p.legendsSeen.includes(legendId)) p.legendsSeen.push(legendId);
  } else if (wpn.kind === 'shield') to.shield = wpn;
  else to.weapon = wpn;
  s.world.legendOwner[legendId] = to.id;
  return wpn;
}

const sealNote = (s: GameState, legendId: string) => {
  const l = LEGEND[legendId];
  return s.player.stage < l.reqStage ? `아직 봉인되어 있다. ${realmName(l.reqStage)}에 이르면 깨어난다.` : l.effectText;
};

function gainLegendNotice(s: GameState, legendId: string, how: string, chron: string, out?: FightOutcome) {
  const l = LEGEND[legendId];
  const line = `${how} ${l.name}을(를) 손에 넣었다. ${sealNote(s, legendId)}`;
  if (out) out.text += ` ${line}`;
  notify(s, '전설 병기', line, 'good', true);
  chronicle(s, `${s.player.name}이(가) ${chron} ${l.name}을(를) 얻었다.`, true, true);
}

/**
 * 비무·복속에서 전설 병기를 든 자를 꺾으면, 병기가 새 주인을 고를 수 있다.
 * 설계 추정치: 기본 15%, 상대보다 한 단계 높을 때마다 +4%, 병기 요구 경지에 이르렀으면 +10%, 5~50%.
 * 천마검은 마공 심법을 쓰는 사람만 고른다. (문파의 신물은 우두머리 자리를 이으면 확률 없이 넘어온다: becomeLeader)
 */
export const legendChoiceChance = (myStage: number, foeStage: number, reqStage: number) =>
  Math.min(0.5, Math.max(0.05, 0.15 + 0.04 * (myStage - foeStage) + (myStage >= reqStage ? 0.1 : 0)));

function legendChoice(s: GameState, foe: Person, out: FightOutcome) {
  const p = s.player;
  for (const w of heldLegends(foe)) {
    const l = LEGEND[w.legendId!];
    const mind = p.loadout.mind ? ART[p.loadout.mind] : null;
    if (l.effect.type === 'demonsword' && !mind?.natures.includes('demonic')) {
      out.text += ` ${l.name}이(가) 그대를 외면했다. 마공을 익힌 자만 주인으로 삼는다.`;
      continue;
    }
    const chance = legendChoiceChance(p.stage, foe.stage, l.reqStage);
    if (withWorldRng(s, (r) => r.chance(chance))) {
      moveLegend(s, foe, l.id, p);
      gainLegendNotice(s, l.id, `${foe.name}을(를) 꺾자 병기가 그대를 새 주인으로 골랐다.`, `${foe.name}을(를) 꺾고 병기의 선택을 받아`, out);
    } else {
      out.text += ` ${l.name}은(는) 아직 ${foe.name}의 손을 떠나지 않았다.`;
    }
  }
}

/** 우두머리 자리에 오른다. prev: 물러난 전임자 (신물을 물려받는다) */
export function becomeLeader(s: GameState, prev?: Person | null, out?: FightOutcome) {
  const p = s.player, m = p.membership!;
  m.rank = 3;
  s.world.sects[m.sectId].leaderId = PLAYER_ID;
  const sect = SECT[m.sectId];
  const lt = leaderTitle(m.sectId);
  const title = sect.name === '천마신교' ? '천마' : `${sect.name} ${lt}`;
  grantTitle(s, title);
  notify(s, lt, `${sect.name}의 ${lt}이(가) 되었다. 이제 다른 문파를 복속시킬 수 있다.`, 'good', true);
  chronicle(s, `${p.name}이(가) ${sect.name}의 ${lt}에 올랐다.`, true, true);
  // 신물은 자리와 함께 넘어온다. 전임자가 죽었으면 유품으로 받는다
  const relic = relicOf(m.sectId);
  if (relic && prev && heldLegends(prev).some((w) => w.legendId === relic)) {
    moveLegend(s, prev, relic, p);
    gainLegendNotice(s, relic, `${lt} 자리와 함께`, `${sect.name} ${lt} 자리와 함께`, out);
  }
}

/** NPC를 우두머리에 앉힌다. 전임자가 신물을 들고 있었으면 함께 넘긴다 */
export function installLeader(s: GameState, sectId: string, heir: Person, prev: Person | null) {
  const st = s.world.sects[sectId];
  heir.role = 'leader'; st.leaderId = heir.id;
  const relic = relicOf(sectId);
  if (prev && relic && heldLegends(prev).some((x) => x.legendId === relic)) moveLegend(s, prev, relic, heir);
  const lt = leaderTitle(sectId);
  chronicle(s, `${SECT[sectId].name}의 새 ${lt}으로 ${heir.name}이(가) 올랐다.`);
}

/** 계승 제안을 띄운다. 답할 때까지 시간이 멈춘다 */
export function offerSuccession(s: GameState, offer: SuccessionOffer) {
  s.player.succession = offer;
  s.settings.paused = true;
}

/** 계승 제안에 대한 선택지 */
export function successionChoices(s: GameState): { id: 'accept' | 'decline' | 'force'; label: string; desc: string }[] {
  const o = s.player.succession;
  if (!o) return [];
  const lt = leaderTitle(o.sectId);
  const rival = o.rivalId ? s.world.people[o.rivalId] : null;
  if (o.kind === 'heir') {
    return [
      { id: 'accept', label: '수락한다', desc: `${lt} 자리에 오른다. ${lt}은(는) 하산할 수 없다.` },
      { id: 'decline', label: '거절한다', desc: o.reason === 'abdicate' ? '전임자가 자리를 지킨다. 몇 해 동안은 다시 묻지 않는다.' : rival ? `${rival.name}이(가) 자리를 잇는다.` : '자리는 비어 둔다.' },
    ];
  }
  return [
    { id: 'accept', label: '따른다', desc: `${rival?.name ?? '새 우두머리'}을(를) ${lt}으로 인정한다.` },
    { id: 'force', label: '힘으로 제압한다', desc: `${rival?.name ?? '새 우두머리'}에게 결투를 걸어 자리를 빼앗는다. 지면 중상을 입고 문파 명성을 잃는다.${SECT[o.sectId].align === 'orthodox' ? ' 정파에서는 하극상으로 기록된다.' : ''}` },
  ];
}

/** 계승 제안에 답한다. force는 결투 결과를 돌려준다 */
export function resolveSuccession(s: GameState, choice: 'accept' | 'decline' | 'force'): FightOutcome | string {
  const p = s.player, o = p.succession;
  if (!o) return '받은 제안이 없다';
  p.succession = null;
  const m = p.membership;
  if (!m || m.sectId !== o.sectId || !p.alive) return '이미 지난 일이다';
  const sect = SECT[o.sectId], lt = leaderTitle(o.sectId);
  const prev = o.prevId ? s.world.people[o.prevId] ?? null : null;
  const rival = o.rivalId ? s.world.people[o.rivalId] ?? null : null;
  if (o.kind === 'heir') {
    if (choice === 'accept') {
      if (o.reason === 'abdicate' && prev) {
        prev.role = 'elder';
        chronicle(s, `${sect.name}의 ${lt} ${prev.name}이(가) ${p.name}에게 자리를 물려주었다.`, true);
      }
      becomeLeader(s, prev);
      return `${sect.name}의 ${lt} 자리에 올랐다.`;
    }
    if (o.reason === 'abdicate') {
      p.successionCooldown = curMonth(s) + 60;
      return `${lt}의 지명을 사양했다. ${prev?.name ?? '전임자'}이(가) 자리를 지킨다.`;
    }
    if (rival?.alive) { installLeader(s, o.sectId, rival, prev); return `자리를 사양했다. ${rival.name}이(가) ${lt}에 올랐다.`; }
    return `자리를 사양했다. ${sect.name}의 ${lt} 자리는 비어 있다.`;
  }
  // 다른 장로가 자리를 이은 경우
  if (choice !== 'force' || !rival?.alive) return `${rival?.name ?? '새 우두머리'}을(를) ${lt}으로 따르기로 했다.`;
  const out = fight(s, rival, { lethal: false });
  busy(s, 15, `${lt} 자리 다툼`);
  if (sect.align === 'orthodox') applyTags(s, {}, -5);
  if (out.won) {
    rival.role = 'elder';
    out.text += ` ${rival.name}을(를) 꺾고 ${lt} 자리를 빼앗았다.`;
    if (sect.align === 'orthodox') { s.world.sects[o.sectId].fame = Math.max(0, s.world.sects[o.sectId].fame - 100); chronicle(s, `${sect.name}에서 하극상이 일어났다.`, true); }
    becomeLeader(s, rival, out);
  } else {
    m.sectFame = Math.max(0, m.sectFame - 150);
    out.text += ` 자리 다툼에서 밀려나 문파 명성을 잃었다.`;
  }
  return out;
}

// ───────── 재가입 ─────────
export function rejoinStatus(s: GameState, sectId: string) {
  const p = s.player;
  const ex = [...p.expulsions].reverse().find((e) => e.sectId === sectId);
  if (!ex) return null;
  if (ex.permanent || (p.rejoinCount[sectId] ?? 0) >= 2) return { possible: false, merit: 0, need: 0 };
  // 1단계 속죄: 파문 뒤 쌓은 공덕이 파문 사유 수치의 2배
  const merit = (p.tagTotals.relief ?? 0) + (p.tagTotals.chivalry ?? 0) + (p.tagTotals.mediate ?? 0);
  const base = (ex as Expulsion & { meritAt?: number }).meritAt ?? 0;
  return { possible: true, merit: merit - base, need: ex.count * 2 };
}

export function startRejoin(s: GameState, sectId: string, path: 'duel' | 'service'): FightOutcome | string {
  const b = block(s); if (b) return b;
  const st = rejoinStatus(s, sectId);
  if (!st?.possible) return '다시 받아주지 않는다';
  if (st.merit < st.need) return `공덕이 부족하다 (${st.merit}/${st.need})`;
  const p = s.player;
  if (s.world.sects[sectId].regionId && s.world.sects[sectId].regionId !== p.regionId) return '그 문파가 있는 곳에 가야 한다';
  const complete = () => {
    p.rejoinCount[sectId] = (p.rejoinCount[sectId] ?? 0) + 1;
    p.expulsions = p.expulsions.filter((e) => e.sectId !== sectId || e.permanent);
    p.membership = { sectId, joinedMonth: curMonth(s), sectFame: 50, learnedCore: true, tags: {}, warnings: 0, missionMonth: curMonth(s) + 3, missionRefused: 0, rank: 0 };
    p.sectId = sectId;
    for (const k of p.confiscated[sectId] ?? []) p.arts.push({ artId: k.artId, mastery: Math.max(0, k.mastery - 10) });
    delete p.confiscated[sectId];
    notify(s, '재가입', `${SECT[sectId].name}에 다시 받아들여졌다. 몰수됐던 무공을 돌려받았다(숙련도 일부 손실).`, 'good', true);
    chronicle(s, `${p.name}이(가) ${SECT[sectId].name}에 다시 돌아왔다.`, false, true);
  };
  if (path === 'service') { busy(s, 12 * DAYS_PER_MONTH, '문파 봉사'); complete(); return '1년 동안 문파에 봉사했다'; }
  if (isInjured(s)) return injuredBlock(s)!;
  // 2단계 시련: 장로와 비무. 이기지 않아도 일정 시간 버티면 통과
  const elder = Object.values(s.world.people).find((x) => x.alive && x.sectId === sectId && x.role === 'elder') ?? makeEnemy(s, p.stage + 2, sectId);
  const out = fight(s, elder, { duel: true });
  const endured = out.won || out.result.turns >= 10;
  busy(s, 10, '재가입 시련');
  if (endured) { if (!out.won) p.injuryUntil = curMonth(s); complete(); }
  return out;
}

// ───────── 은거 ─────────
export function retire(s: GameState): string | null {
  const p = s.player;
  if (age(s) < 50) return '50세가 넘어야 강호를 떠날 수 있다';
  if (!p.alive || p.retired) return '이미 끝난 행보다';
  p.retired = true;
  if (!p.endings.includes('retire')) p.endings.push('retire');
  notify(s, '엔딩: 은거', '검을 내려놓고 산으로 들어갔다. 강호는 그대를 전설로만 기억한다.', 'good', true);
  chronicle(s, `${p.name}이(가) 강호를 떠나 은거했다.`, true, true);
  return null;
}

export function refreshTop10(s: GameState) {
  const prev = s.world.top10.indexOf(PLAYER_ID);
  const list = computeTop10(s.world, s.player.alive && !s.player.retired ? [s.player] : []);
  s.world.top10 = list;
  const now = list.indexOf(PLAYER_ID);
  if (now >= 0 && now !== prev) { notify(s, '천하십대고수 개편', `천하십대고수 ${now + 1}위에 이름이 올랐다.`, 'good'); grantTitle(s, '천하십대고수'); }
}

export { REGION, monthOf };

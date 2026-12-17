import { Battle, BATTLE_ITEMS, npcItems, type BattleResult } from '../combat';
import { Melee } from '../melee';
import { type AfterSpec, beginAftermath } from '../aftermath';
import { makePerson, tierRank, typicalFill } from '../people';
import { ART, MISC_ARTS, SECT, SECTS, commonArtsOfSect, masteryCap, realmIndex, statCap, tierOf, type Tier } from '../rules';
import { chronicle, curMonth, notify, withWorldRng } from '../state';
import { type ArtData, type Fighter, type GameState, type Person, type Player, type Quest } from '../types';
import { age, applyTags } from './common';
import { markGuide } from '../guide';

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
const UNORTHODOX_ARTS = () => [...SECTS.filter((x) => x.align === 'unorthodox').flatMap((x) => commonArtsOfSect(x.id)), ...MISC_ARTS];

/**
 * 의뢰·조우 상대. 경지 차이(쉬움·보통·위험·생사결)가 실제 승률과 맞도록 플레이어에 맞춘다 (추정치: 1차 조정).
 * - 능력치: 플레이어 수련도의 93~103% (그 경지 평균의 80% 밑으로는 내리지 않음). 경지 차이만큼 상한이 높아 위 경지일수록 세다
 * - 무공: (삼류를 벗어나면) 절반은 플레이어 주 무공과 같은 등급, 절반은 한 등급 아래까지 올라온다. 문파 없는 흑도는 사파 무공을 쓴다
 * - 맹수: 무공 대신 사람보다 질긴 몸과 힘 (체력·근력 1.3배, 상한 무시)
 * 문파 장문인·장로 같은 세상 인물은 맞추지 않는다. 한 경지 넘게 아래인 상대도 맞추지 않는다 (그 경지 평균 그대로).
 * 경지 자체는 부르는 쪽이 정한다: 의뢰·조우는 일의 성격에 맞는 범위 안에서만 고른다 (foeRealm.ts).
 */
export function makeEnemy(s: GameState, stage: number, sectId: string | null, family?: ArtData['family'], role: Person['role'] = 'wanderer'): Person {
  return withWorldRng(s, (r) => {
    const beast = role === 'beast';
    // 플레이어에 맞추는 것은 비슷한 경지(한 경지 아래부터)의 상대뿐이다. 한참 아래 경지의 산적이 플레이어만 한 무공·수련도를 갖고 나오지 않는다
    const near = realmIndex(stage) >= realmIndex(s.player.stage) - 1;
    const pt = near ? playerTier(s.player) : null;
    const minTier = pt && !beast && s.player.stage > 3 ? (r.chance(0.5) ? pt : (['misc', 'misc', 'basic', 'core', 'coreUp'] as Tier[])[tierRank[pt]]) : undefined; // 절반은 같은 등급, 절반은 한 등급 아래
    const arts = beast ? { pool: MISC_ARTS, family: 'fist' as const } : { minTier, family, pool: sectId ? undefined : UNORTHODOX_ARTS() };
    const e = makePerson(r, `x${s.world.nextId++}`, { stage, sectId, role, age: r.int(20, 55), month: curMonth(s), arts });
    const base = typicalFill(stage), want = near ? Math.max(base * 0.8, trainedFill(s.player) * r.range(0.93, 1.03)) : base;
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

export function fight(s: GameState, enemy: Person, opts: { lethal?: boolean; duel?: boolean; label?: string; hp0?: number; after?: AfterSpec } = {}): FightOutcome {
  const p = s.player;
  const result = presets.shift() ?? withWorldRng(s, (r) => new Battle(p, enemy, r, { items: battleItems(p), foeItems: npcItems(enemy), hp0: opts.hp0 }).runAuto());
  for (const [id, n] of Object.entries(result.itemsUsed)) { const it = p.items.find((x) => x.id === id); if (it) it.count = Math.max(0, it.count - n); }
  p.items = p.items.filter((x) => x.count > 0);
  if (result.itemsUsed.poison) applyTags(s, { poison: result.itemsUsed.poison });
  markGuide(s, 'fight');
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
      if (k) k.mastery = Math.min(masteryCap(ART[k.artId], p.stage), k.mastery + (p.constitution === 'battleborn' ? 2.4 : 0.8));
    }
    if (p.constitution === 'battleborn' && p.stage < 27) p.enlightenProgress = Math.min(1.5, p.enlightenProgress + 0.05); // 투골: 싸울수록 깨닫는다
    text = `${enemy.name}을(를) 꺾었다.`;
    // 승리 뒤 처분: 창을 띄우거나(시간 멈춤), 미리 정한 처분이면 바로 적용
    if (opts.after) { const t = beginAftermath(s, enemy, opts.after); if (t) text += ` ${t}`; }
  } else {
    p.losses++; enemy.wins++;
    if (opts.lethal) {
      died = true;
      text = `${enemy.name}에게 패해 목숨을 잃었다.`;
    } else {
      let months = withWorldRng(s, (r) => r.int(1, 6));
      if (p.constitution === 'ironbone') months = Math.ceil(months / 2);
      p.injuryUntil = curMonth(s) + months;
      text = `${enemy.name}에게 패해 중상을 입고 기절했다. 회복에 ${months}개월이 걸린다.`;
    }
  }
  return { result, enemy, won, died, text };
}

// ───────── 다대일 ─────────
export type HordeKind = NonNullable<Quest['hordeKind']>;

/**
 * 다대일 상대: 우두머리 하나 + 졸개 (n은 모두 합친 수, 2~5).
 * - 우두머리: 의뢰 경지 그대로 (makeEnemy가 플레이어 수련도에 맞춘다)
 * - 졸개: 우두머리보다 2~4단계 아래, 능력치 85% (추정치)
 * 첫째가 우두머리다.
 */
export function makeHorde(s: GameState, stage: number, n: number, kind: HordeKind, o: { sectId?: string | null; family?: ArtData['family']; leader?: Person } = {}): Person[] {
  const beast = kind === 'wolves';
  const role: Person['role'] = beast ? 'beast' : 'wanderer';
  const sectId = o.sectId ?? null, family = o.family;
  const leader = o.leader ?? makeEnemy(s, stage, sectId, family, role);
  const out = [leader];
  for (let k = 1; k < n; k++) {
    const st = Math.max(1, stage - withWorldRng(s, (r) => r.int(2, 4)));
    const m = makeEnemy(s, st, sectId, family, role);
    for (const key of ['con', 'str', 'agi', 'qi'] as const) m.stats[key] = Math.round(m.stats[key] * 0.85);
    m.weapon = beast ? null : m.weapon && m.weapon.grade > 1 ? { ...m.weapon, grade: 1 } : m.weapon; // 졸개는 좋은 병기가 없다
    out.push(m);
  }
  const nm = HORDE_NAMES[kind];
  if (beast) leader.name = nm.leader;
  else if (!o.leader) leader.name = `${nm.leader} ${leader.name}`; // 정해진 우두머리는 이름을 그대로 둔다
  out.slice(1).forEach((m, k) => { m.name = `${nm.minion} ${k + 1}`; if (beast) m.role = 'beast'; });
  if (beast && !o.leader) leader.role = 'beast';
  return out;
}
const HORDE_NAMES: Record<HordeKind, { leader: string; minion: string }> = {
  bandits: { leader: '채주', minion: '산적' },
  ambush: { leader: '복면 두목', minion: '복면인' },
  wolves: { leader: '우두머리 이리', minion: '이리' },
  siege: { leader: '토벌대장', minion: '토벌대원' },
};

/** 화면에서 다대일 수동·액션 전투를 시작할 때 쓰는 전투 객체 */
export function startMelee(s: GameState, foes: Person[], hp0?: number) {
  return withWorldRng(s, (r) => new Melee(s.player, foes, r, { items: battleItems(s.player), foeItems: foes.map((f) => npcItems(f)), hp0 }));
}

/** 플레이어 vs 적 여럿. 결과 처리는 fight()와 같고, 지면 모두에게 진 것으로 친다. enemy는 우두머리 */
export function groupFight(s: GameState, foes: Person[], opts: { lethal?: boolean; hp0?: number; after?: AfterSpec } = {}): FightOutcome {
  const p = s.player;
  const preset = presets.shift() ?? withWorldRng(s, (r) => new Melee(p, foes, r, { items: battleItems(p), foeItems: foes.map((f) => npcItems(f)), hp0: opts.hp0 }).runAuto());
  presets.unshift(preset);
  const out = fight(s, foes[0], { ...opts, after: opts.after && { ...opts.after, group: foes.length } });
  if (out.won) { for (const f of foes.slice(1)) f.losses++; out.text = out.text.replace(`${foes[0].name}을(를) 꺾었다.`, `${foes.length}명을 홀로 상대해 모두 쓰러뜨렸다.`); }
  else out.text = out.text.replace(`${foes[0].name}에게`, `${foes[0].name} 일당 ${foes.length}명에게`);
  return out;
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

/** 그 문파의 최강자 (살아 있는 인물 중 가장 높은 경지) */
export function strongestOf(s: GameState, sectId: string): Person | null {
  const ps = Object.values(s.world.people).filter((x) => x.alive && x.sectId === sectId && x.role !== 'guardian');
  return ps.sort((a, b) => b.stage - a.stage)[0] ?? null;
}

export function recordStrongest(s: GameState, sectId: string, enemy: Person) {
  const top = strongestOf(s, sectId);
  if (top && top.id === enemy.id && !s.player.beatStrongest.includes(sectId)) {
    s.player.beatStrongest.push(sectId);
    notify(s, '최강자 격파', `${SECT[sectId].name}의 최강자 ${enemy.name}을(를) 꺾었다. (${s.player.beatStrongest.length}/${Object.values(s.world.sects).filter((x) => !x.destroyed).length})`, 'good');
  }
}

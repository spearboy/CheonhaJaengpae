// 공성전: 다른 문파의 산문을 깨고 서열 낮은 고수부터 우두머리까지 차례로 꺾는다.
// 산문 돌파(문도 다대일) → 서열 3위 → 서열 2위 → 우두머리(서열 1위). 이긴 판 사이에는 숨을 고르며(체력 일부 회복) 물러날 수도 있다.
// 우두머리를 꺾으면 처분 창에서 우두머리의 처분과 함께 문파를 복속·흡수·봉문 중 하나로 처리한다 (conquest.ts).
// 상대 경지는 세상 인물 그대로다. 공성전이라고 플레이어에 맞춰 올리지 않는다 (사용자 방침).
import { SECT, leaderTitle } from '../rules';
import { chronicle, curMonth, notify, withWorldRng } from '../state';
import type { GameState, Person } from '../types';
import type { BattleResult } from '../combat';
import { applyConquest } from '../conquest';
import { PLAYER_ID } from './player';
import { addFame, applyTags, block, busy, injuredBlock } from './common';
import { type FightOutcome, fight, groupFight, makeEnemy, recordStrongest, strongestOf } from './battle';
import { legendChoice } from './leader';

export interface SiegeStep {
  kind: 'gate' | 'rank' | 'leader';
  /** 화면에 보일 이름: 산문 돌파 · 서열 3위 · 서열 2위 · 장문인 */
  label: string;
  /** 상대. 다대일이면 여럿 (첫째가 앞장선 자) */
  foes: Person[];
  /** 문파 안 서열 (1 = 우두머리) */
  rank?: number;
}

/** 공성전에서 이긴 판 뒤 다음 판 체력: 남은 체력 + 최대 체력의 15% (추정치. 무림대회는 10%) */
export const SIEGE_HEAL = 0.15;
export const siegeNextHp = (r: BattleResult) => Math.min(r.maxHp[0], r.hpLeft[0] + r.maxHp[0] * SIEGE_HEAL);
/** 산문을 지키는 문도 수 (다대일) */
export const GATE_SIZE = 3;

const bare = (n: string) => n.replace(/\(.*\)/, '');

/** 공성전을 걸 수 없으면 그 까닭 */
export function siegeBlock(s: GameState, sectId: string): string | null {
  const b = block(s) ?? injuredBlock(s); if (b) return b;
  const p = s.player;
  if (p.membership?.rank !== 3) return '문파의 우두머리(장문인·교주·가주…)만 다른 문파를 칠 수 있다';
  if (sectId === p.membership.sectId) return '제 문파를 칠 수는 없다';
  const st = s.world.sects[sectId];
  if (!st) return '그런 문파가 없다';
  if (st.destroyed) return '이미 봉문한 문파다';
  if (st.vassalOf === PLAYER_ID) return '이미 휘하에 든 문파다';
  return null;
}

/** 그 문파의 우두머리 (없으면 최강자) */
export function sectHead(s: GameState, sectId: string): Person | null {
  const st = s.world.sects[sectId];
  const lid = st?.leaderId;
  const leader = lid && lid !== PLAYER_ID ? s.world.people[lid] : null;
  return leader?.alive ? leader : strongestOf(s, sectId);
}

/**
 * 공성전 순서. 세상 인물 그대로 세운다: 우두머리 밖의 문도를 경지 순으로 서열을 매겨 2위·3위가 나서고,
 * 남은 제자들이 산문을 지킨다. 산문 문도가 모자라면 그 문파 이름의 무명 문도로 채운다 (세상에 남지 않는 일회성 인물).
 * 화면이 한 번 만든 순서를 그대로 siegeRun에 넘긴다 (일회성 인물이 같아야 하므로).
 */
export function siegeLadder(s: GameState, sectId: string): SiegeStep[] {
  const head = sectHead(s, sectId);
  if (!head) return [];
  const title = leaderTitle(sectId);
  const ranked = Object.values(s.world.people)
    .filter((x) => x.alive && x.sectId === sectId && x.id !== head.id && !['guardian', 'hidden', 'origin', 'ascended'].includes(x.role))
    .sort((a, b) => (a.role === 'elder' ? 0 : 1) - (b.role === 'elder' ? 0 : 1) || b.stage - a.stage);
  const [second, third, ...rest] = ranked;
  const gate = rest.filter((x) => x.role === 'disciple').slice(0, GATE_SIZE);
  // 산문 문도 채우기: 그 문파 제자 수준 (우두머리보다 한참 아래, 3단계 이상)
  while (gate.length < GATE_SIZE) {
    const lo = Math.max(3, head.stage - 12), hi = Math.max(lo, Math.min(12, head.stage - 6));
    const x = makeEnemy(s, withWorldRng(s, (r) => r.int(lo, hi)), sectId, undefined, 'disciple');
    x.name = `${bare(SECT[sectId].name)} 문도 ${gate.length + 1}`;
    gate.push(x);
  }
  const steps: SiegeStep[] = [{ kind: 'gate', label: '산문 돌파', foes: gate }];
  if (third) steps.push({ kind: 'rank', label: '서열 3위', foes: [third], rank: 3 });
  if (second) steps.push({ kind: 'rank', label: '서열 2위', foes: [second], rank: 2 });
  steps.push({ kind: 'leader', label: head.id === s.world.sects[sectId].leaderId ? title : `${title} 대행`, foes: [head], rank: 1 });
  return steps;
}

export interface SiegeOutcome {
  /** 우두머리까지 모두 꺾었다 */
  won: boolean;
  /** 이긴 판 수 */
  cleared: number;
  /** 스스로 물러났다 */
  retreated: boolean;
  /** 마지막으로 치른 싸움 (진 판 또는 우두머리 판) */
  last: FightOutcome | null;
  text: string;
}

/**
 * 공성전을 치른다. 화면이 직접 싸운 결과는 withPreset으로 차례로 넘긴다 (판마다 하나).
 * stopAfter: 그만큼 이긴 뒤 물러난다 (화면에서 '물러난다'를 고른 경우).
 */
export function siegeRun(s: GameState, sectId: string, ladder = siegeLadder(s, sectId), o: { stopAfter?: number } = {}): SiegeOutcome | string {
  const b = siegeBlock(s, sectId); if (b) return b;
  const p = s.player;
  const st = s.world.sects[sectId];
  const name = SECT[sectId].name;
  if (!ladder.length) {
    const r = applyConquest(s, sectId, 'absorb');
    return typeof r === 'string' ? r : { won: true, cleared: 0, retreated: false, last: null, text: `지킬 사람이 없는 ${name}을(를) 거두었다. ${r.text}` };
  }
  const lines: string[] = [];
  let hp0: number | undefined;
  let cleared = 0;
  let last: FightOutcome | null = null;
  const stop = Math.min(ladder.length, o.stopAfter ?? ladder.length);
  for (const step of ladder.slice(0, stop)) {
    const out = step.kind === 'gate'
      ? groupFight(s, step.foes, { hp0 })
      : fight(s, step.foes[0], { hp0, after: step.kind === 'leader' ? { kind: 'conquer', title: `${name} 공성전`, siegeOf: sectId } : undefined });
    last = out;
    if (!out.won) { lines.push(`${step.label}에서 막혔다. ${out.text}`); break; }
    cleared++;
    hp0 = siegeNextHp(out.result);
    const foe = step.foes[0];
    if (step.kind === 'gate') lines.push(`산문을 지키던 문도 ${step.foes.length}명을 쓰러뜨리고 산문을 넘었다.`);
    else if (step.kind === 'rank') {
      lines.push(`${step.label} ${foe.name}을(를) 꺾었다.`);
      if (s.world.people[foe.id] === foe) foe.injuryUntil = Math.max(foe.injuryUntil ?? 0, curMonth(s) + 2);
    }
  }
  const won = cleared === ladder.length;
  const retreated = !won && cleared === stop && stop < ladder.length;
  if (retreated) lines.push(`${ladder[cleared].label}을(를) 앞두고 물러났다.`);

  busy(s, won ? 30 : 10 + cleared * 5, `${name} 공성전`);
  applyTags(s, { expand_power: 1 }, -1);
  s.world.tension = Math.min(100, s.world.tension + 2 + cleared);
  st.relation = Math.max(-100, st.relation - 8 * Math.max(1, cleared));

  if (won && last) {
    const head = ladder[ladder.length - 1].foes[0];
    addFame(s, 250);
    recordStrongest(s, sectId, head);
    legendChoice(s, head, last);
    notify(s, '공성전', `${name}의 ${leaderTitle(sectId)} ${head.name}까지 꺾었다. 이제 이 문파를 어찌할지 정할 차례다.`, 'good');
    chronicle(s, `${p.name}이(가) ${name}의 산문을 깨고 ${leaderTitle(sectId)} ${head.name}을(를) 꺾었다.`, true, true);
    lines.push(`${leaderTitle(sectId)} ${head.name}마저 쓰러졌다.`);
  } else if (cleared > 0) {
    chronicle(s, `${p.name}이(가) ${name}을(를) 쳤으나 ${retreated ? '물러났다' : '뜻을 이루지 못했다'}.`, false, true);
  }
  return { won, cleared, retreated, last, text: lines.join(' ') };
}

// 액션 전투 난이도 측정: 사람을 흉내 낸 봇(반응 0.22~0.34초)이 같은 경지 의뢰 상대와 싸운 승률
import { describe, expect, it } from 'vitest';
import { joinSect, makeEnemy } from '../../core/game';
import { newGame } from '../../core/meta';
import { ARTS, SECTS, statCap } from '../../core/rules';
import type { Fighter } from '../../core/types';
import { HUMAN, simDuel, type SimOpts } from './duelSim';
import { TUNING, TUNING_BEFORE } from './tuning';

function setup(st: number) {
  const s = newGame(0, { name: 't', origin: 'commoner', seed: st });
  const sect = SECTS.find((x) => x.name === '화산파')!;
  s.player.regionId = s.world.sects[sect.id].regionId ?? s.player.regionId;
  joinSect(s, sect.id);
  const p = s.player;
  p.stage = st;
  for (const k of ['con', 'str', 'agi', 'int', 'qi'] as const) p.stats[k] = statCap(st) * 0.93;
  const atk = ARTS.filter((a) => a.sectId === sect.id && a.family === 'sword').sort((a, b) => b.power - a.power)[0];
  p.arts.push({ artId: atk.id, mastery: 100 });
  p.loadout.attack = [atk.id, null];
  const foes: Fighter[] = Array.from({ length: 12 }, (_, k) => makeEnemy(s, st, SECTS[(k * 7) % SECTS.length].id));
  return { p, foes };
}

function measure(st: number, o: SimOpts, n = 3) {
  const { p, foes } = setup(st);
  let w = 0, games = 0, time = 0, dealt = 0, taken = 0, reacted = 0, atk = 0, hp = 0, justs = 0;
  foes.forEach((f, fi) => { for (let k = 0; k < n; k++) {
    const r = simDuel(p, f, fi * 100 + k + 1, o);
    games++; if (r.win) w++; time += r.time; dealt += r.hitsDealt; taken += r.hitsTaken; reacted += r.foeReacted; atk += r.myAttacks; hp += r.win ? r.hpLeft : 0; justs += r.justs;
  } });
  return { win: +(w / games).toFixed(2), secs: +(time / games).toFixed(1), dealt: +(dealt / games).toFixed(1), taken: +(taken / games).toFixed(1), foeReactPerMyAtk: +(reacted / Math.max(1, atk)).toFixed(2), hpLeftWhenWin: +(hp / Math.max(1, w)).toFixed(2), justs: +(justs / games).toFixed(1) };
}

const SHOW = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.SIM_REPORT; // SIM_REPORT=1 npx vitest run difficulty --silent=false

describe('액션 난이도 (화면 없는 측정)', () => {
  it.runIf(SHOW)('보고서: 원인별로 하나씩 바꿔 본다', () => {
    const rows: [string, SimOpts][] = [
      ['이전 값', { tuning: TUNING_BEFORE }],
      ['이전 + 적 예비 동작만', { tuning: { ...TUNING_BEFORE, foeWindup: TUNING.foeWindup, foeChainWindup: TUNING.foeChainWindup } }],
      ['이전 + 적 반응만 사람 수준', { tuning: { ...TUNING_BEFORE, reactBase: TUNING.reactBase, reactSkill: TUNING.reactSkill, reactDelayBase: TUNING.reactDelayBase, reactDelaySkill: TUNING.reactDelaySkill, reactDelayJitter: TUNING.reactDelayJitter } }],
      ['이전 + 몸 빼내기·받아치기만', { tuning: { ...TUNING_BEFORE, breakoutHits: TUNING.breakoutHits, breakoutBase: TUNING.breakoutBase, breakoutSkill: TUNING.breakoutSkill, riposteBase: TUNING.riposteBase, riposteSkill: TUNING.riposteSkill } }],
      ['새 값', { tuning: TUNING }],
      ['새 값 + 저스트 회피', { tuning: TUNING, just: true }],
      ['새 값 + 저스트, 서툰 사람', { tuning: TUNING, just: true, bot: { ...HUMAN, reaction: [0.3, 0.45], defend: 0.6 } }],
      ['이전 값, 반응 0초 봇(상한)', { tuning: TUNING_BEFORE, bot: { ...HUMAN, reaction: [0, 0.02], defend: 1 } }],
    ];
    for (const st of [6, 12, 18]) for (const [name, o] of rows) console.log(st, name, JSON.stringify(measure(st, o)));
  }, 600_000);

  it('같은 경지 상대: 사람 반응 속도로도 이길 만하되 쉽지는 않다', () => {
    const before = measure(12, { tuning: TUNING_BEFORE }, 2);
    const now = measure(12, { tuning: TUNING }, 2);
    expect(now.win).toBeGreaterThan(before.win + 0.15);
    expect(now.win).toBeGreaterThan(0.45);
    expect(now.win).toBeLessThan(0.92);
  }, 120_000);

  it('저스트 회피를 쓰면 더 유리하다', () => {
    const off = measure(12, { tuning: TUNING }, 2);
    const on = measure(12, { tuning: TUNING, just: true }, 2);
    expect(on.justs).toBeGreaterThan(0.5);
    expect(on.win).toBeGreaterThanOrEqual(off.win);
  }, 120_000);
});

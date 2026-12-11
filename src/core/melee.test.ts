// 다대일 전투: 공유 플레이어 쪽, 인원수 보정, 승률 범위 (수치는 추정치)
import { describe, expect, it } from 'vitest';
import { winRate } from './combat';
import { joinSect, makeEnemy, makeHorde } from './game';
import { Melee, meleeBonus } from './melee';
import { newGame } from './meta';
import { ARTS, SECTS, statCap } from './rules';
import { Rng } from './rng';
import type { GameState } from './types';

function trained(st: number): GameState {
  const s = newGame(0, { name: 't', origin: 'commoner', seed: st });
  const sect = SECTS.find((x) => x.name === '화산파')!;
  s.player.regionId = s.world.sects[sect.id].regionId ?? s.player.regionId;
  expect(joinSect(s, sect.id)).toBeNull();
  const p = s.player;
  p.stage = st;
  for (const k of ['con', 'str', 'agi', 'int', 'qi'] as const) p.stats[k] = statCap(st) * 0.93;
  const atk = ARTS.filter((a) => a.sectId === sect.id && a.family === 'sword').sort((a, b) => b.power - a.power)[0];
  p.arts.push({ artId: atk.id, mastery: 100 });
  p.loadout.attack = [atk.id, null];
  return s;
}

function meleeRate(s: GameState, n: number, off = 0, trials = 12, runs = 60) {
  let w = 0, tot = 0;
  for (let k = 0; k < trials; k++) {
    const foes = makeHorde(s, s.player.stage + off, n, 'bandits', null);
    const rng = new Rng(k * 977 + n);
    for (let j = 0; j < runs; j++) { if (new Melee(s.player, foes, rng, { log: false }).runAuto().winner === 0) w++; tot++; }
  }
  return w / tot;
}

describe('다대일 전투', () => {
  it('플레이어 쪽은 하나를 함께 쓰고, 적을 모두 쓰러뜨려야 이긴다', () => {
    const s = trained(12);
    const foes = makeHorde(s, 9, 3, 'bandits');
    const m = new Melee(s.player, foes, new Rng(1));
    expect(m.fights.every((b) => b.S[0] === m.me)).toBe(true);
    expect(m.maxHp[0]).toBeCloseTo(m.fights[0].maxHp[0]);
    const r = m.runAuto();
    expect(r.foes.length).toBe(3);
    if (r.winner === 0) expect(r.foes.every((f) => f.hpLeft === 0)).toBe(true);
    else expect(r.hpLeft[0]).toBe(0);
    // 기록에는 어느 적과의 일인지 붙는다
    expect(m.events.every((e) => e.foe >= 0 && e.foe < 3)).toBe(true);
    expect(new Set(m.events.map((e) => e.foe)).size).toBeGreaterThan(1);
  });

  it('인원수만큼 능력치를 보정한다', () => {
    expect(meleeBonus(1)).toEqual({ hp: 1, atk: 1, speed: 1, guard: 0 });
    expect(meleeBonus(3).hp).toBeGreaterThan(meleeBonus(2).hp);
    expect(meleeBonus(9)).toEqual(meleeBonus(5));
  });

  it('보정이 있어도 같은 경지 무리는 쉽지 않다 (1:1 같은 경지 ~40%)', () => {
    const s = trained(15);
    const one = (() => { let w = 0; for (let k = 0; k < 10; k++) w += winRate(s.player, makeEnemy(s, 15, null), 60, k); return w / 10; })();
    const rates = [2, 3, 4, 5].map((n) => meleeRate(s, n));
    console.log('1:1', one.toFixed(2), '다대일 2~5', rates.map((x) => x.toFixed(2)).join(' '));
    for (const r of rates) { expect(r).toBeGreaterThan(0.2); expect(r).toBeLessThan(0.65); }
  });

  it('다른 경지에서도 이길 길이 있고, 두 단계 아래 무리는 더 쉽다', () => {
    for (const st of [6, 24]) {
      const s = trained(st);
      const same = meleeRate(s, 3, 0, 8, 40), easy = meleeRate(s, 3, -2, 8, 40);
      console.log('경지', st, '셋 같은 경지', same.toFixed(2), '두 단계 아래', easy.toFixed(2));
      expect(same).toBeGreaterThan(0.15); expect(same).toBeLessThan(0.85);
      expect(easy).toBeGreaterThan(same);
    }
  });
});

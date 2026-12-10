import { describe, expect, it } from 'vitest';
import { battle, winRate } from './combat';
import { Rng } from './rng';
import { ARTS } from './rules';
import { testFighter } from './testkit';

const sword = (g: string, p: number) => ARTS.find((a) => a.family === 'sword' && a.grade === g && a.power === p)!;

describe('전투 밸런스 (기획서 목표)', () => {
  it('같은 단계는 약 50%', () => {
    const r = winRate(testFighter(12), testFighter(12), 2000);
    expect(r).toBeGreaterThan(0.44);
    expect(r).toBeLessThan(0.56);
  });
  it.each([3, 12, 21])('단계 %i: 한 단계 아래 ~33%, 한 경지 아래 ~10%, 두 경지 아래 <2%', (s) => {
    const one = winRate(testFighter(s), testFighter(s + 1), 2000);
    const three = winRate(testFighter(s), testFighter(s + 3), 2000);
    const six = winRate(testFighter(s), testFighter(s + 6), 2000);
    console.log(`stage ${s}: +1 ${one} +3 ${three} +6 ${six}`);
    expect(one).toBeGreaterThan(0.25); expect(one).toBeLessThan(0.42);
    expect(three).toBeGreaterThan(0.05); expect(three).toBeLessThan(0.17);
    expect(six).toBeLessThan(0.02);
  });
  it('전투는 양쪽 행동 합계 12~26회로 끝난다 (수동 전투에서 고를 여지)', () => {
    const rng = new Rng(1);
    let total = 0;
    for (let i = 0; i < 300; i++) total += battle(testFighter(12), testFighter(12), rng).turns;
    const avg = total / 300;
    console.log('한쪽 평균 타격 수', avg);
    expect(avg).toBeGreaterThan(12);
    expect(avg).toBeLessThan(26);
  });
  it('입문 vs 극성 같은 무공은 약 22%', () => {
    const r = winRate(testFighter(12, undefined, 0), testFighter(12), 2000);
    console.log('입문 vs 극성', r);
    expect(r).toBeGreaterThan(0.12); expect(r).toBeLessThan(0.3);
  });
  it('핵심(1.3) vs 기본, 같은 단계 약 87%', () => {
    const r = winRate(testFighter(12, sword('core', 1.3).id), testFighter(12), 2000);
    console.log('핵심 vs 기본', r);
    expect(r).toBeGreaterThan(0.78);
  });
});

describe('연전 (무림대회)', () => {
  it('hp0로 남은 체력에서 시작하고, 다음 판은 최대 체력의 10%를 되찾는다', async () => {
    const { Battle } = await import('./combat');
    const { nextRoundHp } = await import('./game');
    const b = new Battle(testFighter(5), testFighter(5), new Rng(1), { hp0: 10 });
    expect(b.S[0].hp).toBe(10);
    const r = b.runAuto();
    const next = nextRoundHp(r);
    expect(next).toBeCloseTo(Math.min(r.maxHp[0], r.hpLeft[0] + r.maxHp[0] * 0.1));
  });
});

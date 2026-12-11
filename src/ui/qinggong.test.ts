import { describe, expect, it } from 'vitest';
import { Battle } from '../core/combat';
import { Rng } from '../core/rng';
import { ARTS } from '../core/rules';
import { testFighter } from '../core/testkit';
import { MARCH, QINGGONG, StepCtl, behind, foeStepFor, qinggongOf } from './qinggong';

const art = (id: string) => ARTS.find((a) => a.id === id)!;

describe('경공별 액션 특성', () => {
  it('표의 모든 id가 실제 경공 무공이고, 모든 경공이 표에 있다', () => {
    for (const id of Object.keys(QINGGONG)) expect(art(id)?.family).toBe('movement');
    const all = ARTS.filter((a) => a.family === 'movement').map((a) => a.id);
    // 표에 없는 경공은 무공 특성(trait)으로 동작이 정해져야 한다
    expect(all.filter((id) => !QINGGONG[id] && !art(id)?.trait)).toEqual([]);
  });
  it('특성으로 정해지는 추가 경공: 연보는 연속 대시, 잠영은 등 뒤로, 등공은 이단 도약, 어풍은 활강', () => {
    const byTrait = (t: string) => ARTS.find((a) => a.family === 'movement' && a.trait === t && !QINGGONG[a.id])!;
    expect(qinggongOf(byTrait('chain')).charges).toBe(2);
    expect(qinggongOf(byTrait('blink')).blink).toBeGreaterThan(0);
    expect(qinggongOf(byTrait('leap')).airJumps).toBe(1);
    expect(qinggongOf(byTrait('glide')).glide).toBe(true);
  });
  it('경공이 없으면 기본 대시 한 번', () => {
    const q = qinggongOf(null);
    expect(q.kind).toBe('dash');
    const c = new StepCtl(q);
    expect(c.press(3)).toBe('dash');
    expect(c.press(3)).toBe(null);
  });
  it('동창섬영보: 세 번 연달아 대시하고, 시간이 지나면 다시 찬다', () => {
    const c = new StepCtl(qinggongOf(art('a301'), 100));
    for (let k = 0; k < 3; k++) { expect(c.press(3)).toBe('dash'); c.tick(0.2, true); }
    expect(c.press(3)).toBe(null);
    for (let t = 0; t < 2; t += 0.1) c.tick(0.1, true);
    expect(c.charges).toBeGreaterThan(0);
  });
  it('혈영무흔보: 가까우면 배후 이동, 멀면 그냥 대시', () => {
    const q = qinggongOf(art('a185'), 100);
    expect(new StepCtl(q).press(4)).toBe('blink');
    expect(new StepCtl(q).press(q.blink + 1)).toBe('dash');
  });
  it('등 뒤 자리는 적이 바라보는 반대쪽', () => {
    const p = behind({ x: 0, z: 0 }, 0, 1.3); // 적이 +z를 본다
    expect(p.x).toBeCloseTo(0); expect(p.z).toBeCloseTo(-1.3);
  });
  it('제운종·운룡대팔식: 공중 도약 횟수, 땅에 닿으면 다시 찬다', () => {
    const c = new StepCtl(qinggongOf(art('a45')));
    expect(c.airJump()).toBe(true); expect(c.airJump()).toBe(true); expect(c.airJump()).toBe(false);
    c.tick(0.01, true);
    expect(c.airJump()).toBe(true);
    expect(qinggongOf(art('a23')).airJumps).toBe(1);
  });
  it('천마군림보: 군림 상태 동안 일정 간격으로 발걸음 타격, 다시 누르면 끝', () => {
    const c = new StepCtl(qinggongOf(art('a203'), 100));
    expect(c.press(5)).toBe('march');
    let stomps = 0;
    for (let t = 0; t < MARCH.time + 0.5; t += 0.05) if (c.tick(0.05, true).stomp) stomps++;
    expect(stomps).toBeGreaterThanOrEqual(5);
    expect(c.march).toBe(0);
    expect(c.press(5)).toBe(null); // 재사용 대기
    const d = new StepCtl(qinggongOf(art('a203'), 100));
    d.press(5);
    expect(d.press(5)).toBe('endMarch');
  });
  it('숙련도가 높을수록 재사용이 빠르다', () => {
    expect(qinggongOf(art('a301'), 100).dashCd).toBeLessThan(qinggongOf(art('a301'), 0).dashCd);
  });
});

describe('Battle.stepHit (경공 타격)', () => {
  it('경공이 없으면 아무 일도 없다', () => {
    const b = new Battle(testFighter(12), testFighter(12), new Rng(1));
    expect(b.stepHit(0, MARCH.power)).toBe(0);
    expect(b.events.length).toBe(0);
  });
  it('천마군림보 발걸음 하나는 기본 공격 한 번보다 약하다', () => {
    const f = testFighter(12);
    f.arts.push({ artId: 'a203', mastery: 100 }); f.loadout.move = 'a203';
    let step = 0, basic = 0;
    for (let s = 0; s < 200; s++) {
      const b = new Battle(f, testFighter(12), new Rng(s));
      step += b.stepHit(0, MARCH.power);
      const b2 = new Battle(f, testFighter(12), new Rng(s));
      const o = b2.options(0)[0];
      const n0 = b2.events.length;
      b2.act(0, { type: 'attack', slot: 0, move: o.moves.find((m) => m.tier === 'move')! });
      basic += b2.events.slice(n0).reduce((t, e) => t + Math.max(0, e.dmg), 0);
    }
    console.log('군림보 발걸음 평균', step / 200, '기본 초식 평균', basic / 200);
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThan(basic);
  });
});

describe('적 AI 대시 → 경공 동작', () => {
  const ctl = (id: string | null) => new StepCtl(qinggongOf(id ? art(id) : null, 100));
  it('배후형: 피하거나 파고들 때 등 뒤로, 물러설 때는 대시', () => {
    expect(foeStepFor(ctl('a185'), 'dodge', 3)).toBe('blink');
    expect(foeStepFor(ctl('a185'), 'close', 8)).toBe('blink');
    expect(foeStepFor(ctl('a185'), 'back', 3)).toBe('dash');
    expect(foeStepFor(ctl('a185'), 'close', 20)).toBe('dash');
  });
  it('천마군림보: 붙으면 군림, 맞다가 빠져나올 때도 군림, 물러서지는 않는다', () => {
    expect(foeStepFor(ctl('a203'), 'close', 3)).toBe('march');
    expect(foeStepFor(ctl('a203'), 'breakout', 2)).toBe('march');
    expect(foeStepFor(ctl('a203'), 'back', 2)).toBe(null);
  });
  it('연속 대시형은 충전이 남아 있는 동안 계속 쓸 수 있다', () => {
    const c = ctl('a301');
    for (let k = 0; k < 3; k++) { expect(foeStepFor(c, 'side', 3)).toBe('dash'); c.press(3, 'dash'); c.tick(0.2, true); }
    expect(foeStepFor(c, 'side', 3)).toBe(null);
  });
  it('배후형도 want=dash면 그냥 대시한다', () => {
    expect(ctl('a185').press(3, 'dash')).toBe('dash');
  });
});

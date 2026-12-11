import { describe, expect, it } from 'vitest';
import { REALM_WALLS, RADAR_INNER, RADAR_MAX, markRealmSeen, pendingBreak, radarScale, realmWall } from './statWalls';
import { statCap } from './rules';

describe('경지 벽', () => {
  it('9겹, 안쪽에서 바깥으로 커지고 각 경지 극의 상한과 같다', () => {
    expect(REALM_WALLS).toHaveLength(9);
    for (let r = 1; r < 9; r++) expect(REALM_WALLS[r]).toBeGreaterThan(REALM_WALLS[r - 1]);
    expect(realmWall(0)).toBeCloseTo(statCap(3));
    expect(RADAR_MAX).toBeCloseTo(statCap(27));
  });
  it('어느 단계든 실제 상한은 자기 경지 벽 안에 있다', () => {
    for (let st = 1; st <= 27; st++) expect(statCap(st)).toBeLessThanOrEqual(realmWall(Math.floor((st - 1) / 3)) + 1e-9);
  });
});

describe('돌파 연출을 한 번만', () => {
  it('큰 경지를 넘으면 대기, 본 뒤엔 없음', () => {
    const p = { stage: 3, seenRealm: 0 };
    expect(pendingBreak(p)).toBeNull();
    p.stage = 4; // 이류 초입
    expect(pendingBreak(p)).toEqual({ from: 0, to: 1 });
    expect(markRealmSeen(p)).toBe(true);
    expect(pendingBreak(p)).toBeNull();
    expect(markRealmSeen(p)).toBe(false);
  });
  it('여러 경지를 한꺼번에 넘으면 한 번에 묶는다', () => {
    expect(pendingBreak({ stage: 13, seenRealm: 1 })).toEqual({ from: 1, to: 4 });
  });
  it('예전 저장(값 없음)·경지 하락은 연출 없이 맞춘다', () => {
    const old: { stage: number; seenRealm?: number } = { stage: 10 };
    expect(pendingBreak(old)).toBeNull();
    markRealmSeen(old);
    expect(old.seenRealm).toBe(3);
    const fell = { stage: 4, seenRealm: 3 };
    expect(pendingBreak(fell)).toBeNull();
    markRealmSeen(fell);
    expect(fell.seenRealm).toBe(1);
  });
});

describe('오각형 눈금', () => {
  it('0에서 1까지 늘 커지고, 벽은 같은 간격', () => {
    let prev = -1;
    for (let v = 0; v <= RADAR_MAX + 5; v += 0.5) { const f = radarScale(v); expect(f).toBeGreaterThanOrEqual(prev); prev = f; }
    expect(radarScale(0)).toBe(0);
    expect(radarScale(REALM_WALLS[0])).toBeCloseTo(RADAR_INNER);
    expect(radarScale(RADAR_MAX)).toBeCloseTo(1);
    const gaps = REALM_WALLS.slice(1).map((w, i) => radarScale(w) - radarScale(REALM_WALLS[i]));
    for (const g of gaps) expect(g).toBeCloseTo(gaps[0]);
  });
});

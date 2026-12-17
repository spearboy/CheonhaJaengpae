import { describe, expect, it } from 'vitest';
import { actOf, actView } from './act';
import { becomeLeader, joinSect } from './game';
import { newGame } from './meta';
import { REGION } from '../data/world';
import { SECTS } from './rules';

function fresh() {
  const s = newGame(0, { name: '시험', origin: 'commoner', seed: 5 });
  return s;
}

describe('한평생의 막', () => {
  it('무소속은 떠돌이, 입문하면 1막, 장로급이면 2막, 우두머리면 3막', () => {
    const s = fresh();
    expect(actOf(s)).toBe(0);
    expect(actView(s).tab).toBe('sect');
    const sect = SECTS.find((x) => REGION[s.player.regionId] && x.id)!;
    s.player.regionId = s.world.sects[sect.id].regionId ?? s.player.regionId;
    const r = joinSect(s, sect.id);
    if (typeof r === 'string' && !s.player.membership) {
      // 입문 조건이 안 맞으면 직접 소속을 만든다 (막 판정만 본다)
      s.player.membership = { sectId: sect.id, joinedMonth: 0, sectFame: 0, learnedCore: false, tags: {}, warnings: 0, missionMonth: 0, missionRefused: 0, rank: 0 };
    }
    expect(actOf(s)).toBe(1);
    const v1 = actView(s);
    expect(v1.progress).toMatchObject({ max: 200 });
    s.player.membership!.rank = 1; s.player.membership!.sectFame = 450;
    expect(actView(s).progress).toMatchObject({ cur: 450, max: 600 });
    s.player.membership!.rank = 2;
    expect(actOf(s)).toBe(2);
    expect(actView(s).goal).toContain('자리에 오른다');
    becomeLeader(s, null);
    expect(actOf(s)).toBe(3);
    const v3 = actView(s);
    expect(v3.progress!.cur).toBeGreaterThanOrEqual(1);
    expect(v3.progress!.max).toBeGreaterThan(10);
  });

  it('죽거나 은거하면 생의 끝', () => {
    const s = fresh();
    s.player.alive = false;
    expect(actOf(s)).toBe(4);
    expect(actView(s).tab).toBe('char');
  });
});

import { describe, expect, it } from 'vitest';
import { joinSect } from './game';
import { leisure, leisurePenalty } from './leisure';
import { newGame } from './meta';
import { SECTS } from './rules';
import { flavorOf } from '../ui/three/fx';

describe('놀기', () => {
  it('돈과 시간을 쓰고, 여러 번 가면 소문 사건이 의뢰판에 붙는다', () => {
    const s = newGame(0, { name: '시험', origin: 'merchant', seed: 7 });
    s.player.silver = 1000;
    let rumors = 0;
    for (let i = 0; i < 20; i++) {
      s.player.busyUntilDay = 0;
      const r = leisure(s, 'tavern');
      expect(typeof r).not.toBe('string');
      rumors = (s.world.boards[s.player.regionId]?.quests ?? []).filter((q) => q.title.startsWith('[소문]')).length;
    }
    expect(s.player.silver).toBe(900);
    expect(rumors).toBeGreaterThan(0);
    expect(rumors).toBeLessThan(20); // 안 붙을 때도 있다
  });
  it('소림 제자는 주루만 가도 문파 명성이 깎이고, 무소속은 깎이지 않는다', () => {
    const s = newGame(0, { name: '시험', origin: 'commoner', seed: 3 });
    expect(leisurePenalty(s, 'brothel')).toBeNull();
    expect(joinSect(s, SECTS.find((x) => x.name === '소림사')!.id)).toBeNull();
    s.player.silver = 100; s.player.membership!.sectFame = 50;
    expect(leisurePenalty(s, 'teahouse')).toBeNull();
    leisure(s, 'tavern');
    expect(s.player.membership!.sectFame).toBe(40);
  });
});

describe('무공 고유 이펙트', () => {
  it('매화검법은 꽃잎, 천마신공은 검붉은 마기', () => {
    expect(flavorOf('이십사수매화검법', [])).toBe('petal');
    expect(flavorOf('천마신공', [])).toBe('blood');
  });
});

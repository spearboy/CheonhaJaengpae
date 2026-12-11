import { describe, expect, it } from 'vitest';
import { newGame } from './meta';
import { SECTS, sectByName } from './rules';
import { blocShares, powerTable, regionTreatment, stanceOf } from './power';
import { makeBoard } from './quests';
import { Rng } from './rng';
import { buyItem, itemCost } from './game';
import type { GameState } from './types';

const join = (s: GameState, name: string, rank = 0) => {
  const id = sectByName(name)!.id;
  s.player.membership = { sectId: id, joinedMonth: 0, sectFame: 100, learnedCore: false, tags: {}, warnings: 0, missionMonth: 9999, missionRefused: 0, rank };
  return id;
};

describe('강호 세력 판도', () => {
  it('세력 순위: 숨은 세력은 빠지고, 몫의 합은 1, 큰 문파가 위에 선다', () => {
    const s = newGame(0, { name: '갑', origin: 'commoner', seed: 11 });
    const t = powerTable(s.world, s.player);
    expect(t.length).toBe(SECTS.length - 2);
    expect(t.reduce((a, x) => a + x.share, 0)).toBeCloseTo(1, 5);
    const rankOf = (n: string) => t.find((x) => x.sectId === sectByName(n)!.id)!.rank;
    // 소림·천마신교는 늘 상위권, 작은 지방 문파는 하위권
    expect(rankOf('소림사')).toBeLessThanOrEqual(10);
    expect(rankOf('천마신교')).toBeLessThanOrEqual(10);
    expect(rankOf('청운검관')).toBeGreaterThan(rankOf('소림사'));
    const blocs = blocShares(s.world, s.player);
    expect(blocs.find((b) => b.bloc === 'orthodox')!.share).toBeGreaterThan(0.4);
  });

  it('봉문한 문파는 세력이 0이 된다', () => {
    const s = newGame(0, { name: '갑', origin: 'commoner', seed: 12 });
    const id = sectByName('화산파')!.id;
    s.world.sects[id].destroyed = true;
    const row = powerTable(s.world, s.player).find((x) => x.sectId === id)!;
    expect(row.influence).toBe(0);
    expect(row.tier).toBe('fallen');
  });
});

describe('소속 문파에 따른 대우', () => {
  it('정파 문도는 정파 땅에서 환대, 마교 땅에서 적대받는다', () => {
    const s = newGame(0, { name: '갑', origin: 'commoner', seed: 13 });
    join(s, '화산파');
    expect(stanceOf(s.world, s.player, sectByName('소림사')!.id).value).toBeGreaterThan(15);
    expect(stanceOf(s.world, s.player, sectByName('천마신교')!.id).attitude).toBe('hostile');
    expect(stanceOf(s.world, s.player, sectByName('종남파')!.id).value).toBeLessThan(stanceOf(s.world, s.player, sectByName('무당파')!.id).value);
  });

  it('같은 지역에서도 소속에 따라 값이 달라진다', () => {
    const a = newGame(0, { name: '갑', origin: 'commoner', seed: 14 });
    const b = newGame(0, { name: '을', origin: 'commoner', seed: 14 });
    a.player.regionId = b.player.regionId = 'xinjiang'; // 천마신교의 땅
    join(a, '천마신교');
    join(b, '화산파');
    const ta = regionTreatment(a.world, a.player, 'xinjiang');
    const tb = regionTreatment(b.world, b.player, 'xinjiang');
    expect(ta.priceMult).toBeLessThan(1);
    expect(tb.priceMult).toBeGreaterThan(1);
    expect(itemCost(a, 'salve')).toBeLessThan(itemCost(b, 'salve'));
    // 실제로 치르는 값도 같다
    const before = b.player.silver = 1000;
    expect(buyItem(b, 'salve')).toBeNull();
    expect(before - b.player.silver).toBe(itemCost(b, 'salve'));
  });

  it('마교 문도가 소림 땅에 가면 의뢰판에 호위·정보·중재가 없고, 환대하는 땅에서는 패자 문파의 부탁이 붙는다', () => {
    const s = newGame(0, { name: '갑', origin: 'commoner', seed: 15 });
    join(s, '천마신교');
    expect(regionTreatment(s.world, s.player, 'henan').stance.attitude).toBe('hostile');
    for (let i = 0; i < 20; i++) {
      const board = makeBoard(s.world, new Rng(100 + i), s.player, 'henan');
      expect(board.some((q) => ['escort', 'intel', 'mediate'].includes(q.type))).toBe(false);
    }
    join(s, '무당파');
    // 하남(소림사의 땅)에서 무당파 문도는 환대
    const t = regionTreatment(s.world, s.player, 'henan');
    expect(t.stance.attitude).toBe('welcome');
    const boards = Array.from({ length: 10 }, (_, i) => makeBoard(s.world, new Rng(200 + i), s.player, 'henan'));
    expect(boards.every((b) => b.some((q) => q.patronId === t.leaderId))).toBe(true);
  });
});

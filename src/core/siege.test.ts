import { describe, expect, it } from 'vitest';
import type { BattleResult } from './combat';
import { resolveSiegeAftermath } from './conquest';
import { newGame, newSequel, snapshot } from './meta';
import { siegeLadder, siegeRun, withPreset } from './game';
import { lordSectOf, powerTable, regionLeader } from './power';
import { SECTS } from './rules';
import type { GameState } from './types';

const WIN: BattleResult = { winner: 0, events: [], maxHp: [100, 100], hpLeft: [50, 0], turns: 1, itemsUsed: {} };
const LOSE: BattleResult = { winner: 1, events: [], maxHp: [100, 100], hpLeft: [0, 50], turns: 1, itemsUsed: {} };
const sectId = (name: string) => SECTS.find((x) => x.name === name)!.id;

/** 화산파 장문인이 된 플레이어 */
function lord(seed = 5): GameState {
  const s = newGame(0, { name: 't', origin: 'commoner', seed });
  const my = sectId('화산파');
  s.player.membership = { sectId: my, joinedMonth: 0, sectFame: 800, learnedCore: true, tags: {}, warnings: 0, missionMonth: 9999, missionRefused: 0, rank: 3 };
  s.player.sectId = my;
  const old = s.world.sects[my].leaderId;
  if (old) s.world.people[old].role = 'elder';
  s.world.sects[my].leaderId = 'player';
  s.player.stage = 20;
  return s;
}
/** 화산파와 다른 지역의 패자 문파 하나 (세력도 시험용) */
function regionalHead(s: GameState) {
  const my = s.player.membership!.sectId;
  const t = powerTable(s.world, s.player);
  for (const x of SECTS) {
    const rg = s.world.sects[x.id].regionId;
    if (!rg || x.id === my || rg === s.world.sects[my].regionId) continue;
    if (regionLeader(s.world, s.player, rg, t) === x.id) return x.id;
  }
  throw new Error('패자 없음');
}
function winAll(s: GameState, target: string) {
  const ladder = siegeLadder(s, target);
  const out = withPreset(ladder.map(() => WIN), () => siegeRun(s, target, ladder));
  if (typeof out === 'string') throw new Error(out);
  return { ladder, out };
}

describe('공성전', () => {
  it('산문 문도 → 서열 3위 → 서열 2위 → 우두머리 순서로 세운다', () => {
    const s = lord();
    const t = sectId('무당파');
    const ladder = siegeLadder(s, t);
    expect(ladder.map((x) => x.label)).toEqual(['산문 돌파', '서열 3위', '서열 2위', '장문인']);
    expect(ladder[0].foes.length).toBe(3);
    expect(ladder[1].foes[0].stage).toBeLessThanOrEqual(ladder[2].foes[0].stage);
    expect(ladder[3].foes[0].id).toBe(s.world.sects[t].leaderId);
    // 상대 경지는 세상 인물 그대로 (플레이어에 맞춰 올리지 않는다)
    expect(ladder[3].foes[0]).toBe(s.world.people[s.world.sects[t].leaderId!]);
  });

  it('우두머리만 칠 수 있고, 지면 거기서 멈춘다', () => {
    const s = lord();
    const t = sectId('무당파');
    s.player.membership!.rank = 2;
    expect(typeof siegeRun(s, t)).toBe('string');
    s.player.membership!.rank = 3;
    const ladder = siegeLadder(s, t);
    const out = withPreset([WIN, LOSE], () => siegeRun(s, t, ladder));
    if (typeof out === 'string') throw new Error(out);
    expect(out.won).toBe(false);
    expect(out.cleared).toBe(1);
    expect(s.player.aftermath).toBeFalsy();
    expect(s.player.injuryUntil).toBeGreaterThan(0);
    expect(s.world.sects[t].conquest).toBeUndefined();
  });

  it('이긴 판 뒤 물러날 수 있다', () => {
    const s = lord();
    const t = sectId('무당파');
    const ladder = siegeLadder(s, t);
    const out = withPreset([WIN, WIN], () => siegeRun(s, t, ladder, { stopAfter: 2 }));
    if (typeof out === 'string') throw new Error(out);
    expect(out.retreated).toBe(true);
    expect(out.cleared).toBe(2);
    expect(s.player.aftermath).toBeFalsy();
  });

  it('우두머리를 살려 두면 복속: 세력도에는 내 문파의 땅·세력으로 잡힌다', () => {
    const s = lord();
    const my = s.player.membership!.sectId;
    const t = regionalHead(s);
    const rg = s.world.sects[t].regionId!;
    const before = powerTable(s.world, s.player).find((x) => x.sectId === my)!.influence;
    const { out } = winAll(s, t);
    expect(out.won).toBe(true);
    expect(s.player.aftermath?.siegeOf).toBe(t);
    expect(typeof resolveSiegeAftermath(s, 'kill', 'vassal')).toBe('string'); // 죽이면 복속 불가
    expect(s.player.aftermath).toBeTruthy();
    expect(typeof resolveSiegeAftermath(s, 'respect', 'vassal')).not.toBe('string');
    expect(s.world.sects[t].vassalOf).toBe('player');
    expect(s.world.sects[t].conquest).toMatchObject({ how: 'vassal', by: my });
    const table = powerTable(s.world, s.player);
    const v = table.find((x) => x.sectId === t)!, me = table.find((x) => x.sectId === my)!;
    expect(v.tier).toBe('vassal');
    expect(v.influence).toBe(0);
    expect(v.lordId).toBe(my);
    expect(me.influence).toBeGreaterThan(before);
    expect(me.vassals).toContain(t);
    expect(regionLeader(s.world, s.player, rg, table)).toBe(my);
  });

  it('흡수: 문도가 내 문파로 오고 그 땅이 내 문파 것이 된다', () => {
    const s = lord();
    const my = s.player.membership!.sectId;
    const t = regionalHead(s);
    const rg = s.world.sects[t].regionId!;
    const members = Object.values(s.world.people).filter((x) => x.alive && x.sectId === t).map((x) => x.id);
    winAll(s, t);
    expect(typeof resolveSiegeAftermath(s, 'kill', 'absorb')).not.toBe('string');
    expect(s.world.sects[t].destroyed).toBe(true);
    expect(s.world.sects[t].conquest?.how).toBe('absorb');
    for (const id of members) if (s.world.people[id].alive) expect(s.world.people[id].sectId).toBe(my);
    const table = powerTable(s.world, s.player);
    expect(table.find((x) => x.sectId === my)!.absorbed).toContain(t);
    expect(regionLeader(s.world, s.player, rg, table)).toBe(my);
  });

  it('봉문: 문을 닫고 세력이 사라진다', () => {
    const s = lord();
    const t = sectId('무당파');
    const tension = s.world.tension;
    winAll(s, t);
    expect(typeof resolveSiegeAftermath(s, 'humiliate', 'seal')).not.toBe('string');
    expect(s.world.sects[t].destroyed).toBe(true);
    expect(s.world.sects[t].conquest?.how).toBe('seal');
    expect(powerTable(s.world, s.player).find((x) => x.sectId === t)!.influence).toBe(0);
    expect(s.world.tension).toBeGreaterThan(tension);
  });

  it('정복 결과는 후속 세계로 이어진다: 복속은 휘하, 흡수는 흡수한 문파의 땅, 봉문은 닫힌 채', () => {
    const s = lord();
    const my = s.player.membership!.sectId;
    const a = sectId('무당파'), b = sectId('아미파'), c = sectId('공동파');
    winAll(s, a); resolveSiegeAftermath(s, 'respect', 'vassal');
    s.player.busyUntilDay = 0;
    winAll(s, b); resolveSiegeAftermath(s, 'kill', 'absorb');
    s.player.busyUntilDay = 0;
    winAll(s, c); resolveSiegeAftermath(s, 'respect', 'seal');
    const entry = { id: 'h', ...snapshot(s) };
    expect(entry.realm?.absorbed).toEqual({ [b]: my });
    const g = newSequel(JSON.parse(JSON.stringify(entry)), 1, { name: '후손', origin: 'commoner' });
    const w = g.world;
    expect(lordSectOf(w, a)).toBe(my);
    expect(w.sects[b].destroyed).toBe(true);
    expect(w.sects[b].conquest).toMatchObject({ how: 'absorb', by: my });
    expect(Object.values(w.people).some((x) => x.alive && x.sectId === b)).toBe(false);
    expect(w.sects[c].destroyed).toBe(true);
    const t = powerTable(w, g.player);
    expect(t.find((x) => x.sectId === my)!.absorbed).toContain(b);
    expect(t.find((x) => x.sectId === a)!.tier).toBe('vassal');
  });
});

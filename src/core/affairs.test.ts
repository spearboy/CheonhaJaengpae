import { describe, expect, it } from 'vitest';
import type { BattleResult } from './combat';
import { affairPool, makeAffair } from './actions/affairs';
import { PLAYER_ID, resolveQuest, withPreset } from './game';
import { becomeDisciple, newGame, newSequel, snapshot } from './meta';
import { SECTS } from './rules';
import { stepDay } from './sim';
import type { GameState } from './types';

const sectId = (name: string) => SECTS.find((x) => x.name === name)!.id;
const WIN: BattleResult = { winner: 0, events: [], maxHp: [100, 100], hpLeft: [50, 0], turns: 1, itemsUsed: {} };
const LOSE: BattleResult = { ...WIN, winner: 1 };

function leaderOfSect(name: string, seed = 3): GameState {
  const s = newGame(0, { name: 't', origin: 'commoner', seed });
  const id = sectId(name);
  s.player.sectId = id;
  s.player.membership = { sectId: id, joinedMonth: 0, sectFame: 800, learnedCore: true, tags: {}, warnings: 0, missionMonth: 9999, missionRefused: 0, rank: 3 };
  s.world.sects[id].leaderId = PLAYER_ID;
  s.player.stage = 20; s.player.silver = 1000;
  return s;
}
function run(s: GameState, q: NonNullable<ReturnType<typeof makeAffair>>, idx: number, preset?: BattleResult) {
  s.player.activeQuests.push(q);
  s.world.day = Math.max(s.world.day, s.player.busyUntilDay);
  const go = () => resolveQuest(s, q.id, idx);
  return preset ? withPreset(preset, go) : go();
}

describe('우두머리 전용 문파 대사', () => {
  it('우두머리가 아니면 대사가 없다', () => {
    const s = newGame(0, { name: 't', origin: 'commoner', seed: 1 });
    expect(affairPool(s)).toEqual([]);
    expect(makeAffair(s)).toBeNull();
  });

  it('우두머리는 석 달마다 문파 임무 대신 대사를 받는다', () => {
    const s = leaderOfSect('천마신교');
    s.player.membership!.missionMonth = 1;
    for (let d = 0; d < 40; d++) { s.settings.paused = false; s.notices.length = 0; stepDay(s); }
    expect(s.player.activeQuests.some((q) => q.type === 'affair')).toBe(true);
    expect(s.player.activeQuests.some((q) => q.type === 'mission')).toBe(false);
  });

  it('장로의 반발: 꺾으면 위상이 오르고, 마교에서 지면 자리를 빼앗긴다', () => {
    const s = leaderOfSect('천마신교');
    const fame0 = s.world.sects[sectId('천마신교')].fame;
    run(s, makeAffair(s, 'rebellion')!, 0, WIN);
    expect(s.world.sects[sectId('천마신교')].fame).toBeGreaterThan(fame0);
    expect(s.player.membership!.rank).toBe(3);
    const q = makeAffair(s, 'rebellion')!;
    run(s, q, 0, LOSE);
    expect(s.player.membership!.rank).toBe(2);
    expect(s.world.sects[sectId('천마신교')].leaderId).toBe(q.affairTarget);
  });

  it('정파에서 장로에게 지면 자리는 지키지만 위상이 깎인다', () => {
    const s = leaderOfSect('화산파');
    const fame0 = s.world.sects[sectId('화산파')].fame;
    run(s, makeAffair(s, 'rebellion')!, 0, LOSE);
    expect(s.player.membership!.rank).toBe(3);
    expect(s.world.sects[sectId('화산파')].fame).toBeLessThan(fame0);
  });

  it('제자 모집은 은자를 쓰고 새 제자를 들인다', () => {
    const s = leaderOfSect('화산파');
    const id = sectId('화산파');
    const n0 = Object.values(s.world.people).filter((x) => x.sectId === id).length;
    const silver0 = s.player.silver;
    run(s, makeAffair(s, 'recruit')!, 0);
    expect(Object.values(s.world.people).filter((x) => x.sectId === id).length).toBe(n0 + 3);
    expect(s.player.silver).toBeLessThan(silver0);
  });

  it('사절에게 복속을 요구해 이기면 그 문파가 휘하에 든다', () => {
    const s = leaderOfSect('천마신교');
    const q = makeAffair(s, 'alliance')!;
    run(s, q, 1, WIN);
    expect(s.world.sects[q.affairTarget!].vassalOf).toBe(PLAYER_ID);
  });

  it('모든 대사가 오류 없이 만들어지고 처리된다', () => {
    for (const name of ['천마신교', '화산파', '녹림', '남궁세가']) {
      const s = leaderOfSect(name);
      for (const id of ['rebellion', 'challenger', 'recruit', 'alliance', 'treasury', 'siege'] as const) {
        for (let idx = 0; idx < 3; idx++) {
          const q = makeAffair(s, id);
          if (!q || idx >= q.choices.length || s.player.membership?.rank !== 3) continue;
          const r = run(s, q, idx, q.choices[idx].fight ? WIN : undefined);
          expect(typeof r === 'string' ? r : 'ok').toBe('ok');
        }
      }
    }
  });
});

describe('후속 세계 사부', () => {
  function villainSequel() {
    const s = leaderOfSect('천마신교');
    s.player.alignment = -95;
    s.player.endings = ['villain'];
    const g = newSequel({ id: 'h', ...snapshot(s) }, 1, { name: '후손', origin: 'commoner' });
    g.player.fame = 200;
    return g;
  }
  it('마교 교주였던 원본은 같은 교에 든 후손을 제자로 받는다', () => {
    const g = villainSequel();
    const id = sectId('천마신교');
    g.player.sectId = id;
    g.player.membership = { sectId: id, joinedMonth: 0, sectFame: 0, learnedCore: false, tags: {}, warnings: 0, missionMonth: 99, missionRefused: 0, rank: 0 };
    expect(becomeDisciple(g)).toBeNull();
  });
  it('갓 시작한 무소속 후손도 받는다', () => {
    expect(becomeDisciple(villainSequel())).toBeNull();
  });
  it('정파 문하는 받지 않는다', () => {
    const g = villainSequel();
    const id = sectId('화산파');
    g.player.sectId = id;
    g.player.membership = { sectId: id, joinedMonth: 0, sectFame: 0, learnedCore: false, tags: {}, warnings: 0, missionMonth: 99, missionRefused: 0, rank: 0 };
    expect(becomeDisciple(g)).toContain('정파');
  });
});

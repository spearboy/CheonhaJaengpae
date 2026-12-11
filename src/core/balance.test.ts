// 난이도·전술 회귀 테스트: 적 수련도 맞춤, 다음 수 예고에 대한 회피·방어
import { describe, expect, it } from 'vitest';
import { Battle, winRate } from './combat';
import { joinSect, makeEnemy } from './game';
import { newGame } from './meta';
import { ARTS, SECTS, statCap } from './rules';
import { Rng } from './rng';
import { testFighter } from './testkit';

type Policy = 'attack' | 'read' | 'blindDefend';
/** 0번이 정책대로 싸운 승률. read: 상대가 절초면 방어, 비기면 회피 */
function policyWin(policy: Policy, n = 1500) {
  const rng = new Rng(5);
  let w = 0;
  for (let k = 0; k < n; k++) {
    const b = new Battle(testFighter(12), testFighter(12), rng, { log: false });
    while (!b.done) {
      const j = b.next();
      if (j === null) break;
      const next = b.intent[1]?.move;
      if (j === 0 && policy === 'read' && next && next.tier !== 'move') b.act(0, { type: next.tier === 'ultimate' ? 'evade' : 'defend' });
      else if (j === 0 && policy === 'blindDefend' && b.actions % 3 === 0) b.act(0, { type: 'defend' });
      else { const a = b.auto(j); b.act(j, a.action, a.allout); }
    }
    if (b.winner === 0) w++;
  }
  return w / n;
}

describe('회피·방어 자세', () => {
  it('예고된 절초·비기를 읽고 받으면 이득, 아무 때나 막으면 손해', () => {
    const base = policyWin('attack'), read = policyWin('read'), blind = policyWin('blindDefend');
    console.log('그냥 공격', base, '읽고 대응', read, '무작정 방어', blind);
    expect(read).toBeGreaterThan(base + 0.06);
    expect(blind).toBeLessThan(base - 0.1);
  });
});

describe('의뢰 상대 난이도 (플레이어 수련도에 맞춤)', () => {
  it('잘 키운 플레이어도 같은 경지는 장담 못 하고, 한 경지 위는 대체로 진다', () => {
    const st = 15;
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
    const avg = (off: number) => { let w = 0; for (let k = 0; k < 10; k++) w += winRate(p, makeEnemy(s, st + off, SECTS[(k * 7) % SECTS.length].id), 100, k); return w / 10; };
    const same = avg(0), realm = avg(3);
    console.log('같은 경지', same, '한 경지 위', realm);
    expect(same).toBeLessThan(0.9); // 예전에는 ~1.0
    expect(same).toBeGreaterThan(0.4);
    expect(realm).toBeLessThan(0.5); // 예전에는 ~0.94
  });
});

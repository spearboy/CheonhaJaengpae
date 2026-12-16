import { describe, expect, it } from 'vitest';
import type { BattleResult } from './combat';
import { aftermathOptions, autoResolveAftermath, dueMarks, MARK_DELAY, resolveAftermath } from './aftermath';
import { encounterView, resolveEncounter, rollEncounter } from './encounters';
import { acceptQuest, challenge, challengeLeader, fight, groupFight, makeEnemy, makeHorde, resolveQuest, siegeLadder, siegeRun, withPreset } from './game';
import { newGame } from './meta';
import { makeQuest } from './quests';
import { Rng } from './rng';
import { SECTS } from './rules';
import type { GameState, Person } from './types';

const WIN: BattleResult = { winner: 0, events: [], maxHp: [100, 100], hpLeft: [50, 0], turns: 1, itemsUsed: {} };
const LOSE: BattleResult = { winner: 1, events: [], maxHp: [100, 100], hpLeft: [0, 50], turns: 1, itemsUsed: {} };
const sectId = (name: string) => SECTS.find((x) => x.name === name)!.id;

function game(seed = 11): GameState {
  const s = newGame(0, { name: 't', origin: 'commoner', seed });
  s.player.stage = 15;
  s.player.fame = 3000;
  return s;
}
const ids = (s: GameState) => aftermathOptions(s).map((o) => o.id);

describe('승리 뒤 처분', () => {
  it('지면 처분 창이 뜨지 않는다', () => {
    const s = game();
    const foe = makeEnemy(s, 10, null);
    withPreset(LOSE, () => fight(s, foe, { after: { kind: 'fight' } }));
    expect(s.player.aftermath).toBeFalsy();
  });

  it('맹수에게는 처분이 없다', () => {
    const s = game();
    const beast = makeEnemy(s, 10, null, 'fist', 'beast');
    withPreset(WIN, () => fight(s, beast, { after: { kind: 'fight' } }));
    expect(s.player.aftermath).toBeFalsy();
  });

  it('비무에서는 숨통을 끊거나 볼모를 잡을 수 없고, 예를 갖추면 그 문파와 가까워진다', () => {
    const s = game();
    const hs = sectId('화산파');
    const target = Object.values(s.world.people).find((x) => x.alive && x.sectId === hs && x.role === 'elder')!;
    const out = withPreset(WIN, () => challenge(s, target.id));
    expect(typeof out).not.toBe('string');
    expect(s.player.aftermath?.kind).toBe('duel');
    expect(s.settings.paused).toBe(true);
    expect(ids(s)).not.toContain('kill');
    expect(ids(s)).not.toContain('capture');
    const rel = s.world.sects[hs].relation, al = s.player.alignment;
    const res = resolveAftermath(s, 'respect');
    expect(typeof res).not.toBe('string');
    expect(s.player.aftermath).toBeNull();
    expect(s.world.sects[hs].relation).toBeGreaterThan(rel);
    expect(s.player.alignment).toBeGreaterThan(al);
  });

  it('고를 수 없는 처분은 거절하고 창을 그대로 둔다', () => {
    const s = game();
    const target = Object.values(s.world.people).find((x) => x.alive && x.role === 'elder')!;
    withPreset(WIN, () => challenge(s, target.id));
    expect(resolveAftermath(s, 'kill')).toBeTypeOf('string');
    expect(s.player.aftermath).toBeTruthy();
  });

  it('의뢰의 살생 태그는 숨통을 끊을 때만 붙는다', () => {
    const run = (fate: 'spare' | 'kill') => {
      const s = game(5);
      const r = new Rng(3);
      let q = makeQuest(s.world, r, s.player, s.player.regionId, 'mediate');
      for (let k = 0; k < 200 && q.hordeSize; k++) q = makeQuest(s.world, r, s.player, s.player.regionId, 'mediate');
      acceptQuest(s, q);
      const idx = q.choices.findIndex((c) => c.fight);
      const res = withPreset(WIN, () => resolveQuest(s, q.id, idx));
      expect(typeof res).not.toBe('string');
      expect(s.player.aftermath).toBeTruthy();
      const before = Object.entries(s.player.tagTotals).filter(([k]) => k.startsWith('kill_')).reduce((a, [, v]) => a + (v ?? 0), 0);
      resolveAftermath(s, fate);
      const after = Object.entries(s.player.tagTotals).filter(([k]) => k.startsWith('kill_')).reduce((a, [, v]) => a + (v ?? 0), 0);
      return { before, after };
    };
    const spare = run('spare');
    expect(spare.before).toBe(0);
    expect(spare.after).toBe(0);
    const kill = run('kill');
    expect(kill.after).toBeGreaterThan(0);
  });

  it('미리 정한 처분(모두 처단한다)은 창 없이 바로 적용된다', () => {
    const s = game(9);
    const r = new Rng(4);
    let q = makeQuest(s.world, r, s.player, s.player.regionId, 'subdue');
    for (let k = 0; k < 300 && (q.enemyKind === 'beast'); k++) q = makeQuest(s.world, r, s.player, s.player.regionId, 'subdue');
    acceptQuest(s, q);
    const idx = q.choices.findIndex((c) => c.fate === 'kill');
    const res = withPreset(q.hordeSize ? WIN : WIN, () => resolveQuest(s, q.id, idx));
    expect(typeof res).not.toBe('string');
    expect(s.player.aftermath).toBeFalsy();
  });

  it('공성전에서 우두머리를 베면 그 문파에 새 우두머리가 선다', () => {
    const s = game();
    const ds = sectId('천마신교');
    s.player.membership = { sectId: sectId('화산파'), joinedMonth: 0, sectFame: 900, learnedCore: true, tags: {}, warnings: 0, missionMonth: 9999, missionRefused: 0, rank: 3 };
    const old = s.world.people[s.world.sects[ds].leaderId!];
    const ladder = siegeLadder(s, ds);
    withPreset(ladder.map(() => WIN), () => siegeRun(s, ds, ladder));
    expect(s.player.aftermath?.kind).toBe('conquer');
    expect(ids(s)).toContain('kill');
    resolveAftermath(s, 'kill');
    expect(old.alive).toBe(false);
    const now = s.world.sects[ds].leaderId;
    expect(now).not.toBe(old.id);
    if (now) expect(s.world.people[now].alive).toBe(true);
  });

  it('단전을 파하면 세상 인물은 경지를 잃고 천하십대고수에서 빠진다', () => {
    const s = game();
    const id = s.world.top10.find((x) => s.world.people[x])!;
    const t = s.world.people[id];
    s.player.fame = 10000;
    withPreset(WIN, () => challenge(s, id));
    resolveAftermath(s, 'cripple');
    expect(t.stage).toBe(1);
    expect(s.world.top10).not.toContain(id);
  });

  it('정파 문파의 자리 다툼에서는 숨통을 끊을 수 없다', () => {
    const s = game();
    const hs = sectId('화산파');
    const elder = Object.values(s.world.people).find((x) => x.alive && x.sectId === hs && x.role === 'elder')!;
    s.player.membership = { sectId: hs, joinedMonth: 0, sectFame: 900, learnedCore: true, tags: {}, warnings: 0, missionMonth: 9999, missionRefused: 0, rank: 3 };
    withPreset(WIN, () => fight(s, elder, { after: { kind: 'usurp' } }));
    expect(ids(s)).toContain('exile');
    expect(ids(s)).not.toContain('kill');
  });

  it('마교의 교주 도전에서는 숨통을 끊을 수 있다', () => {
    const s = game();
    const ds = sectId('천마신교');
    s.player.membership = { sectId: ds, joinedMonth: 0, sectFame: 700, learnedCore: true, tags: {}, warnings: 0, missionMonth: 9999, missionRefused: 0, rank: 2 };
    s.player.sectId = ds;
    withPreset(WIN, () => challengeLeader(s));
    expect(s.player.aftermath?.kind).toBe('usurp');
    expect(ids(s)).toContain('kill');
  });

  it('다대일에서도 우두머리에 대해 처분을 고른다', () => {
    const s = game();
    const foes = makeHorde(s, 12, 3, 'bandits');
    withPreset(WIN, () => groupFight(s, foes, { after: { kind: 'fight', foeKind: 'evil' } }));
    expect(s.player.aftermath?.group).toBe(3);
    const res = resolveAftermath(s, 'humiliate');
    expect(typeof res === 'string' ? res : res.text).toContain('2명');
  });

  it('화면 없이 넘기면 무난한 처분으로 닫힌다', () => {
    const s = game();
    withPreset(WIN, () => fight(s, makeEnemy(s, 10, null), { after: { kind: 'fight' } }));
    autoResolveAftermath(s);
    expect(s.player.aftermath).toBeNull();
  });

  it('포박해 관부에 넘기면 현상금을 받는다', () => {
    const s = game();
    const silver = s.player.silver;
    withPreset(WIN, () => fight(s, makeEnemy(s, 10, null), { after: { kind: 'fight', foeKind: 'evil' } }));
    resolveAftermath(s, 'capture');
    expect(s.player.silver).toBeGreaterThan(silver);
    expect(s.player.tagTotals.gov_help).toBe(1);
  });
});

describe('원한과 은혜', () => {
  /** 굴욕을 주면 대부분 원한이 남는다 (90%, 추정치) */
  it('굴욕은 원한을, 예우는 은혜를 자주 남긴다', () => {
    let grudge = 0, debt = 0;
    for (let k = 0; k < 30; k++) {
      const s = game(100 + k);
      const mk = (fate: 'humiliate' | 'respect', foe: Person) => { withPreset(WIN, () => fight(s, foe, { after: { kind: 'fight', foeKind: 'neutral' } })); resolveAftermath(s, fate); };
      mk('humiliate', makeEnemy(s, 10, null));
      mk('respect', makeEnemy(s, 10, null));
      grudge += (s.player.marks ?? []).filter((m) => m.kind === 'grudge').length;
      debt += (s.player.marks ?? []).filter((m) => m.kind === 'debt').length;
    }
    expect(grudge).toBeGreaterThan(20);
    expect(debt).toBeGreaterThan(10);
  });

  it('원한은 몇 달 뒤 길에서 찾아오고, 맞서 싸우면 기록이 지워진다', () => {
    const s = game(3);
    const foe = makeEnemy(s, 10, null);
    foe.name = '굴욕당한자';
    s.player.marks = [{ kind: 'grudge', fate: 'humiliate', who: 'self', foe, month: 0 }];
    expect(dueMarks(s, 'grudge')).toHaveLength(0);
    s.world.day += (MARK_DELAY + 1) * 30;
    expect(dueMarks(s, 'grudge')).toHaveLength(1);
    rollEncounter(s, s.player.regionId, 'vendetta');
    const v = encounterView(s)!;
    expect(v.text).toContain('굴욕당한자');
    expect(v.foe!.stage).toBeGreaterThanOrEqual(foe.stage + 2);
    withPreset(WIN, () => resolveEncounter(s, 'fight'));
    expect(s.player.marks).toHaveLength(0);
    expect(s.player.aftermath).toBeTruthy(); // 다시 처분을 고른다
  });

  it('은혜는 선물로 돌아온다', () => {
    const s = game(4);
    const foe = makeEnemy(s, 10, null);
    s.player.marks = [{ kind: 'debt', fate: 'respect', who: 'self', foe, month: 0 }];
    s.world.day += (MARK_DELAY + 1) * 30;
    rollEncounter(s, s.player.regionId, 'reunion');
    const res = resolveEncounter(s, 'decline');
    expect(typeof res).not.toBe('string');
    expect(s.player.marks).toHaveLength(0);
  });
});

import { describe, expect, it } from 'vitest';
import { REGIONS } from '../data/world';
import { FOE_BAND, GENERATED_MAX } from './foeRealm';
import { questEnemy } from './game';
import { newGame } from './meta';
import { makeBoard, makeQuest } from './quests';
import { Rng } from './rng';
import { realmIndex } from './rules';
import { stepDay } from './sim';
import type { GameState, QuestType } from './types';

const SAENGSA = 22; // 생사경 초입

function boards(s: GameState, rounds: number) {
  const r = new Rng(11);
  const out = [];
  for (let k = 0; k < rounds; k++) for (const rg of REGIONS) out.push(...makeBoard(s.world, r, s.player, rg.id));
  return out;
}

describe('상대 경지는 의뢰에 맞춘다 (플레이어 경지를 따라 오르지 않는다)', () => {
  for (const stage of [22, 25]) {
    it(`플레이어가 ${stage}단계여도 지어낸 상대는 현경 극을 넘지 않고, 산적·맹수·호위는 낮은 경지다`, () => {
      const s = newGame(0, { name: 't', origin: 'commoner', seed: 5 });
      s.player.stage = stage;
      const qs = boards(s, 3);
      for (const q of qs) if (!q.enemyId) expect(q.enemyStage).toBeLessThanOrEqual(GENERATED_MAX);
      const r = new Rng(3);
      const max = (t: QuestType, pred: (q: ReturnType<typeof makeQuest>) => boolean = () => true) => {
        let m = 0;
        for (let i = 0; i < 300; i++) { const q = makeQuest(s.world, r, s.player, s.player.regionId, t); if (pred(q)) m = Math.max(m, q.enemyStage); }
        return m;
      };
      expect(max('subdue', (q) => q.enemyKind === 'beast')).toBeLessThanOrEqual(FOE_BAND.beast[1]);
      expect(max('subdue', (q) => q.enemyKind !== 'beast')).toBeLessThanOrEqual(FOE_BAND.bandits[1]);
      expect(max('escort')).toBeLessThanOrEqual(FOE_BAND.ambush[1]);
      expect(max('bounty')).toBeLessThanOrEqual(FOE_BAND.bounty[1]);
    });
  }

  it('낮은 경지 플레이어에게는 예전처럼 비슷한 경지 상대가 나온다', () => {
    const s = newGame(0, { name: 't', origin: 'commoner', seed: 5 });
    s.player.stage = 8;
    const r = new Rng(4);
    for (let i = 0; i < 200; i++) {
      const q = makeQuest(s.world, r, s.player, s.player.regionId, 'subdue');
      expect(Math.abs(q.enemyStage - 8)).toBeLessThanOrEqual(1);
    }
  });

  it('생사경 이상 상대는 세상에 실제로 있는 인물뿐이고, 싸우면 그 사람 그대로가 나온다', () => {
    const s = newGame(0, { name: 't', origin: 'commoner', seed: 5 });
    s.player.stage = SAENGSA;
    const qs = boards(s, 4);
    const high = qs.filter((q) => q.enemyStage >= SAENGSA);
    for (const q of high) expect(q.enemyId).toBeTruthy();
    const worldDuels = qs.filter((q) => q.enemyId);
    expect(worldDuels.length).toBeGreaterThan(0);
    const q = worldDuels[0];
    expect(questEnemy(s, q)).toBe(s.world.people[q.enemyId!]);
    // 그 사람이 죽으면 같은 경지의 지어낸 상대로 바뀌되 현경 극을 넘지 않는다
    s.world.people[q.enemyId!].alive = false;
    const q2 = { ...q };
    expect(questEnemy(s, q2).stage).toBeLessThanOrEqual(GENERATED_MAX);
  });

  it('세상 인구: 40년이 흘러도 생사경은 손꼽을 만큼, 등선은 없다 (플레이어가 생사경에 오르기 전)', () => {
    const s = newGame(0, { name: 't', origin: 'commoner', seed: 2 });
    for (let d = 0; d < 40 * 360; d++) { s.settings.paused = false; s.notices.length = 0; stepDay(s); }
    const alive = Object.values(s.world.people).filter((p) => p.alive);
    const n7 = alive.filter((p) => realmIndex(p.stage) === 7).length;
    const n8 = alive.filter((p) => realmIndex(p.stage) === 8).length;
    expect(n7).toBeLessThanOrEqual(6); // 측정: 배율 전 10~14명, 뒤 1~4명 (인물 약 400명 중)
    expect(n8).toBe(0);
  });
});

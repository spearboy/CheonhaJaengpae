import { describe, expect, it } from 'vitest';
import type { BattleResult } from './combat';
import { ENCOUNTERS, checkChance, encounterView, encounterWeights, resolveEncounter, rollEncounter } from './encounters';
import { withPreset } from './game';
import { newGame } from './meta';
import { REGIONS } from '../data/world';
import { stepDay } from './sim';
import type { GameState } from './types';

const WIN: BattleResult = { winner: 0, events: [], maxHp: [100, 100], hpLeft: [50, 0], turns: 1, itemsUsed: {} };
const LOSE: BattleResult = { winner: 1, events: [], maxHp: [100, 100], hpLeft: [0, 50], turns: 1, itemsUsed: {} };

function game(seed = 3): GameState {
  const s = newGame(0, { name: '장무기', origin: 'commoner', seed });
  s.player.stage = 8;
  s.player.silver = 5000;
  s.player.items.push({ id: 'salve', count: 3 });
  s.player.fame = 800;
  s.player.alignment = -40;
  s.player.tagTotals.kill_orthodox = 20;
  s.player.membership = { sectId: s.world.sects ? Object.keys(s.world.sects)[0] : 's0', joinedMonth: 0, sectFame: 100, learnedCore: true, tags: {}, warnings: 0, missionMonth: 9999, missionRefused: 0, rank: 0 };
  return s;
}

describe('이동 중 조우', () => {
  it('조우가 열 가지가 넘는다', () => {
    expect(ENCOUNTERS.length).toBeGreaterThanOrEqual(15);
  });

  it('모든 조우의 모든 선택지가 이기든 지든 결과를 남기고 조우를 닫는다', () => {
    for (const def of ENCOUNTERS) {
      const probe = game();
      rollEncounter(probe, 'sichuan', def.id);
      const choices = encounterView(probe)!.choices;
      expect(choices.length, def.id).toBeGreaterThanOrEqual(2);
      for (const c of choices) {
        for (const preset of c.fight ? [WIN, LOSE] : [WIN]) {
          const s = game();
          rollEncounter(s, 'sichuan', def.id);
          expect(s.settings.paused).toBe(true);
          const v = encounterView(s)!;
          expect(v.text.length, def.id).toBeGreaterThan(10);
          const out = withPreset(preset, () => resolveEncounter(s, c.id));
          expect(typeof out, `${def.id}/${c.id}`).toBe('object');
          if (typeof out === 'object') expect(out.text.length).toBeGreaterThan(5);
          expect(s.player.encounter).toBeNull();
          expect(s.player.silver).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('지역에 따라 나오는 조우가 다르다', () => {
    const s = game();
    const ids = (rg: string) => encounterWeights(s, rg).map(([id]) => id);
    expect(ids('jiangnan')).toContain('poet');
    expect(ids('mongol')).not.toContain('poet');
    expect(ids('hebei')).toContain('checkpoint');
    for (const r of REGIONS) expect(ids(r.id).length).toBeGreaterThanOrEqual(8);
  });

  it('부상 중에는 싸움이 붙는 조우가 나오지 않는다', () => {
    const s = game();
    s.player.injuryUntil = 999;
    const ids = encounterWeights(s, 'henan').map(([id]) => id);
    expect(ids).not.toContain('bandits');
    expect(ids).toContain('peddler');
  });

  it('조건이 안 맞으면 막힌다: 금창약 없이 치료할 수 없다', () => {
    const s = game();
    s.player.items = [];
    rollEncounter(s, 'henan', 'wounded');
    expect(encounterView(s)!.choices.find((c) => c.id === 'heal')!.blocked).toBeTruthy();
    expect(typeof resolveEncounter(s, 'heal')).toBe('string');
    expect(s.player.encounter).toBeTruthy();
  });

  it('판정 확률은 15~92% 사이다', () => {
    const s = game();
    for (const k of ['agi', 'int', 'con', 'qi'] as const) { const c = checkChance(s, { stat: k }); expect(c).toBeGreaterThanOrEqual(0.15); expect(c).toBeLessThanOrEqual(0.92); }
  });

  it('여행 중 조우가 뜨면 시간이 멈추고, 그동안 다른 조우가 겹치지 않는다', () => {
    const s = game(11);
    s.player.travel = { to: 'xinjiang', arriveDay: 400, path: ['henan', 'shaanxi', 'gansu', 'xinjiang'], fromDay: 0 };
    let seen = 0;
    for (let d = 0; d < 300 && !s.player.encounter; d++) { s.settings.paused = false; s.notices.length = 0; stepDay(s); }
    expect(s.player.encounter).toBeTruthy();
    const first = s.player.encounter!.id;
    for (let d = 0; d < 30; d++) { s.notices.length = 0; stepDay(s); if (s.player.encounter?.id !== first) seen++; }
    expect(seen).toBe(0);
  });
});

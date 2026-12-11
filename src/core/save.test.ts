import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, exportSaveText, fromSaveData, importSaveText, newGame, toSaveData } from './meta';
import { stepDay } from './sim';
import type { GameState } from './types';

/** 브라우저 저장소(IndexedDB)는 toSaveData 결과를 구조적 복제로 담는다. 여기서는 같은 일을 structuredClone으로 흉내 낸다 */
const viaStore = (s: GameState) => fromSaveData(structuredClone(toSaveData(s)));

/** 사건으로 멈춰도 계속 흘린다 */
function run(s: GameState, days: number) {
  for (let d = 0; d < days; d++) { s.settings.paused = false; stepDay(s); }
}

function played(): GameState {
  const s = newGame(0, { name: '시험', origin: 'commoner', seed: 12345 });
  run(s, 360 * 2); // 2년 흘려 세계가 꽤 바뀐 상태
  expect(s.world.day).toBeGreaterThanOrEqual(720);
  return s;
}

describe('저장 왕복', () => {
  it('저장했다 불러온 상태는 알림·직전 전투 말고는 원본과 같다', () => {
    const s = played();
    const expected = { ...s, notices: [], lastBattle: null };
    expect(viaStore(s)).toEqual(expected);
    expect(importSaveText(exportSaveText(s), s.slot)).toEqual(expected);
  });

  it('JSON으로 바꿔도 값이 바뀌지 않는다 (undefined 필드는 빠지는 것만 허용)', () => {
    const s = played();
    // toEqual은 undefined 필드를 무시하므로, 여기서는 Infinity·NaN·Map·Set처럼 JSON에서 망가지는 값을 잡는다
    const bad: string[] = [];
    const walk = (v: unknown, path: string) => {
      if (typeof v === 'number' && !Number.isFinite(v)) bad.push(`${path}=${v}`);
      else if (v instanceof Map || v instanceof Set || v instanceof Date) bad.push(`${path}: ${v.constructor.name}`);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
    };
    walk({ ...s, notices: [], lastBattle: null }, 's');
    expect(bad).toEqual([]);
  });

  it('불러온 게임은 그대로 이어서 돌아가고, 같은 시드면 원본과 똑같이 흘러간다', () => {
    const a = played();
    const b = viaStore(a);
    a.notices = []; a.lastBattle = null;
    run(a, 180);
    run(b, 180);
    expect({ ...b, notices: [] }).toEqual({ ...a, notices: [] });
  });

  it('슬롯 번호는 불러오는 자리로 바뀐다', () => {
    expect(importSaveText(exportSaveText(played()), 2).slot).toBe(2);
  });
});

describe('판 올리기', () => {
  it('version이 없는 옛 세이브(0판)는 지금 판으로 올라가고 빠진 필드가 채워진다', () => {
    const raw = toSaveData(played()) as unknown as Record<string, unknown> & { player: Record<string, unknown> };
    delete raw.version;
    delete raw.log;
    delete raw.player.beatStrongest;
    delete raw.player.gender;
    const g = fromSaveData(raw);
    expect(g.version).toBe(SAVE_VERSION);
    expect(g.log).toEqual([]);
    expect(g.player.beatStrongest).toEqual([]);
    expect(g.player.gender).toBe('m');
  });

  it('더 새 판의 세이브는 거절한다', () => {
    const raw = { ...toSaveData(played()), version: SAVE_VERSION + 1 };
    expect(() => fromSaveData(raw)).toThrow(/더 새 버전/);
  });

  it('형식이 다른 파일은 이유와 함께 거절한다', () => {
    expect(() => importSaveText('not json', 0)).toThrow(/JSON/);
    expect(() => importSaveText('{"a":1}', 0)).toThrow(/형식/);
    expect(() => fromSaveData(null)).toThrow(/형식/);
  });
});

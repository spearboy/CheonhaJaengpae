import { beforeEach, describe, expect, it } from 'vitest';
import { autoResolveAftermath } from '../core/aftermath';
import { autoResolveEncounter, rollEncounter } from '../core/encounters';
import { newGame } from '../core/meta';
import type { GameState } from '../core/types';
import { awaitingChoice, cancelPendingSkip, fastForward, hasPendingSkip, resumePendingSkip, setGame, ui } from './store';

function fresh(seed = 7): GameState {
  const s = newGame(0, { name: '장무기', origin: 'commoner', seed });
  s.settings.autosave = false;
  setGame(s);
  return s;
}

/** 화면에서 플레이어가 하는 일을 대신한다: 알림 확인·조우 선택·처분·계승 거절, 그리고 시간 재개 */
function answerAll(s: GameState) {
  for (let i = 0; i < 20 && awaitingChoice(s); i++) {
    if (s.player.encounter) autoResolveEncounter(s);
    if (s.player.aftermath) autoResolveAftermath(s);
    if (s.player.succession) s.player.succession = null;
    s.notices = s.notices.filter((n) => !n.pause);
  }
  s.settings.paused = false;
}

/** 시간 넘기기 도중 정해진 날에 조우를 일으킨다 */
const untilWithEncounter = (end: number, at: number) => {
  let fired = false;
  return (g: GameState) => {
    if (!fired && g.world.day >= at) { fired = true; rollEncounter(g, g.player.regionId); }
    return g.world.day >= end;
  };
};

describe('사건으로 끊긴 시간 넘기기 이어 가기', () => {
  beforeEach(() => { ui.userPaused = false; ui.modal = null; ui.battle = null; cancelPendingSkip(); });

  it('조우를 처리하면 남은 날을 끝까지 넘긴다', () => {
    const s = fresh();
    const start = s.world.day, end = start + 60;
    fastForward(untilWithEncounter(end, start + 5), 60);
    expect(s.world.day).toBeLessThan(end);
    expect(s.player.encounter).toBeTruthy();
    expect(hasPendingSkip()).toBe(true);
    // 아직 답하지 않았으면 기다린다
    expect(resumePendingSkip()).toBe(false);
    for (let i = 0; i < 30 && s.world.day < end; i++) {
      answerAll(s);
      if (!resumePendingSkip()) break;
    }
    expect(s.world.day).toBe(end);
    expect(hasPendingSkip()).toBe(false);
  });

  it('결과 창·전투가 떠 있는 동안이나 플레이어가 일시정지했으면 잇지 않는다', () => {
    const s = fresh();
    const start = s.world.day;
    fastForward(untilWithEncounter(start + 60, start + 3), 60);
    answerAll(s);
    const day = s.world.day;
    ui.modal = { title: '결과', body: [] };
    expect(resumePendingSkip()).toBe(false);
    ui.modal = null;
    ui.userPaused = true;
    expect(resumePendingSkip()).toBe(false);
    expect(s.world.day).toBe(day);
    ui.userPaused = false;
    expect(resumePendingSkip()).toBe(true);
    expect(s.world.day).toBeGreaterThan(day);
  });

  it("'다음 일이 생길 때까지'는 사건에서 멈추는 게 목적이라 잇지 않는다", () => {
    const s = fresh();
    const start = s.world.day;
    fastForward(untilWithEncounter(start + 60, start + 3), 60, { resume: false });
    expect(s.player.encounter).toBeTruthy();
    expect(hasPendingSkip()).toBe(false);
  });

  it('새 게임을 불러오면 끊긴 넘기기는 버린다', () => {
    const s = fresh();
    fastForward(untilWithEncounter(s.world.day + 60, s.world.day + 3), 60);
    expect(hasPendingSkip()).toBe(true);
    fresh(8);
    expect(hasPendingSkip()).toBe(false);
  });
});

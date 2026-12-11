// 첫 플레이 가이드: 새 게임에서 의뢰·수련·시간 흐름을 차례로 익히게 하는 체크리스트
import { DAYS_PER_MONTH } from './rules';
import type { GameState } from './types';

export type GuideStepId = 'accept' | 'resolve' | 'focus' | 'month';
export type GuideTab = 'quest' | 'train' | 'skip';

export interface GuideStep {
  id: GuideStepId;
  title: string;
  how: string;
  tab: GuideTab;
}

export const GUIDE_STEPS: GuideStep[] = [
  { id: 'accept', title: '첫 의뢰 맡기', how: '의뢰 탭의 의뢰판에서 칼 표시가 적은(쉬운) 의뢰를 골라 "의뢰를 맡는다"를 누른다.', tab: 'quest' },
  { id: 'resolve', title: '의뢰 해결하기', how: '맡은 의뢰 창에서 선택지 하나를 고른다. 창을 닫았다면 "맡은 의뢰" 목록에서 다시 연다. 칼 표시가 붙은 선택지는 싸움이 된다.', tab: 'quest' },
  { id: 'focus', title: '수련 방향 정하기', how: '수련 탭에서 수련 방향을 고른다. 일이 없을 때 매달 그 방향으로 능력치가 오른다.', tab: 'train' },
  { id: 'month', title: '한 달 보내기', how: '시간은 저절로 흐른다(1배에서 하루 약 20초). 위쪽 배율 버튼으로 빠르게 하거나 ⏩ 버튼으로 한 달을 넘긴다.', tab: 'skip' },
];

/** 새 게임에만 붙인다. 가이드가 없는 옛 저장은 보여 주지 않는다 */
export function initGuide(s: GameState, hidden = false) {
  s.guide = { done: [], hidden, startDay: s.world.day };
}

/** 한 단계를 끝낸 것으로 표시한다. 새로 끝냈으면 true */
export function markGuide(s: GameState, id: GuideStepId): boolean {
  const gd = s.guide;
  if (!gd || gd.done.includes(id)) return false;
  gd.done.push(id);
  return true;
}

/** 저장된 표시와 지금 상태를 함께 본다. 맡은 의뢰가 있거나 첫 달이 지났으면 따로 표시하지 않아도 끝난 것이다 */
export function isGuideDone(s: GameState, id: GuideStepId): boolean {
  const gd = s.guide;
  if (!gd) return false;
  if (gd.done.includes(id)) return true;
  if (id === 'accept') return s.player.activeQuests.length > 0 || gd.done.includes('resolve');
  if (id === 'month') return s.world.day - gd.startDay >= DAYS_PER_MONTH;
  return false;
}

export function guideView(s: GameState): { steps: (GuideStep & { done: boolean })[]; current: GuideStep | null; doneCount: number } | null {
  const gd = s.guide;
  if (!gd || gd.hidden) return null;
  const steps = GUIDE_STEPS.map((st) => ({ ...st, done: isGuideDone(s, st.id) }));
  const current = steps.find((st) => !st.done) ?? null;
  return { steps, current, doneCount: steps.filter((st) => st.done).length };
}

/** 설정에서 다시 켤 때: 가이드가 없던 옛 저장이면 지금부터 센다 */
export function showGuide(s: GameState) {
  if (!s.guide) initGuide(s);
  else s.guide.hidden = false;
}

export function hideGuide(s: GameState) {
  if (s.guide) s.guide.hidden = true;
}

// 첫 플레이 가이드: 새 게임에서 의뢰·수련·시간 흐름을 차례로 익히게 하는 체크리스트
import { DAYS_PER_MONTH } from './rules';
import type { GameState } from './types';

export type GuideStepId = 'accept' | 'resolve' | 'focus' | 'month' | 'sect' | 'fight' | 'travel';
export type GuideTab = 'quest' | 'train' | 'skip' | 'world';

export interface GuideStep {
  id: GuideStepId;
  /** 1: 첫걸음(조작 익히기), 2: 강호 걸음(문파·싸움·이동) */
  chapter: 1 | 2;
  title: string;
  how: string;
  tab: GuideTab;
  /** 화면에서 짚어 주는 곳 (그 칸에 금빛 테두리와 '여기' 표시가 붙는다) */
  where: string;
}

export const GUIDE_CHAPTERS = { 1: '첫걸음', 2: '강호 걸음' } as const;

export const GUIDE_STEPS: GuideStep[] = [
  { id: 'accept', chapter: 1, title: '첫 의뢰 맡기', where: '의뢰판의 쉬운 의뢰', tab: 'quest',
    how: '의뢰 탭의 의뢰판에서 칼 표시가 적은(쉬운) 의뢰를 골라 "의뢰를 맡는다"를 누른다. 금빛으로 깜박이는 의뢰가 지금 가장 쉬운 일이다.' },
  { id: 'resolve', chapter: 1, title: '의뢰 해결하기', where: '맡은 의뢰와 그 선택지', tab: 'quest',
    how: '맡은 의뢰 창에서 선택지 하나를 고른다. 창을 닫았다면 "맡은 의뢰" 목록에서 다시 연다. 칼 표시가 붙은 선택지는 싸움이 된다.' },
  { id: 'focus', chapter: 1, title: '수련 방향 정하기', where: '수련 방향 칸', tab: 'train',
    how: '수련 탭에서 수련 방향을 고른다. 일이 없을 때 매달 그 방향으로 능력치가 오른다.' },
  { id: 'month', chapter: 1, title: '한 달 보내기', where: '위쪽 ⏩ 버튼', tab: 'skip',
    how: '시간은 저절로 흐른다(1배에서 하루 약 20초). 위쪽 배율 버튼으로 빠르게 하거나 ⏩ 버튼으로 한 달을 넘긴다.' },
  { id: 'sect', chapter: 2, title: '문파에 들기', where: '강호 → 이 지역 → 입문', tab: 'world',
    how: '강호 탭 위쪽의 "이 지역"을 눌러 "이곳의 문파"에서 "입문"을 누른다. 이 지역에 문파가 없거나 마음에 드는 곳이 없으면 다른 지역으로 가서 들어도 된다. 입문하면 기본 심법·무공과 병기를 받는다. 홀로 떠돌 생각이면 건너뛰어도 된다.' },
  { id: 'fight', chapter: 2, title: '첫 싸움 치르기', where: '칼 표시 선택지', tab: 'quest',
    how: '의뢰에서 칼 표시(⚔)가 붙은 선택지를 고르면 싸움이 된다. 턴제에서는 "공격"으로 초식을 고르고 금빛 칸에서 눌러 기세를 모은다. 상대가 절초·비기를 예고하면 방어나 회피로 받는다.' },
  { id: 'travel', chapter: 2, title: '다른 지역으로 떠나기', where: '강호 → 지도의 지명', tab: 'world',
    how: '강호 탭 지도에서 가고 싶은 지명을 누르고 "떠나기"를 누른다. 선 위 숫자가 걸리는 날수다. 지역마다 의뢰판과 문파가 다르다.' },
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
  if (id === 'sect') return !!s.player.membership;
  return false;
}

export interface GuideView {
  /** 지금 장(章)의 단계들 */
  steps: (GuideStep & { done: boolean })[];
  current: GuideStep | null;
  doneCount: number;
  chapter: 1 | 2;
  chapterName: string;
  /** 모든 장을 마쳤다 */
  finished: boolean;
}

export function guideView(s: GameState): GuideView | null {
  const gd = s.guide;
  if (!gd || gd.hidden) return null;
  const all = GUIDE_STEPS.map((st) => ({ ...st, done: isGuideDone(s, st.id) }));
  const current = all.find((st) => !st.done) ?? null;
  // 앞 장을 마치기 전에는 다음 장을 보여 주지 않는다. 다 마쳤으면 마지막 장을 그대로 둔다
  const chapter = current?.chapter ?? 2;
  const steps = all.filter((st) => st.chapter === chapter);
  return { steps, current, doneCount: steps.filter((st) => st.done).length, chapter, chapterName: GUIDE_CHAPTERS[chapter], finished: !current };
}

/** 지금 단계를 건너뛴다 (문파에 들고 싶지 않을 때 등) */
export function skipGuideStep(s: GameState, id: GuideStepId) {
  markGuide(s, id);
}

/** 설정에서 다시 켤 때: 가이드가 없던 옛 저장이면 지금부터 센다 */
export function showGuide(s: GameState) {
  if (!s.guide) initGuide(s);
  else s.guide.hidden = false;
}

export function hideGuide(s: GameState) {
  if (s.guide) s.guide.hidden = true;
}

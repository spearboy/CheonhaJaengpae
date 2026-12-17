import { describe, expect, it } from 'vitest';
import { abandonQuest, acceptQuest, fight, joinCheck, joinSect, questEnemy, resolveQuest, travel } from './game';
import { guideView, hideGuide, markGuide, showGuide, skipGuideStep } from './guide';
import { newGame, newGamePlus } from './meta';
import { DAYS_PER_MONTH, SECTS } from './rules';
import { REGION } from '../data/world';
import { boardOf } from './sim';

describe('첫 플레이 가이드', () => {
  it('새 게임에서 켜져 있고, 의뢰 맡기·해결·한 달이 차례로 끝난다', () => {
    const s = newGame(0, { name: '시험', origin: 'commoner', seed: 3 });
    let v = guideView(s)!;
    expect(v.doneCount).toBe(0);
    expect(v.current?.id).toBe('accept');

    const q = boardOf(s, s.player.regionId)[0];
    expect(acceptQuest(s, q)).toBeNull();
    abandonQuest(s, q.id); // 맡았다가 포기해도 '맡기'는 끝난 것으로 남는다
    v = guideView(s)!;
    expect(v.steps.find((x) => x.id === 'accept')!.done).toBe(true);

    const q2 = boardOf(s, s.player.regionId).find((x) => x.choices.some((c) => !c.fight && !c.twist))!;
    expect(acceptQuest(s, q2)).toBeNull();
    expect(guideView(s)!.steps.find((x) => x.id === 'resolve')!.done).toBe(false);
    const res = resolveQuest(s, q2.id, q2.choices.findIndex((c) => !c.fight && !c.twist));
    expect(typeof res).not.toBe('string');
    expect(guideView(s)!.steps.find((x) => x.id === 'resolve')!.done).toBe(true);

    s.world.day += DAYS_PER_MONTH;
    expect(guideView(s)!.steps.find((x) => x.id === 'month')!.done).toBe(true);
  });

  it('숨기면 사라지고 다시 켤 수 있다. 가이드가 없던 옛 저장도 켤 수 있다', () => {
    const s = newGame(0, { name: '시험', origin: 'commoner', seed: 4 });
    hideGuide(s);
    expect(guideView(s)).toBeNull();
    showGuide(s);
    expect(guideView(s)).not.toBeNull();
    delete s.guide;
    expect(guideView(s)).toBeNull();
    s.world.day = 500;
    showGuide(s);
    expect(guideView(s)!.steps.find((x) => x.id === 'month')!.done).toBe(false);
  });

  it('회차를 이으면 띄우지 않는다', () => {
    const prev = newGame(0, { name: '시험', origin: 'commoner', seed: 5 });
    expect(guideView(newGamePlus(prev, 1, []))).toBeNull();
  });
});

describe('첫 플레이 가이드 2장: 문파·싸움·이동', () => {
  const finishChapter1 = (seed: number) => {
    const s = newGame(0, { name: '시험', origin: 'commoner', seed });
    for (const id of ['accept', 'resolve', 'focus', 'month'] as const) markGuide(s, id);
    return s;
  };

  it('1장을 마치기 전에는 2장 단계를 보여 주지 않는다', () => {
    const s = newGame(0, { name: '시험', origin: 'commoner', seed: 6 });
    const v = guideView(s)!;
    expect(v.chapter).toBe(1);
    expect(v.steps.map((x) => x.id)).toEqual(['accept', 'resolve', 'focus', 'month']);
  });

  it('1장을 마치면 2장으로 넘어가고, 입문·싸움·이동이 각각 표시된다', () => {
    const s = finishChapter1(7);
    let v = guideView(s)!;
    expect(v.chapter).toBe(2);
    expect(v.steps.map((x) => x.id)).toEqual(['sect', 'fight', 'travel']);
    if (!s.player.membership) {
      expect(v.current?.id).toBe('sect');
      const here = SECTS.find((x) => joinCheck(s, x.id).ok);
      expect(here).toBeDefined(); // 시작 지역에서 바로 들 수 있는 문파가 있어야 2장이 막히지 않는다
      expect(joinSect(s, here!.id)).toBeNull();
    }
    v = guideView(s)!;
    expect(v.steps.find((x) => x.id === 'sect')!.done).toBe(true);
    expect(v.current?.id).toBe('fight');

    const foe = questEnemy(s, boardOf(s, s.player.regionId)[0]);
    fight(s, foe);
    expect(guideView(s)!.current?.id).toBe('travel');

    s.player.busyUntilDay = 0;
    const to = Object.keys(REGION[s.player.regionId].links)[0];
    expect(travel(s, to)).toBeNull();
    v = guideView(s)!;
    expect(v.finished).toBe(true);
    expect(v.current).toBeNull();
    expect(v.doneCount).toBe(3);
  });

  it('2장 단계는 건너뛸 수 있다 (문파에 들지 않고 떠돌기)', () => {
    const s = finishChapter1(8);
    s.player.membership = null; s.player.sectId = null;
    expect(guideView(s)!.current?.id).toBe('sect');
    skipGuideStep(s, 'sect');
    expect(guideView(s)!.current?.id).toBe('fight');
  });
});

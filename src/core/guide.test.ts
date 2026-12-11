import { describe, expect, it } from 'vitest';
import { abandonQuest, acceptQuest, resolveQuest } from './game';
import { guideView, hideGuide, showGuide } from './guide';
import { newGame, newGamePlus } from './meta';
import { DAYS_PER_MONTH } from './rules';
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

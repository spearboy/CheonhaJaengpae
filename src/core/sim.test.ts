import { describe, expect, it } from 'vitest';
import { acceptQuest, joinSect, learnArt, learnInfo, resolveQuest, travel } from './game';
import { newGame } from './meta';
import { ARTS, SECTS, ageOf, realmName, monthOf } from './rules';
import { boardOf, stepDay } from './sim';
import type { GameState } from './types';

/** 단순한 자동 플레이어: 의뢰를 받고, 배울 수 있는 무공을 배우고, 시간을 흘린다 */
function autoplay(s: GameState, years: number, pickChoice: (n: number) => number) {
  const p = s.player;
  for (let d = 0; d < years * 360 && p.alive; d++) {
    s.settings.paused = false;
    s.notices.length = 0;
    if (!p.travel && s.world.day >= p.busyUntilDay && !p.seclusion) {
      for (const a of ARTS.filter((x) => x.sectId === p.membership?.sectId)) if (learnInfo(s, a.id).ok && !learnInfo(s, a.id).conflict) { learnArt(s, a.id); break; }
      if (s.world.day >= p.busyUntilDay) {
        const q = boardOf(s, p.regionId)[0];
        if (q && p.activeQuests.length < 3) acceptQuest(s, q);
        const aq = p.activeQuests[0];
        if (aq) {
          const res = resolveQuest(s, aq.id, Math.min(aq.choices.length - 1, pickChoice(aq.choices.length)));
          if (typeof res !== 'string' && res.twist) resolveQuest(s, aq.id, 0, true);
        }
      }
    }
    stepDay(s);
  }
}

describe('게임 흐름', () => {
  it('정파 제자로 30년: 오류 없이 성장한다', () => {
    const s = newGame(0, { name: '테스트', origin: 'commoner', seed: 42 });
    const shaolin = SECTS.find((x) => x.name === '소림사')!;
    expect(joinSect(s, shaolin.id)).toBeNull();
    autoplay(s, 30, () => 1);
    const p = s.player;
    const m = monthOf(s.world.day);
    console.log(`30년 뒤: ${ageOf(p, m)}세 ${realmName(p.stage)}, 명성 ${p.fame}, 문파명성 ${p.membership?.sectFame}, 은자 ${p.silver}, 무공 ${p.arts.length}, 승 ${p.wins} 패 ${p.losses}, 생존 ${p.alive}, 파문 ${p.expulsions.map((e) => e.tag)}, 사건 ${s.world.chronicle.length}`);
    expect(p.stage).toBeGreaterThan(6);
    expect(Number.isFinite(p.stats.con)).toBe(true);
  });

  it('사파 행동을 계속하면 정파에서 파문된다 (대부분의 시드에서)', () => {
    // 한 시드만 보면 난수 순서가 바뀔 때마다(이름 생성 등) 결과가 흔들린다. 여러 시드의 비율로 본다
    const wudang = SECTS.find((x) => x.name === '무당파')!;
    let punished = 0;
    for (const seed of [1, 2, 3, 5, 6, 7]) {
      const s = newGame(1, { name: '악당', origin: 'orphan', seed });
      expect(travel(s, 'hubei')).toBeNull();
      for (let i = 0; i < 40 && s.player.travel; i++) { s.settings.paused = false; stepDay(s); }
      expect(joinSect(s, wudang.id)).toBeNull();
      autoplay(s, 5, (n) => n - 2); // 나쁜 선택 위주
      if (s.player.expulsions.length + (s.player.membership?.warnings ?? 0) > 0) punished++;
    }
    expect(punished).toBeGreaterThanOrEqual(4);
  });
});

describe('초반 난이도', () => {
  it('갓 입문한 플레이어 vs 삼류 초입 의뢰 상대: 해볼 만하다', async () => {
    const { winRate } = await import('./combat');
    const { makeEnemy } = await import('./game');
    let total = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const s = newGame(0, { name: 't', origin: 'commoner', seed });
      s.player.regionId = 'shaanxi';
      expect(joinSect(s, SECTS.find((x) => x.name === '화산파')!.id)).toBeNull();
      total += winRate(s.player, makeEnemy(s, 1, null, 'blade'), 200, seed);
    }
    console.log('초반 승률', total / 10);
    expect(total / 10).toBeGreaterThan(0.3);
    expect(total / 10).toBeLessThan(0.8);
  });
});

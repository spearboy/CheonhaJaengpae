import { describe, expect, it } from 'vitest';
import type { BattleResult } from './combat';
import { PLAYER_ID, challenge, challengeLeader, legendChoiceChance, withPreset } from './game';
import { newGame } from './meta';
import { SECTS, leaderTitle } from './rules';
import { ABDICATE_AGE, stepDay } from './sim';
import type { GameState } from './types';

const sectId = (name: string) => SECTS.find((x) => x.name === name)!.id;
const WIN: BattleResult = { winner: 0, events: [], maxHp: [100, 100], hpLeft: [50, 0], turns: 1, itemsUsed: {} };

/** 천마신교 장로급 제자로 만든다 */
function demonElder(seed = 7): GameState {
  const s = newGame(0, { name: 't', origin: 'commoner', seed });
  const id = sectId('천마신교');
  s.player.membership = { sectId: id, joinedMonth: 0, sectFame: 700, learnedCore: true, tags: {}, warnings: 0, missionMonth: 9999, missionRefused: 0, rank: 2 };
  s.player.stage = 24;
  return s;
}
const leaderOf = (s: GameState, name: string) => s.world.people[s.world.sects[sectId(name)].leaderId!];
function advanceYears(s: GameState, years: number, until: () => boolean = () => false) {
  for (let d = 0; d < years * 360 && !until(); d++) { s.settings.paused = false; s.notices.length = 0; stepDay(s); }
}

describe('우두머리 호칭', () => {
  it('문파마다 다르다', () => {
    expect(leaderTitle(sectId('천마신교'))).toBe('교주');
    expect(leaderTitle(sectId('소림사'))).toBe('방장');
    expect(leaderTitle(sectId('남궁세가'))).toBe('가주');
    expect(leaderTitle(sectId('개방'))).toBe('방주');
    expect(leaderTitle(sectId('녹림'))).toBe('총채주');
    expect(leaderTitle(sectId('화산파'))).toBe('장문인');
    expect(leaderTitle(null)).toBe('장문인');
  });
});

describe('교주 계승과 천마검', () => {
  it('교주를 꺾고 자리를 빼앗으면 천마검이 넘어온다', () => {
    const s = demonElder();
    const old = leaderOf(s, '천마신교');
    expect(old.weapon?.legendId).toBe('heavendemon');
    const out = withPreset(WIN, () => challengeLeader(s));
    expect(typeof out).not.toBe('string');
    expect(s.player.membership!.rank).toBe(3);
    expect(s.world.legendOwner.heavendemon).toBe(PLAYER_ID);
    expect(s.player.inventory.some((w) => w.legendId === 'heavendemon')).toBe(true);
    expect(old.weapon?.legendId).toBeUndefined();
    expect(old.role).toBe('elder');
  });

  it('교주가 죽으면 장로급인 플레이어가 추대되어 천마검을 물려받는다', () => {
    const s = demonElder();
    leaderOf(s, '천마신교').alive = false;
    advanceYears(s, 1, () => s.player.membership!.rank === 3);
    expect(s.player.membership!.rank).toBe(3);
    expect(s.world.legendOwner.heavendemon).toBe(PLAYER_ID);
  });

  it('늙은 교주는 살아서 후계를 지명한다', () => {
    const s = demonElder();
    const old = leaderOf(s, '천마신교');
    old.birthMonth = -12 * (ABDICATE_AGE + 5); // 아주 늙게
    old.lifespan = 999;
    advanceYears(s, 20, () => s.player.membership!.rank === 3);
    expect(s.player.membership!.rank).toBe(3);
    expect(old.alive).toBe(true);
    expect(s.world.legendOwner.heavendemon).toBe(PLAYER_ID);
  });

  it('NPC가 교주를 이으면 천마검도 새 교주에게 간다', () => {
    const s = newGame(0, { name: 't', origin: 'commoner', seed: 11 });
    const old = leaderOf(s, '천마신교');
    old.alive = false;
    advanceYears(s, 1, () => s.world.sects[sectId('천마신교')].leaderId !== old.id);
    const now = leaderOf(s, '천마신교');
    expect(now.id).not.toBe(old.id);
    expect(now.weapon?.legendId).toBe('heavendemon');
    expect(s.world.legendOwner.heavendemon).toBe(now.id);
  });
});

describe('병기의 선택', () => {
  it('확률은 5~50% 사이이고 경지가 높을수록 오른다', () => {
    expect(legendChoiceChance(1, 24, 19)).toBe(0.05);
    expect(legendChoiceChance(24, 1, 19)).toBe(0.5);
    expect(legendChoiceChance(20, 20, 19)).toBeCloseTo(0.25);
    expect(legendChoiceChance(21, 20, 19)).toBeGreaterThan(legendChoiceChance(20, 20, 19));
  });

  it('비무로 전설 병기 주인을 꺾으면 때로 병기가 넘어온다', () => {
    let got = 0, tries = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = newGame(0, { name: 't', origin: 'commoner', seed });
      const holder = Object.values(s.world.people).find((x) => x.alive && x.weapon?.legendId && x.weapon.legendId !== 'heavendemon');
      if (!holder) continue;
      s.player.fame = 10000; s.player.stage = 24;
      const lid = holder.weapon!.legendId!;
      const out = withPreset(WIN, () => challenge(s, holder.id));
      expect(typeof out).not.toBe('string');
      tries++;
      if (s.world.legendOwner[lid] === PLAYER_ID) {
        got++;
        expect(s.player.inventory.some((w) => w.legendId === lid)).toBe(true);
        expect(holder.weapon?.legendId).toBeUndefined();
      } else expect(s.world.legendOwner[lid]).toBe(holder.id);
    }
    expect(tries).toBeGreaterThan(10);
    expect(got).toBeGreaterThan(0);
    expect(got).toBeLessThan(tries);
  });

  it('마공을 익히지 않은 자는 천마검에게 선택받지 못한다', () => {
    const s = newGame(0, { name: 't', origin: 'commoner', seed: 5 });
    s.player.fame = 10000; s.player.stage = 24;
    const old = leaderOf(s, '천마신교');
    const out = withPreset(WIN, () => challenge(s, old.id));
    expect(typeof out === 'string' ? out : out.text).toContain('외면');
    expect(s.world.legendOwner.heavendemon).toBe(old.id);
  });
});

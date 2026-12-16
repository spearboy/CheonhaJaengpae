import { describe, expect, it } from 'vitest';
import { PLAYER_ID, joinSect } from './game';
import { REMNANT_SCALE, SEQUEL_YEARS, newGame, newSequel, realmUnified, sequelSectState, snapshot } from './meta';
import { isHiddenSect, lordSectOf, powerOf, powerTable } from './power';
import { DAYS_PER_MONTH, SECTS, ageOf } from './rules';
import { stepDay } from './sim';
import type { GameState } from './types';

const sectId = (name: string) => SECTS.find((x) => x.name === name)!.id;

/** 화산파 장문인이 된 원본 인물. years만큼 세월이 흐른 뒤 기록을 남긴다 */
function leaderOrigin(years = 0, seed = 11): GameState {
  const s = newGame(0, { name: '원본', origin: 'commoner', seed });
  const id = sectId('화산파');
  s.player.membership = { sectId: id, joinedMonth: 0, sectFame: 900, learnedCore: true, tags: {}, warnings: 0, missionMonth: 9999, missionRefused: 0, rank: 3 };
  s.player.sectId = id;
  s.world.sects[id].leaderId = PLAYER_ID;
  s.world.day = years * 12 * DAYS_PER_MONTH;
  return s;
}

describe('후속 세계 나이', () => {
  it('원본은 기록을 남길 때 나이에서 30살 더 먹은 채로 나온다', () => {
    const s = leaderOrigin(15); // 15세 시작 + 15년 = 30세
    const entry = { id: 'h', ...snapshot(s) };
    expect(entry.age).toBe(30);
    const g = newSequel(entry, 1, { name: '후손', origin: 'commoner' });
    const o = g.world.people[g.world.origin!.personId];
    expect(ageOf(o, 0)).toBe(60);
    expect(ageOf(g.player, 0)).toBe(15); // 새 인물은 그대로 15세
  });

  it('후속 세계의 연도는 기록을 남긴 해로부터 30년 뒤다', () => {
    const s = leaderOrigin(20);
    const entry = { id: 'h', ...snapshot(s) };
    const g = newSequel(entry, 1, { name: '후손', origin: 'commoner' });
    expect(g.world.startYear).toBe(s.world.startYear + 20 + SEQUEL_YEARS);
  });
});

describe('후속 세계 세력 판도', () => {
  it('봉문한 문파는 봉문한 채, 복속한 문파는 원본 문파의 휘하로 남는다', () => {
    const s = leaderOrigin(10);
    const sealed = sectId('종남파'), vassal = sectId('청성파');
    s.world.sects[sealed].destroyed = true;
    s.world.sects[vassal].vassalOf = PLAYER_ID;
    const before = powerOf(s.world, s.player, sectId('화산파'))!;
    expect(before.vassals).toContain(vassal);
    const g = newSequel({ id: 'h', ...snapshot(s) }, 1, { name: '후손', origin: 'commoner' });
    const w = g.world;
    expect(w.sects[sealed].destroyed).toBe(true);
    expect(lordSectOf(w, vassal)).toBe(sectId('화산파'));
    expect(powerOf(w, g.player, sectId('화산파'))!.vassals).toContain(vassal);
    expect(powerOf(w, g.player, sealed)!.tier).toBe('fallen');
  });

  it('예전 기록(판도 없음)은 새 세계 그대로 시작한다', () => {
    const s = leaderOrigin(10);
    s.world.sects[sectId('종남파')].destroyed = true;
    const entry = { id: 'h', ...snapshot(s), realm: undefined };
    const g = newSequel(entry, 1, { name: '후손', origin: 'commoner' });
    expect(Object.values(g.world.sects).some((x) => x.destroyed)).toBe(false);
  });

  it('천하를 모두 손에 넣었다면 고른 문파는 명맥만 남은 채 홀로 다시 일어선다', () => {
    const s = leaderOrigin(30);
    const lord = sectId('화산파');
    const shaolin = sectId('소림사'), nangong = sectId('남궁세가');
    SECTS.filter((x) => x.id !== lord && !isHiddenSect(x)).forEach((x, i) => {
      if (i % 3 === 0) s.world.sects[x.id].destroyed = true;
      else s.world.sects[x.id].vassalOf = PLAYER_ID;
    });
    s.world.sects[shaolin].destroyed = false; s.world.sects[shaolin].vassalOf = PLAYER_ID; // 복속한 소림
    s.world.sects[nangong].vassalOf = undefined; s.world.sects[nangong].destroyed = true; // 봉문한 남궁
    const entry = { id: 'h', ...snapshot(s) };
    expect(realmUnified(entry.realm)).toBe(true);
    expect(sequelSectState(entry, nangong)).toBe('remnant');
    expect(sequelSectState(entry, lord)).toBe('lord');

    for (const pick of [shaolin, nangong]) {
      const g = newSequel(entry, 1, { name: '후손', origin: 'commoner', sectId: pick });
      const w = g.world, st = w.sects[pick];
      expect(st.destroyed).toBe(false);
      expect(st.vassalOf).toBeUndefined();
      expect(st.scale).toBe(REMNANT_SCALE);
      const members = Object.values(w.people).filter((x) => x.alive && x.sectId === pick);
      expect(members).toHaveLength(2); // 장문인 + 제자 하나
      const table = powerTable(w, g.player);
      const row = table.find((x) => x.sectId === pick)!;
      expect(row.share).toBeLessThan(0.01);
      expect(table[0].sectId).toBe(lord);
      // 고르지 않은 문파는 여전히 휘하이거나 봉문
      const other = pick === shaolin ? nangong : shaolin;
      expect(w.sects[other].destroyed || lordSectOf(w, other) === lord).toBe(true);
      // 입문할 수 있다
      g.player.regionId = st.regionId!;
      expect(joinSect(g, pick)).toBeNull();
    }
  });

  it('천하를 다 갖지 못했다면 봉문한 문파는 되살아나지 않는다', () => {
    const s = leaderOrigin(10);
    const sealed = sectId('종남파');
    s.world.sects[sealed].destroyed = true;
    const entry = { id: 'h', ...snapshot(s) };
    expect(sequelSectState(entry, sealed)).toBe('sealed');
    const g = newSequel(entry, 1, { name: '후손', origin: 'commoner', sectId: sealed });
    expect(g.world.sects[sealed].destroyed).toBe(true);
    expect(g.world.sects[sealed].scale).toBeUndefined();
  });

  it('명맥만 남은 문파는 해마다 문도를 다시 모은다', () => {
    const s = leaderOrigin(30);
    const lord = sectId('화산파');
    for (const x of SECTS) if (x.id !== lord && !isHiddenSect(x)) s.world.sects[x.id].vassalOf = PLAYER_ID;
    const pick = sectId('무당파');
    const g = newSequel({ id: 'h', ...snapshot(s) }, 1, { name: '후손', origin: 'commoner', sectId: pick });
    for (let d = 0; d < 12 * DAYS_PER_MONTH * 2; d++) { g.settings.paused = false; g.notices.length = 0; stepDay(g); }
    expect(g.world.sects[pick].scale!).toBeGreaterThan(REMNANT_SCALE);
    expect(g.world.sects[pick].scale!).toBeLessThan(1);
  });
});

import { describe, expect, it } from 'vitest';
import { BY_FAMILY, BY_FLAVOR, BY_SPEAKER, GENERIC, type Lines } from '../data/barks';
import { BarkDirector, fill, linePools, type Bark, type Voice } from './barks';
import { battle } from './combat';
import { flavorOf } from './dialogue';
import { Rng } from './rng';
import { SECTS } from './rules';
import { testFighter } from './testkit';

const sectId = (name: string) => SECTS.find((s) => s.name.includes(name))!.id;

describe('전투 외침', () => {
  it('조사를 받침에 맞춘다', () => {
    expect(fill('이것이 나의 {m이다}!', '일검', '갑')).toBe('이것이 나의 「일검」이다!');
    expect(fill('이것이 나의 {m이다}!', '이기어검', '갑')).toBe('이것이 나의 「이기어검」이다!');
    expect(fill('{m이다}', '허공답보', '갑')).toBe('「허공답보」다');
    expect(fill('{m으로}', '장풍', '갑')).toBe('「장풍」으로');
    expect(fill('{m으로}', '일장격산', '갑')).toBe('「일장격산」으로');
    expect(fill('{m으로}', '천지무광', '갑')).toBe('「천지무광」으로');
    expect(fill('{m으로}', '팔', '갑')).toBe('「팔」로'); // ㄹ 받침
    expect(fill('{m을} 받아라, {상대}!', '타구봉법', '을지문덕')).toBe('「타구봉법」을 받아라, 을지문덕!');
  });

  it('모든 대사 틀이 빈 칸 없이 채워진다', () => {
    const all: Lines[] = [GENERIC, ...Object.values(BY_SPEAKER), ...Object.values(BY_FLAVOR), ...Object.values(BY_FAMILY).filter(Boolean) as Lines[]];
    let n = 0;
    for (const l of all) for (const arr of Object.values(l)) for (const t of arr as string[]) {
      const s = fill(t, '검', '상대');
      expect(s, t).not.toMatch(/[{}]/);
      n++;
    }
    expect(n).toBeGreaterThan(300);
  });

  it('문파 기풍을 찾는다', () => {
    expect(flavorOf(sectId('소림'))).toBe('buddhist');
    expect(flavorOf(sectId('무당'))).toBe('taoist');
    expect(flavorOf(sectId('사천당가'))).toBe('tang');
    expect(flavorOf(sectId('녹림'))).toBe('bandit');
    expect(flavorOf(sectId('천마신교'))).toBeNull(); // 마교는 세력 말투(demonic)로
    expect(flavorOf(null)).toBeNull();
  });

  it('맹수는 사람 말을 하지 않는다', () => {
    const pools = linePools({ speaker: 'beast', flavor: null }, 'ultimate', 'fist');
    for (const p of pools) for (const t of p) expect(t.startsWith('(')).toBe(true);
  });

  it('실제 전투: 비기마다 외치고, 빈사 대사는 한 번씩, 너무 수다스럽지 않다', () => {
    const voices: [Voice, Voice] = [{ speaker: 'player-good', flavor: 'taoist' }, { speaker: 'evil', flavor: 'bandit' }];
    let total = 0, events = 0;
    for (let s = 1; s <= 40; s++) {
      const r = battle(testFighter(12), testFighter(12), new Rng(s), { log: true });
      const d = new BarkDirector(voices, ['나', '적'], r.maxHp, s);
      const all: Bark[] = [];
      for (const e of r.events) {
        const bs = d.react(e);
        if (e.tier === 'ultimate' && e.move) expect(bs.some((x) => x.side === e.side && x.sit === 'ultimate')).toBe(true);
        all.push(...bs);
      }
      for (const side of [0, 1] as const) expect(all.filter((x) => x.side === side && x.sit === 'lowHp').length).toBeLessThanOrEqual(1);
      for (const x of all) expect(x.text).not.toMatch(/[{}]/);
      total += all.length; events += r.events.length;
    }
    const rate = total / events;
    console.log('기록당 대사', rate.toFixed(2));
    expect(rate).toBeGreaterThan(0.1);
    expect(rate).toBeLessThan(0.6);
  });
});

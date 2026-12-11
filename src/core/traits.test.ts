import { describe, expect, it } from 'vitest';
import { winRate } from './combat';
import { ART, ARTS, TRAITS, artsOfSect, SECTS } from './rules';
import { testFighter } from './testkit';
import type { ArtData, ArtTrait, AttackTrait, MindTrait, MoveTrait } from './types';

// 특성 하나만 다른 같은 무공을 만들어 맞붙인다. 특성은 '다른 맛'이어야지 '그냥 더 센 것'이면 안 된다
const base = ARTS.find((a) => a.family === 'sword' && a.grade === 'basic' && !a.trait)!;
const baseMind = ARTS.find((a) => a.family === 'mind' && a.grade === 'basic' && !a.natures.length && !a.trait)!;
const baseMove = ARTS.find((a) => a.family === 'movement' && a.grade === 'core' && !a.trait)!;
const clone = (a: ArtData, trait: ArtTrait): string => {
  const id = `test_${a.id}_${trait}`;
  ART[id] = { ...a, id, name: `${a.name}_${trait}`, trait };
  return id;
};
const N = 3000;

describe('무공 특성 (같은 무공에 특성만 붙였을 때)', () => {
  const attack: AttackTrait[] = ['pierce', 'bleed', 'drain', 'stagger', 'combo', 'keen', 'execute', 'breaker', 'sure', 'heavy'];
  it.each(attack)('공격 특성 %s: 특성 없는 같은 무공 상대로 42~60%', (t) => {
    const a = testFighter(12, clone(base, t));
    const r = winRate(a, testFighter(12), N);
    console.log(`${TRAITS[t].name} ${r}`);
    expect(r).toBeGreaterThan(0.42); expect(r).toBeLessThan(0.6);
  });
  const minds: MindTrait[] = ['guard', 'regen', 'insight', 'fury'];
  it.each(minds)('심법 특성 %s: 42~60%', (t) => {
    const a = testFighter(12, undefined, 100, clone(baseMind, t));
    const r = winRate(a, testFighter(12), N);
    console.log(`${TRAITS[t].name} ${r}`);
    expect(r).toBeGreaterThan(0.42); expect(r).toBeLessThan(0.6);
  });
  const moves: MoveTrait[] = ['chain', 'blink', 'leap', 'glide'];
  it.each(moves)('경공 특성 %s: 같은 경공 상대로 45~60%', (t) => {
    const withMove = (id: string) => { const f = testFighter(12); f.arts.push({ artId: id, mastery: 100 }); f.loadout.move = id; return f; };
    const r = winRate(withMove(clone(baseMove, t)), withMove(baseMove.id), N);
    console.log(`${TRAITS[t].name} ${r}`);
    expect(r).toBeGreaterThan(0.45); expect(r).toBeLessThan(0.6);
  });
});

describe('문파 추가 무공', () => {
  it('모든 문파에 특성 있는 무공이 5개 이상, 계열에 맞는 특성', () => {
    const atk = new Set(['pierce', 'bleed', 'drain', 'stagger', 'combo', 'keen', 'execute', 'breaker', 'sure', 'heavy']);
    for (const s of SECTS) {
      const extra = artsOfSect(s.id).filter((a) => a.trait);
      expect(extra.length, s.name).toBeGreaterThanOrEqual(5);
      for (const a of extra) {
        if (a.family === 'mind') expect(['guard', 'regen', 'insight', 'fury'], a.name).toContain(a.trait);
        else if (a.family === 'movement') expect(['chain', 'blink', 'leap', 'glide'], a.name).toContain(a.trait);
        else expect(atk.has(a.trait!), a.name).toBe(true);
      }
    }
  });
  it('무공 id·이름이 겹치지 않는다', () => {
    expect(new Set(ARTS.map((a) => a.id)).size).toBe(ARTS.length);
    // 기존 데이터에 '오호단문도'가 잡기·팽가 두 곳에 있다(기존). 추가 무공만 본다
    const extra = ARTS.filter((a) => a.trait);
    const others = new Set(ARTS.filter((a) => !a.trait).map((a) => a.name));
    expect(new Set(extra.map((a) => a.name)).size).toBe(extra.length);
    expect(extra.filter((a) => others.has(a.name))).toEqual([]);
  });
});

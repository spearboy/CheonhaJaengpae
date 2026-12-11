import { describe, expect, it } from 'vitest';
import { COMPOUND_SURNAMES, GIVEN_F, GIVEN_M } from '../data/names';
import { REACTIONS } from './dialogue';
import { makeAlias, personName } from './names';
import { Rng } from './rng';
import { SECTS } from './rules';
import { createWorld } from './worldgen';

const sid = (n: string) => SECTS.find((x) => x.name === n)!.id;

describe('인물 이름', () => {
  it('이름 풀에 중복이 없다', () => {
    expect(new Set(GIVEN_M).size).toBe(GIVEN_M.length);
    expect(new Set(GIVEN_F).size).toBe(GIVEN_F.length);
    // 복성이 이름 자리에 들어가 '사독고' 같은 이름이 나오지 않게
    expect(GIVEN_M.filter((g) => COMPOUND_SURNAMES.includes(g))).toEqual([]);
  });

  it('새 세계에서 동명이인이 없고, 이름 하나가 열 번 넘게 반복되지 않는다', () => {
    for (const seed of [1, 2, 3, 4]) {
      const w = createWorld(seed);
      const names = Object.values(w.people).map((p) => p.name);
      expect(new Set(names).size).toBe(names.length);
      const count: Record<string, number> = {};
      for (const n of names) count[n.slice(-2)] = (count[n.slice(-2)] ?? 0) + 1;
      expect(Math.max(...Object.values(count))).toBeLessThanOrEqual(10);
    }
  });

  it('문파 기풍을 따른다: 세가는 가문 성, 소림은 법명, 아미는 대부분 여인', () => {
    const w = createWorld(5);
    const of = (n: string) => Object.values(w.people).filter((p) => p.sectId === sid(n));
    const namgung = of('남궁세가');
    expect(namgung.filter((p) => p.name.startsWith('남궁')).length).toBeGreaterThanOrEqual(namgung.length - 2);
    for (const p of of('소림사')) expect(p.name).toHaveLength(2);
    const emei = of('아미파');
    expect(emei.filter((p) => p.gender === 'f').length).toBeGreaterThanOrEqual(emei.length - 2);
    const japan = of('동영 인자문');
    expect(japan.every((p) => p.name.includes(' '))).toBe(true);
  });

  it('우두머리와 이름난 떠돌이는 별호가 있고 겹치지 않는다', () => {
    const w = createWorld(9);
    for (const s of SECTS) expect(w.people[w.sects[s.id].leaderId!].alias).toBeTruthy();
    const aliases = Object.values(w.people).map((p) => p.alias).filter(Boolean);
    expect(new Set(aliases).size).toBeGreaterThanOrEqual(aliases.length - 3);
  });

  it('별호는 승려·여인에 맞는 말을 쓴다', () => {
    const w = createWorld(3);
    const r = new Rng(1);
    const monk = Object.values(w.people).find((p) => p.sectId === sid('소림사'))!;
    for (let i = 0; i < 10; i++) expect(makeAlias(r, monk)).toMatch(/(신승|나한|대사|선사)$/);
    expect(personName(r, { sectId: sid('초원신궁문'), role: 'disciple', gender: 'm' })).not.toMatch(/\s/);
  });
});

describe('길거리 반응', () => {
  it('평판마다 양민·정파·사파 대사가 넉넉하다', () => {
    for (const rep of Object.values(REACTIONS)) for (const lines of Object.values(rep)) expect(lines.length).toBeGreaterThanOrEqual(4);
  });
});

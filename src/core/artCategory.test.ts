import { describe, expect, it } from 'vitest';
import { categoryCounts, categoryOf, filterArts, validCategory } from './artCategory';
import { ARTS } from './rules';

describe('무공 분류', () => {
  it('모든 무공이 정확히 한 카테고리에 들고, 개수 합이 전체와 같다', () => {
    const n = categoryCounts(ARTS);
    const sum = Object.entries(n).filter(([k]) => k !== 'all').reduce((s, [, v]) => s + v, 0);
    expect(sum).toBe(ARTS.length);
    expect(n.all).toBe(ARTS.length);
  });
  it('독공은 암기·독, 진법·기예·의술은 기타로 묶인다', () => {
    expect(categoryOf('poison')).toBe('hidden');
    expect(categoryOf('formation')).toBe('other');
    expect(categoryOf('craft')).toBe('other');
  });
  it('카테고리·등급·특성·검색어가 함께 걸린다', () => {
    const r = filterArts(ARTS, { cat: 'sword', grade: 'secret', trait: 'keen' });
    expect(r.length).toBeGreaterThan(0);
    for (const a of r) { expect(a.family).toBe('sword'); expect(a.grade).toBe('secret'); expect(a.trait).toBe('keen'); }
    expect(filterArts(ARTS, { cat: 'all', trait: 'none' }).every((a) => !a.trait)).toBe(true);
    expect(filterArts(ARTS, { cat: 'all', q: '파갑' }).every((a) => a.trait === 'pierce' || a.name.includes('파갑') || a.desc.includes('파갑'))).toBe(true);
  });
  it('고른 카테고리가 비면 전체로 돌아간다', () => {
    const minds = ARTS.filter((a) => a.family === 'mind');
    expect(validCategory(minds, 'sword')).toBe('all');
    expect(validCategory(minds, 'mind')).toBe('mind');
  });
});

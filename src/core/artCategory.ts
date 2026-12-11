// 무공을 계열 묶음(카테고리)·등급·특성으로 거른다. 수련 탭과 무공 도감이 함께 쓴다
import { TRAITS, tierOf } from './rules';
import type { ArtData, ArtTrait, Family } from './types';

export type ArtCategory = 'all' | 'mind' | 'movement' | 'sword' | 'blade' | 'spear' | 'fist' | 'palm' | 'hidden' | 'other';

export const CATEGORY_NAMES: Record<ArtCategory, string> = {
  all: '전체', mind: '심법', movement: '경공', sword: '검법', blade: '도법', spear: '창·봉', fist: '권각', palm: '장·지', hidden: '암기·독', other: '진법·기예',
};
export const CATEGORIES = Object.keys(CATEGORY_NAMES) as ArtCategory[];

export const categoryOf = (f: Family): Exclude<ArtCategory, 'all'> =>
  f === 'poison' ? 'hidden' : f === 'formation' || f === 'craft' || f === 'medicine' ? 'other' : f;

export type GradeFilter = 'all' | 'misc' | 'basic' | 'core' | 'coreUp' | 'secret';
export const GRADE_FILTER_NAMES: Record<GradeFilter, string> = { all: '모든 등급', misc: '잡기', basic: '기본', core: '핵심', coreUp: '핵심 상위', secret: '비전' };

export interface ArtFilter { cat: ArtCategory; grade?: GradeFilter; trait?: ArtTrait | 'all' | 'none'; q?: string; sectName?: (a: ArtData) => string }

export function filterArts<T extends ArtData>(list: T[], f: ArtFilter): T[] {
  const q = f.q?.trim();
  return list.filter((a) =>
    (f.cat === 'all' || categoryOf(a.family) === f.cat)
    && (!f.grade || f.grade === 'all' || tierOf(a) === f.grade)
    && (!f.trait || f.trait === 'all' || (f.trait === 'none' ? !a.trait : a.trait === f.trait))
    && (!q || a.name.includes(q) || a.desc.includes(q) || (f.sectName?.(a) ?? '').includes(q) || (a.trait ? TRAITS[a.trait].name.includes(q) : false)));
}

/** 카테고리별 개수 (0개인 카테고리는 화면에서 숨긴다) */
export function categoryCounts(list: ArtData[]): Record<ArtCategory, number> {
  const c = Object.fromEntries(CATEGORIES.map((k) => [k, 0])) as Record<ArtCategory, number>;
  for (const a of list) { c.all++; c[categoryOf(a.family)]++; }
  return c;
}

/** 고른 카테고리에 무공이 없으면(배워서 사라졌거나) 전체로 */
export const validCategory = (list: ArtData[], c: ArtCategory): ArtCategory => (c === 'all' || list.some((a) => categoryOf(a.family) === c) ? c : 'all');

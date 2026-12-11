// 인물 이름·별호 생성. 문파 기풍(불가·도가·세가·새외)과 성별, 출신 지역에 맞춘다
import {
  ALIAS_HEAD, ALIAS_ROLE_TAIL, ALIAS_TAIL, CLAN_SURNAME, COMPOUND_SURNAMES, DAO_A, DAO_B, FEMALE_SHARE, FOREIGN, GIVEN_F, GIVEN_M,
  MONK_GEN, MONK_NAME, NUN_GEN, NUN_NAME, SURNAMES_COMMON, SURNAMES_RARE,
} from '../data/names';
import type { Rng } from './rng';
import { ART, SECT } from './rules';
import type { Person } from './types';

type Gender = 'm' | 'f';
type Style = 'buddhist' | 'taoist' | 'beggar' | 'clan' | 'foreign' | 'plain';

const has = (name: string | undefined, keys: string[]) => !!name && keys.some((k) => name.includes(k));
const BUDDHIST = ['소림', '아미'];
const TAOIST = ['무당', '곤륜', '청성', '종남', '전진교', '모산', '화산'];
/** 문파 → 외래 이름 풀과 그 비율 */
const SECT_FOREIGN: [string, keyof typeof FOREIGN, number][] = [
  ['서역마승문', 'west', 1], ['명교', 'west', 0.4], ['초원신궁문', 'mongol', 1], ['포달랍궁', 'tibet', 1], ['천축반야문', 'india', 1],
  ['인자문', 'japan', 1], ['해외삼도', 'japan', 0.35], ['남만야수궁', 'nanman', 1],
];
/** 무소속 인물의 출신 지역 → 외래 이름 비율 */
const REGION_FOREIGN: Record<string, [keyof typeof FOREIGN, number]> = {
  xinjiang: ['west', 0.5], mongol: ['mongol', 0.7], tibet: ['tibet', 0.5], india: ['india', 0.9], donghai: ['japan', 0.4], nanman: ['nanman', 0.7],
};

/** 문파의 여제자 비율 */
export function femaleShare(sectId: string | null, role: Person['role']): number {
  const name = sectId ? SECT[sectId]?.name : undefined;
  const hit = FEMALE_SHARE.find(([k]) => name?.includes(k));
  const base = hit ? hit[1] : 0.15;
  // 우두머리·장로는 조금 더 남자 쪽 (아미처럼 여인 문파는 그대로)
  return role === 'leader' || role === 'elder' ? (base >= 0.5 ? base : base * 0.7) : base;
}

export function rollGender(r: Rng, sectId: string | null, role: Person['role']): Gender {
  return r.chance(femaleShare(sectId, role)) ? 'f' : 'm';
}

function surname(r: Rng) {
  if (r.chance(0.07)) return r.pick(COMPOUND_SURNAMES);
  return r.chance(0.75) ? r.pick(SURNAMES_COMMON) : r.pick(SURNAMES_RARE);
}
const given = (r: Rng, g: Gender) => r.pick(g === 'f' ? GIVEN_F : GIVEN_M);

function styleOf(r: Rng, sectName: string | undefined, regionId: string | undefined, role: Person['role']): { style: Style; foreign?: keyof typeof FOREIGN } {
  const sf = SECT_FOREIGN.find(([k]) => sectName?.includes(k));
  if (sf && r.chance(sf[2])) return { style: 'foreign', foreign: sf[1] };
  if (!sectName && regionId && REGION_FOREIGN[regionId] && r.chance(REGION_FOREIGN[regionId][1])) return { style: 'foreign', foreign: REGION_FOREIGN[regionId][0] };
  if (has(sectName, BUDDHIST)) return { style: 'buddhist' };
  // 도가 문파는 장로·우두머리의 70%가 도호를 쓴다
  if (has(sectName, TAOIST) && (role === 'leader' || role === 'elder') && r.chance(0.7)) return { style: 'taoist' };
  if (CLAN_SURNAME.some(([k]) => sectName?.includes(k)) && r.chance(0.85)) return { style: 'clan' };
  return { style: 'plain' };
}

/** 이름 하나를 짓는다 */
export function personName(r: Rng, o: { sectId: string | null; role: Person['role']; gender: Gender; regionId?: string }): string {
  const sectName = o.sectId ? SECT[o.sectId]?.name : undefined;
  const { style, foreign } = styleOf(r, sectName, o.regionId, o.role);
  switch (style) {
    case 'foreign': {
      const f = FOREIGN[foreign!];
      const g = r.pick(o.gender === 'f' && f.f.length ? f.f : f.m);
      if (!f.surnames) return g;
      return foreign === 'japan' ? `${r.pick(f.surnames)} ${g}` : r.pick(f.surnames) + g;
    }
    case 'buddhist': {
      const [gen, nm] = o.gender === 'f' ? [NUN_GEN, NUN_NAME] : [MONK_GEN, MONK_NAME];
      const a = r.pick(gen);
      let b = r.pick(nm);
      while (b === a) b = r.pick(nm); // '정정' 같은 겹글자는 피한다
      return a + b;
    }
    case 'taoist':
      return r.pick(DAO_A) + r.pick(DAO_B) + (r.chance(0.6) ? '자' : '진인');
    case 'clan': {
      const sn = CLAN_SURNAME.find(([k]) => sectName!.includes(k))![1];
      return sn + given(r, o.gender);
    }
    default:
      return surname(r) + given(r, o.gender);
  }
}

/** 이미 쓰인 이름을 피해 짓는다 (몇 번 시도해도 겹치면 그대로) */
export function uniqueName(r: Rng, o: Parameters<typeof personName>[1], taken?: Set<string>): string {
  let n = personName(r, o);
  for (let i = 0; taken && taken.has(n) && i < 10; i++) n = personName(r, o);
  taken?.add(n);
  return n;
}

export const takenNames = (people: Record<string, Person>) => new Set(Object.values(people).map((p) => p.name));

// ───────── 별호 ─────────
/** 강호가 부르는 별호. 무공 계열·성향·문파 기풍·성별로 짓는다 */
export function makeAlias(r: Rng, p: Person, people?: Record<string, Person>): string {
  const taken = people ? new Set(Object.values(people).map((x) => x.alias).filter(Boolean)) : null;
  let a = rawAlias(r, p);
  for (let i = 0; taken?.has(a) && i < 8; i++) a = rawAlias(r, p);
  return a;
}

function rawAlias(r: Rng, p: Person): string {
  const sectName = p.sectId ? SECT[p.sectId]?.name : undefined;
  const female = p.gender === 'f';
  const evil = p.alignment <= -20;
  const atk = p.loadout.attack[0] ? ART[p.loadout.attack[0]] : null;
  const fam = atk?.family && ALIAS_TAIL[atk.family] ? atk.family : 'other';
  const tail = (): string => {
    if (has(sectName, BUDDHIST)) return r.pick(female ? ALIAS_ROLE_TAIL.nun : ALIAS_ROLE_TAIL.buddhist);
    if (has(sectName, TAOIST) && r.chance(0.5)) return r.pick(ALIAS_ROLE_TAIL.taoist);
    if (has(sectName, ['개방'])) return r.pick(ALIAS_ROLE_TAIL.beggar);
    if (female && r.chance(0.5)) return r.pick(ALIAS_ROLE_TAIL.female);
    return r.pick(ALIAS_TAIL[fam][evil ? 'evil' : 'good']);
  };
  const head = female && r.chance(0.6) ? r.pick(ALIAS_HEAD.female)
    : evil ? r.pick(ALIAS_HEAD.dark)
    : r.chance(0.25) ? r.pick(ALIAS_HEAD.neutral) : r.pick(ALIAS_HEAD.bright);
  return head + tail();
}

/** 별호가 있으면 「별호」 이름 */
export const nameWithAlias = (p: { name: string; alias?: string }) => (p.alias ? `「${p.alias}」 ${p.name}` : p.name);

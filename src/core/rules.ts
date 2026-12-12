// 기획서 '무공 경지', '능력치', '시간과 나이', '세부 결정 사항'의 수치
import sectsJson from '../data/sects.json';
import artsJson from '../data/arts.json';
import artsExtra from '../data/arts-extra.json';
import { LEADER_ARTS } from '../data/arts-leader';
import type { ArtData, Grade, Person, SectData, Stats, ArtTrait } from './types';

export const SECTS = sectsJson as SectData[];
/** 기획서 무공(arts.json) + 문파별 추가 무공(arts-extra.json, scripts/arts-extra/에서 만든다). 초식은 moves.ts가 따로 읽는다 */
export const ARTS = [...(artsJson as ArtData[]), ...(artsExtra as (ArtData & { moves?: unknown })[]).map(({ moves: _m, ...a }) => a as ArtData), ...LEADER_ARTS.map(({ moves: _m, ...a }) => a as ArtData)];
export const SECT = Object.fromEntries(SECTS.map((s) => [s.id, s])) as Record<string, SectData>;
export const ART = Object.fromEntries(ARTS.map((a) => [a.id, a])) as Record<string, ArtData>;
export const sectByName = (name: string) => SECTS.find((s) => s.name === name || s.name.replace(/\(.*\)/, '') === name);
/** 문파 우두머리의 호칭. 천마신교는 교주, 세가는 가주 식으로 문파마다 다르다 (없으면 장문인) */
export function leaderTitle(sectId: string | null | undefined): string {
  const sect = sectId ? SECT[sectId] : null;
  if (!sect) return '장문인';
  const name = sect.name.replace(/\(.*\)/, '');
  const fixed: Record<string, string> = {
    소림사: '방장', 전진교: '장교', 녹림: '총채주', 장강수로채: '총채주', 사도련: '련주', 천하표국: '총표두',
    금의위: '지휘사', 동창: '제독', 해외삼도: '도주', 수리도장: '관주', 청운검관: '관주',
  };
  if (fixed[name]) return fixed[name];
  if (sect.group === 'clan') return '가주';
  const suffix: [string, string][] = [['교', '교주'], ['방', '방주'], ['궁', '궁주'], ['곡', '곡주'], ['막', '막주'], ['각', '각주'], ['단', '단주'], ['대', '대주'], ['문', '문주']];
  return suffix.find(([s]) => name.endsWith(s))?.[1] ?? '장문인';
}
export const artsOfSect = (sectId: string) => ARTS.filter((a) => a.sectId === sectId);
/** NPC가 무작위로 익히는 무공 풀: 우두머리 전용 무공은 빼고 (우두머리에게는 따로 준다) */
export const commonArtsOfSect = (sectId: string) => artsOfSect(sectId).filter((a) => !a.leaderOnly);
/** 심법 칸에 둘 수 있는 무공인가 (천마강림 같은 변신 무공은 아니다) */
export const isMindSlot = (a: ArtData | undefined) => a?.family === 'mind' && !a.form;
export const MISC_ARTS = ARTS.filter((a) => a.grade === 'misc');

export const DAYS_PER_MONTH = 30;
export const START_AGE = 15;

export const REALMS = ['삼류', '이류', '일류', '절정', '초절정', '화경', '현경', '생사경', '등선'] as const;
export const STEPS = ['초입', '완숙', '극'] as const;
const DEMON_REALMS = ['입마', '마체', '마인', '마두', '마왕', '마황', '마존', '천마경', '마선'];
const BLOOD_REALMS = ['혈도', '혈귀', '혈마', '혈존', '혈신'];

export const realmIndex = (stage: number) => Math.floor((Math.max(1, stage) - 1) / 3); // 0~8
export const stepIndex = (stage: number) => (Math.max(1, stage) - 1) % 3;

/** 경지 이름. 천마신교·혈교는 고유 분류 */
export function realmName(stage: number, sectName?: string | null): string {
  const r = realmIndex(stage), s = stepIndex(stage);
  if (sectName === '천마신교') return `${DEMON_REALMS[r]} ${s + 1}성`;
  if (sectName === '혈교') {
    if (r === 8) return `혈신 ${s + 1}환`;
    const b = Math.floor(r / 2), ring = (r % 2) * 3 + s + 1;
    return `${BLOOD_REALMS[b]} ${ring}환`;
  }
  return `${REALMS[r]} ${STEPS[s]}`;
}

/** 능력치 상한 = 100 × 1.02^단계 */
export const statCap = (stage: number) => 100 * Math.pow(1.02, stage);
export const SPECIAL_MAX = 300;

/** 단계당 기본 수련 기간 (개월), 경지별 */
export const STAGE_MONTHS = [6, 12, 18, 24, 36, 48, 72, 96, 144];

/** 깨달음 확률 = (5% + 지식/20 %) × (1 − 0.08 × 경지 순번) */
export const enlightenChance = (int: number, stage: number) => Math.max(0.005, (0.05 + int / 2000) * (1 - 0.08 * realmIndex(stage + 1)));

/** 노화 경지 계수 */
export function agingCoef(stage: number) {
  const r = realmIndex(stage);
  return [1, 1, 1, 0.8, 0.6, 0.3, 0.15, 0.05, 0][r];
}

/** 수명 보너스: 화경 +20, 현경 +40, 생사경 +70, 등선 무한 */
export function lifespanBonus(stage: number) {
  const r = realmIndex(stage);
  return r >= 8 ? Infinity : [0, 0, 0, 0, 0, 20, 40, 70][r];
}

export const ageOf = (p: Person, month: number) => START_AGE + Math.floor((month - p.birthMonth) / 12);
export const effectiveLifespan = (p: Person) => p.lifespan + lifespanBonus(p.stage);

/** 극성 기준 위력을 숙련도로 깎는다: 입문 85% → 극성 100% */
export const masteryFactor = (m: number, mind = false) => (mind ? 0.9 + 0.1 * (m / 100) : 0.85 + 0.15 * (m / 100));

/** 숙련 단계 이름 */
export const masteryName = (m: number) => (m >= 100 ? '극성' : m >= 75 ? '대성' : m >= 50 ? '중성' : m >= 25 ? '소성' : '입문');

/** 등급 표시: 핵심이면서 위력 1.3 이상이면 핵심 상위 */
export function gradeLabel(a: ArtData) {
  if (a.grade === 'core' && a.power >= 1.3) return '핵심 상위';
  return { misc: '잡기', basic: '기본', core: '핵심', secret: '비전' }[a.grade];
}
export type Tier = 'misc' | 'basic' | 'core' | 'coreUp' | 'secret';
export const tierOf = (a: ArtData): Tier => (a.grade === 'core' && a.power >= 1.3 ? 'coreUp' : a.grade);

/** 극성까지 걸리는 개월 (지식 100 기준) */
export const MASTERY_MONTHS: Record<Tier, number> = { misc: 12, basic: 24, core: 48, coreUp: 60, secret: 84 };

/** 성별 친화: 남자는 양, 여자는 음 성질 무공을 빨리 익힌다 (숙련·심법 수련 배율) */
export const GENDER_NAMES = { m: '남', f: '여' } as const;
export function affinity(gender: 'm' | 'f', a: ArtData) {
  const good = gender === 'm' ? 'yang' : 'yin', bad = gender === 'm' ? 'yin' : 'yang';
  return a.natures.includes(good) ? 1.25 : a.natures.includes(bad) ? 0.85 : 1;
}

/** 경지가 받쳐줘야 극성: 비전은 절정부터 대성, 화경부터 극성. 핵심 상위는 절정부터 극성 */
export function masteryCap(a: ArtData, stage: number) {
  const r = realmIndex(stage);
  const t = tierOf(a);
  if (t === 'secret') return r >= 5 ? 100 : r >= 3 ? 75 : 50;
  if (t === 'coreUp') return r >= 3 ? 100 : 75;
  return 100;
}

/** 심법 생명력 패시브 (극성 기준) */
export const MIND_LIFE: Record<Tier, number> = { misc: 0.02, basic: 0.04, core: 0.08, coreUp: 0.1, secret: 0.14 };

export const gradeRank = (g: Grade) => ({ misc: 0, basic: 1, core: 2, secret: 3 })[g];

export const BODY: (keyof Stats)[] = ['con', 'str', 'agi'];
export const STAT_NAMES: Record<keyof Stats, string> = { con: '체력', str: '근력', agi: '민첩', int: '지식', qi: '내공', luck: '행운' };
export const SPECIAL_NAMES = { sense: '감각', intuition: '직감', aura: '기감', alert: '경계', bone: '강골' } as const;
export const FAMILY_NAMES = {
  mind: '심법', sword: '검법', spear: '창·봉', blade: '도법', fist: '권각', palm: '장·지', hidden: '암기', movement: '경공',
  formation: '진법', poison: '독공', medicine: '의술', craft: '기예',
} as const;
export const NATURE_NAMES = { yin: '음', yang: '양', righteous: '정', demonic: '마', buddhist: '불', taoist: '도', hard: '강', soft: '유' } as const;
/**
 * 무공 특성. 공격 특성은 그 무공으로 칠 때만, 심법·경공 특성은 장착하면 늘 적용된다.
 * 모두 대가가 있다(공격력 배수 atk가 1보다 작거나 명중이 떨어지는 식). 수치는 추정치: balance.test.ts·combat.test.ts로 확인.
 */
export const TRAITS: Record<ArtTrait, { name: string; desc: string; atk: number }> = {
  pierce: { name: '파갑', desc: '상대 호신(피해 감소)을 30% 꿰뚫는다. 위력 -7%', atk: 0.93 },
  bleed: { name: '출혈', desc: '맞히면 20% 확률로 상처를 남겨 상대 차례 두 번 동안 생명력 2.5%씩 깎는다. 위력 -8%', atk: 0.92 },
  drain: { name: '흡기', desc: '준 피해의 8%만큼 생명력을 되찾는다. 위력 -8%', atk: 0.92 },
  stagger: { name: '진탕', desc: '맞히면 20% 확률로 상대 행동을 늦춘다. 위력 -5%', atk: 0.95 },
  combo: { name: '연환', desc: '초식 뒤 18% 확률로 한 번 더 친다(위력 40%). 위력 -7%', atk: 0.93 },
  keen: { name: '예기', desc: '이 무공으로 칠 때 치명 확률 +10%p, 치명 피해 -15%p', atk: 1 },
  execute: { name: '절명', desc: '생명력 30% 이하인 상대에게 피해 1.3배. 위력 -7%', atk: 0.93 },
  breaker: { name: '파진', desc: '방어 자세·호신강기를 절반만 받는다. 위력 -7%', atk: 0.93 },
  sure: { name: '필중', desc: '명중 +8%p, 상대 회피 절반. 위력 -6%', atk: 0.94 },
  heavy: { name: '중수', desc: '위력 +8%, 명중 -8%p', atk: 1.08 },
  guard: { name: '호체', desc: '받는 피해 -5%, 속도 -2%', atk: 1 },
  regen: { name: '생생', desc: '내 차례마다 생명력 0.8% 회복, 최대 생명력 -5%', atk: 1 },
  insight: { name: '기감', desc: '치명 +4%p·회피 +2%p, 최대 생명력 -5%', atk: 1 },
  fury: { name: '폭주', desc: '모든 공격 위력 +6%, 받는 피해 +4%', atk: 1 },
  chain: { name: '연보', desc: '속도 +1%. 액션 전투에서 두 번 연달아 대시', atk: 1 },
  blink: { name: '잠영', desc: '치명 +3%p. 액션 전투에서 Shift로 적 등 뒤로', atk: 1 },
  leap: { name: '등공', desc: '회피 +2%p. 액션 전투에서 공중에서 한 번 더 뛴다', atk: 1 },
  glide: { name: '어풍', desc: '회피 +1.5%p. 액션 전투에서 활강, 달리기가 빠르다', atk: 1 },
};

export const ALIGN_NAMES = { orthodox: '정파', unorthodox: '사파', demonic: '마교', neutral: '정사지간', outland: '새외', imperial: '황실' } as const;

export const fmtMoney = (silver: number) => {
  const g = Math.floor(silver / 10), s = Math.floor(silver % 10);
  return g > 0 ? `${g.toLocaleString()} 금자${s ? ` ${s} 은자` : ''}` : `${s} 은자`;
};
export const fmtDate = (day: number, startYear: number) => {
  const m = Math.floor(day / DAYS_PER_MONTH);
  return `${startYear + Math.floor(m / 12)}년 ${(m % 12) + 1}월 ${(day % DAYS_PER_MONTH) + 1}일`;
};
export const monthOf = (day: number) => Math.floor(day / DAYS_PER_MONTH);

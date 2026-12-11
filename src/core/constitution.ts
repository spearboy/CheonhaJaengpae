// 체질: 타고난 몸. 일부는 '히든 체질'로, 처음에는 평범한 체질로 보이다가 조건을 채우면 드러난다.
// 효과는 드러나기 전에도 이미 몸에 작용한다 (본인이 모를 뿐).
import type { ArtData, Fighter, Player } from './types';

export interface Constitution {
  id: string;
  name: string;
  desc: string;
  weight: number;
  hidden?: boolean;
  /** 히든 체질이 드러나는 조건 (설명용) */
  reveal?: string;
}

export const CONSTITUTIONS: Constitution[] = [
  { id: 'none', name: '평범한 체질', desc: '특별한 것이 없다', weight: 40 },
  { id: 'diamond', name: '금강체', desc: '체력 +5, 노화가 5년 늦게 온다', weight: 7 },
  { id: 'innate', name: '선천진기', desc: '내공 +6', weight: 7 },
  { id: 'spirit', name: '영안(靈眼)', desc: '지식 +5, 감각 +20', weight: 7 },
  { id: 'lucky', name: '복성(福星)', desc: '행운 +8', weight: 5 },
  { id: 'yinyang', name: '음양조화체', desc: '상반 심법 습득 확률 +30%p (영구)', weight: 5 },
  { id: 'ironbone', name: '철골(鐵骨)', desc: '받는 피해 −8%. 싸움에 져서 입은 부상이 절반 기간에 낫는다', weight: 5 },
  { id: 'wind', name: '풍령체(風靈體)', desc: '전투 속도 +4%, 회피 +2%p', weight: 5 },
  { id: 'berserk', name: '광혈체(狂血體)', desc: '생명력 35% 이하에서 주는 피해 +20%. 대신 운기조식 회복이 절반', weight: 4 },
  { id: 'antidote', name: '백독불침(百毒不侵)', desc: '독에 걸리지 않는다. 운기조식 회복 ×1.5', weight: 4 },
  { id: 'heavenbone', name: '천골(天骨)', desc: '재능 최대 2.0. 수련이 매우 빠르다', weight: 3 },
  { id: 'nine_yin', name: '구음절맥', desc: '수명이 짧지만(−15년) 내공 성장 ×1.3', weight: 3 },
  { id: 'wisdom', name: '총명오성(聰明悟性)', desc: '경지의 벽을 넘는 깨달음 확률 ×1.5, 무공 숙련 속도 +25%', weight: 3 },
  { id: 'battleborn', name: '투골(鬪骨)', desc: '실전에서 자란다. 이길 때마다 숙련도 ×3, 경지 진척 +5%', weight: 3 },
  // ── 히든 체질: 굴릴 때는 '평범한 체질'로 보인다 ──
  { id: 'nine_yang', name: '구양신체(九陽神體)', desc: '전투에서 내 차례마다 생명력 1.5% 회복. 양(陽) 성질 심법 수련 ×1.25', weight: 1.2, hidden: true, reveal: '첫 경지 돌파 또는 20세' },
  { id: 'heavenly_demon', name: '천마지체(天魔之體)', desc: '마(魔) 성질 심법을 쓰면 모든 무공 위력 +15%, 그 심법 수련 ×1.3', weight: 1, hidden: true, reveal: '마공을 익히거나 25세' },
  { id: 'sword_heart', name: '검심통명(劍心通明)', desc: '검 무공 위력 +12%, 치명 +8%p, 검 무공 숙련 ×1.5', weight: 1, hidden: true, reveal: '검 무공을 들고 10번 이기거나 25세' },
  { id: 'myriad_poison', name: '만독지체(萬毒之體)', desc: '독에 걸리지 않고, 내 공격이 맞으면 15% 확률로 상대를 중독시킨다', weight: 1, hidden: true, reveal: '실전 5승 또는 22세' },
  { id: 'immortal_bone', name: '선골(仙骨)', desc: '수명 +30, 노화가 15년 늦게 온다. 깨달음 확률 ×1.2', weight: 0.8, hidden: true, reveal: '35세 (늙지 않는 몸을 깨닫는다)' },
];

export const CONSTITUTION: Record<string, Constitution> = Object.fromEntries(CONSTITUTIONS.map((c) => [c.id, c]));
const PLAIN = CONSTITUTIONS[0];

export const isHiddenConstitution = (id: string | null | undefined) => !!(id && CONSTITUTION[id]?.hidden);

/** 화면에 보이는 체질. 드러나지 않은 히든 체질은 평범한 체질로 보인다 */
export function constitutionView(p: { constitution: string | null; constitutionRevealed?: boolean }): (Constitution & { revealedHidden: boolean }) | null {
  const c = p.constitution ? CONSTITUTION[p.constitution] : null;
  if (!c) return null;
  if (c.hidden && !p.constitutionRevealed) return { ...PLAIN, revealedHidden: false };
  return { ...c, revealedHidden: !!c.hidden };
}

/** 체질 확인 (전투·수련에서 쓴다). NPC는 체질이 없다 */
export const hasCon = (f: Pick<Fighter, 'constitution'>, id: string) => f.constitution === id;

export const poisonImmune = (f: Pick<Fighter, 'constitution'>) => f.constitution === 'antidote' || f.constitution === 'myriad_poison';

/** 심법 수련(경지 진척) 배율 */
export function mindTrainMult(p: Pick<Fighter, 'constitution'>, mindArt: ArtData | null): number {
  let m = 1;
  if (p.constitution === 'nine_yin') m *= 1.3;
  if (mindArt && p.constitution === 'nine_yang' && mindArt.natures.includes('yang')) m *= 1.25;
  if (mindArt && p.constitution === 'heavenly_demon' && mindArt.natures.includes('demonic')) m *= 1.3;
  return m;
}

/** 경지 문턱 깨달음 확률 배율 */
export function enlightenMult(p: Pick<Fighter, 'constitution'>): number {
  return p.constitution === 'wisdom' ? 1.5 : p.constitution === 'immortal_bone' ? 1.2 : 1;
}

/** 무공 숙련 속도 배율 */
export function masteryMult(p: Pick<Fighter, 'constitution'>, art: ArtData): number {
  let m = 1;
  if (p.constitution === 'wisdom') m *= 1.25;
  if (p.constitution === 'sword_heart' && art.family === 'sword') m *= 1.5;
  return m;
}

/** 히든 체질이 드러날 때가 되었는지. 드러나면 알림 문구를 돌려준다 */
export function revealCheck(p: Player, age: number, arts: (id: string) => ArtData | undefined): string | null {
  const c = p.constitution ? CONSTITUTION[p.constitution] : null;
  if (!c?.hidden || p.constitutionRevealed) return null;
  const equipped = [p.loadout.attack[0], p.loadout.attack[1]].map((id) => (id ? arts(id) : undefined));
  const ok = {
    nine_yang: p.stage >= 4 || age >= 20,
    heavenly_demon: p.arts.some((k) => arts(k.artId)?.natures.includes('demonic')) || age >= 25,
    sword_heart: (p.combatsWon >= 10 && equipped.some((a) => a?.family === 'sword')) || age >= 25,
    myriad_poison: p.combatsWon >= 5 || age >= 22,
    immortal_bone: age >= 35,
  }[c.id];
  if (!ok) return null;
  p.constitutionRevealed = true;
  return REVEAL_TEXT[c.id] ?? `몸속에 잠들어 있던 ${c.name}이(가) 깨어났다.`;
}

const REVEAL_TEXT: Record<string, string> = {
  nine_yang: '단전에서 불덩이 같은 양기가 솟구쳐 온몸을 돌았다. 천하에 몇 없는 구양신체(九陽神體)였다!',
  heavenly_demon: '마기가 몸에 닿자 거부하기는커녕 물처럼 스며들었다. 천마지체(天魔之體). 마도의 전설이 말하던 몸이다.',
  sword_heart: '검을 쥔 손과 마음이 하나로 이어졌다. 검의 길이 훤히 보인다. 검심통명(劍心通明)!',
  myriad_poison: '상대의 독기가 몸에 들어오자마자 녹아 사라졌다. 오히려 내 기혈에 독기가 서린다. 만독지체(萬毒之體)였다.',
  immortal_bone: '동년배들이 늙어 가는데 거울 속 얼굴은 그대로다. 신선의 뼈, 선골(仙骨)을 타고났다.',
};

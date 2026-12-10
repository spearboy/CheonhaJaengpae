// 기획서 '병기' 탭
import type { Family } from '../core/types';

export type WeaponKind = 'sword' | 'dualsword' | 'greatsword' | 'blade' | 'glaive' | 'spear' | 'staff' | 'tonfa' | 'dagger' | 'gauntlet' | 'fan' | 'whip' | 'shield';

export interface WeaponType {
  kind: WeaponKind;
  name: string;
  fits: Family[];
  atk: number; // 공격 배율 (방패는 0)
  speed: number;
  crit?: number; // 치명 확률 +%p
  critDmg?: number; // 치명 피해 +%p
  evade?: number; // 회피 +%p
  dmgTaken?: number; // 받는 피해 감소율 (0.04 = −4%)
  twoHanded?: boolean;
  desc: string;
}

export const WEAPON_TYPES: Record<WeaponKind, WeaponType> = {
  sword: { kind: 'sword', name: '검', fits: ['sword'], atk: 1.02, speed: 1.0, crit: 3, desc: '균형' },
  dualsword: { kind: 'dualsword', name: '쌍검', fits: ['sword'], atk: 0.91, speed: 1.12, crit: 2, twoHanded: true, desc: '가볍고 빠름' },
  greatsword: { kind: 'greatsword', name: '양손검', fits: ['sword', 'blade'], atk: 1.2, speed: 0.86, critDmg: 10, twoHanded: true, desc: '무겁고 강함' },
  blade: { kind: 'blade', name: '도', fits: ['blade'], atk: 1.04, speed: 0.98, critDmg: 10, desc: '베기' },
  glaive: { kind: 'glaive', name: '대도', fits: ['blade'], atk: 1.22, speed: 0.85, critDmg: 5, twoHanded: true, desc: '언월도류' },
  spear: { kind: 'spear', name: '창', fits: ['spear'], atk: 1.01, speed: 1.0, evade: 3, desc: '거리를 둔다' },
  staff: { kind: 'staff', name: '봉', fits: ['spear'], atk: 0.95, speed: 1.04, dmgTaken: 0.04, twoHanded: true, desc: '공방 겸용' },
  tonfa: { kind: 'tonfa', name: '톤파(괴)', fits: ['fist'], atk: 0.92, speed: 1.05, dmgTaken: 0.05, twoHanded: true, desc: '막으며 친다' },
  dagger: { kind: 'dagger', name: '단도', fits: ['hidden', 'sword'], atk: 0.9, speed: 1.1, crit: 6, critDmg: 15, desc: '급소 찌르기' },
  gauntlet: { kind: 'gauntlet', name: '권갑', fits: ['fist', 'palm'], atk: 1.04, speed: 1.0, twoHanded: true, desc: '맨손 무공의 병기' },
  fan: { kind: 'fan', name: '철선', fits: ['palm', 'craft', 'formation'], atk: 0.92, speed: 1.02, crit: 3, evade: 5, desc: '막고 흘린다' },
  whip: { kind: 'whip', name: '편(채찍)', fits: ['spear', 'craft'], atk: 0.96, speed: 1.04, evade: 3, desc: '휘감는다' },
  shield: { kind: 'shield', name: '방패', fits: [], atk: 0, speed: 0.95, dmgTaken: 0.06, desc: '막는다' },
};

export type WeaponGrade = 0 | 1 | 2 | 3 | 4;
export const GRADE_NAMES = ['범철', '정련', '명품', '신병이기', '전설'] as const;
export const GRADE_MULT = [1.0, 1.03, 1.06, 1.1, 1.14];
/** 은자 기준 가격. 1 금자 = 10 은자 */
export const GRADE_PRICE = [15, 150, 1000, 6000, 0];

export type LegendEffect =
  | { type: 'ruyi' } | { type: 'lifesteal'; pct: number; roarChance: number } | { type: 'demonsword' }
  | { type: 'ignoreDef'; pct: number; critDmg: number } | { type: 'burn' } | { type: 'execute'; crit: number; mult: number }
  | { type: 'reflect'; dmgTaken: number; pct: number } | { type: 'ignoreRealm'; atk: number } | { type: 'counter'; evade: number }
  | { type: 'double'; chance: number; power: number; ignoreEvade?: boolean } | { type: 'awe' } | { type: 'paralyze'; chance: number }
  | { type: 'wisdom' } | { type: 'parry'; chance: number };

export interface Legend {
  id: string;
  name: string;
  kind: WeaponKind;
  lore: string;
  effect: LegendEffect;
  effectText: string;
  reqStage: number; // 요구 내부 단계 (해당 경지 초입)
  howTo: string;
  fourSymbol?: 'east' | 'south' | 'west' | 'north';
}

// 경지 초입 단계: 초절정 13, 화경 16, 현경 19, 생사경 22
export const LEGENDS: Legend[] = [
  { id: 'ruyi', name: '여의(如意)', kind: 'staff', lore: '무게와 크기, 길이를 마음대로 바꾸는 병기', effect: { type: 'ruyi' }, effectText: '봉·도·검 무공 모두에 맞는다. 행동 속도 +4%, 공격의 22%가 거대화되어 피해 ×1.5', reqStage: 19, howTo: '바다 밑 수부의 전설을 따라간다. 시련은 내공으로 무게를 견디는 시험' },
  { id: 'azure', name: '청룡검(靑龍劍)', kind: 'sword', lore: '사방신의 수장 청룡의 이빨로 만들었다는 검', effect: { type: 'lifesteal', pct: 0.08, roarChance: 0.2 }, effectText: '준 피해의 8% 흡수. 적중 시 20% 확률로 상대 행동 게이지 −30%', reqStage: 19, howTo: "사신 단서 '동'. 청룡 사당의 수호자(생사경)를 이긴다", fourSymbol: 'east' },
  { id: 'heavendemon', name: '천마검(天魔劍)', kind: 'sword', lore: '천마신교의 영물로 불리는 신수의 정수가 깃든 검', effect: { type: 'demonsword' }, effectText: '마공 전용. 공격력 +8%, 상대 생명력 30% 이하에서 피해 ×1.2', reqStage: 16, howTo: '천마신교 교주 계승, 또는 천마대전에서 천마를 쓰러뜨리면 확정' },
  { id: 'breaksky', name: '파천권갑(破天拳甲)', kind: 'gauntlet', lore: '하늘을 부술 만한 파괴력을 지닌 권갑', effect: { type: 'ignoreDef', pct: 0.35, critDmg: 40 }, effectText: '상대 피해 감소의 35% 무시, 치명 피해 +40%p', reqStage: 19, howTo: '새외 고대 권사의 무덤. 병기 없이 맨손으로만 시련을 통과해야 한다' },
  { id: 'vermilion', name: '염왕의창(炎王)', kind: 'spear', lore: '적중한 대상에게 주작의 불꽃을 피워 태우는 창', effect: { type: 'burn' }, effectText: '적중마다 화상 중첩(최대 3). 상대가 행동할 때마다 중첩당 공격력 6% 피해', reqStage: 16, howTo: "사신 단서 '남'. 남만의 불타는 산", fourSymbol: 'south' },
  { id: 'whitetiger', name: '백호참마도(白虎斬魔刀)', kind: 'blade', lore: '서방 백호의 발톱을 벼린 도', effect: { type: 'execute', crit: 12, mult: 1.4 }, effectText: '치명 +12%p, 상대 생명력 30% 이하에서 피해 ×1.4', reqStage: 16, howTo: "사신 단서 '서'. 서장의 설산", fourSymbol: 'west' },
  { id: 'blacktortoise', name: '현무순(玄武楯)', kind: 'shield', lore: '북방 현무의 등껍질로 만든 방패', effect: { type: 'reflect', dmgTaken: 0.05, pct: 0.06 }, effectText: '받는 피해 추가 −5%, 받은 피해의 6% 반사', reqStage: 16, howTo: "사신 단서 '북'. 북해의 빙하 아래", fourSymbol: 'north' },
  { id: 'yellowdragon', name: '황룡언월도(黃龍偃月刀)', kind: 'glaive', lore: '사신을 거느리는 중앙 황룡의 기운이 서린 도', effect: { type: 'ignoreRealm', atk: 0.08 }, effectText: '상대 경지가 높아도 경지 보정을 받지 않는다. 공격력 +8%', reqStage: 22, howTo: '사신 병기 중 둘 이상을 보았거나 가진 자에게만 단서가 열린다. 황하 기슭의 황룡 사당' },
  { id: 'ghostshadow', name: '귀영비수(鬼影匕首)', kind: 'dagger', lore: '그림자 속에서만 보인다는 비수', effect: { type: 'counter', evade: 8 }, effectText: '회피 +8%p, 회피에 성공하면 위력 60%로 반격', reqStage: 13, howTo: '살수 집단을 궤멸시키거나, 들어가서 최고 살수 자리를 잇는다' },
  { id: 'ganjiang', name: '간장막야(干將莫邪)', kind: 'dualsword', lore: '부부 대장장이의 이름을 딴 자웅 쌍검', effect: { type: 'double', chance: 0.25, power: 0.6 }, effectText: '공격 후 25% 확률로 연격(위력 60%)', reqStage: 16, howTo: '명장 대장간을 잇는 연쇄 의뢰. 두 자루를 따로 찾아야 한다' },
  { id: 'taia', name: '태아검(泰阿劍)', kind: 'greatsword', lore: '위엄의 검으로 전해지는 고대 명검', effect: { type: 'awe' }, effectText: '위압: 상대 감각·기감 −80, 공격력 +4%', reqStage: 19, howTo: '황실 보고. 황실 소속 공훈 또는 관무 충돌 이벤트 해결' },
  { id: 'thunder', name: '뇌정쌍괴(雷霆雙拐)', kind: 'tonfa', lore: '벼락을 품은 한 쌍의 괴', effect: { type: 'paralyze', chance: 0.15 }, effectText: '적중 시 15% 확률로 마비: 상대 행동 게이지 0', reqStage: 13, howTo: '뇌우가 그치지 않는 산의 은거 고수. 기연으로 얻을 확률이 가장 높다' },
  { id: 'heavenfan', name: '천기선(天機扇)', kind: 'fan', lore: '천기를 읽는 군사의 부채', effect: { type: 'wisdom' }, effectText: '지식 ÷ 20만큼 치명·회피 +%p, 공격력 +5%', reqStage: 13, howTo: '군사 가문의 시험. 지식 200 이상이어야 시험을 받는다' },
  { id: 'goldwhip', name: '금사연환편(金絲連環鞭)', kind: 'whip', lore: '금실로 엮은 채찍', effect: { type: 'double', chance: 0.15, power: 0.5, ignoreEvade: true }, effectText: '상대 회피 무시, 15% 확률로 연격(위력 50%)', reqStage: 13, howTo: '비급 쟁탈전의 희귀 보상' },
  { id: 'taiqing', name: '태청검(太淸劍)', kind: 'sword', lore: '도가 삼청 중 태청의 이름을 받은 검', effect: { type: 'parry', chance: 0.2 }, effectText: '맞을 때 20% 확률로 흘려 피해를 절반으로', reqStage: 19, howTo: '도가 계열 문파의 문파 명성 최상위, 또는 도관의 시련' },
];
export const LEGEND = Object.fromEntries(LEGENDS.map((l) => [l.id, l])) as Record<string, Legend>;

/** 무공 계열 → 기본 병기 */
export const FAMILY_WEAPON: Partial<Record<Family, WeaponKind>> = {
  sword: 'sword', blade: 'blade', spear: 'spear', fist: 'gauntlet', palm: 'gauntlet', hidden: 'dagger', craft: 'fan', formation: 'fan',
};

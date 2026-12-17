import type { WeaponGrade, WeaponKind } from '../data/weapons';

export type Align = 'orthodox' | 'unorthodox' | 'demonic' | 'neutral' | 'outland' | 'imperial';
export type SectGroup = 'ninesects' | 'orthodox' | 'clan' | 'unorthodox' | 'demonic' | 'neutral' | 'outland' | 'imperial';
export type Grade = 'misc' | 'basic' | 'core' | 'secret';
export type Family = 'mind' | 'sword' | 'spear' | 'blade' | 'fist' | 'palm' | 'hidden' | 'movement' | 'formation' | 'poison' | 'medicine' | 'craft';
export type Nature = 'yin' | 'yang' | 'righteous' | 'demonic' | 'buddhist' | 'taoist' | 'hard' | 'soft';
export type StatKey = 'con' | 'str' | 'agi' | 'int' | 'qi' | 'luck';
export type SpecialKey = 'sense' | 'intuition' | 'aura' | 'alert' | 'bone';

export interface SectData {
  id: string;
  name: string;
  align: Align;
  group: SectGroup;
  desc: string;
  intro: string;
  fits: string;
  title: string;
}

export interface ArtData {
  id: string;
  name: string;
  sectId: string | null;
  grade: Grade;
  family: Family;
  natures: Nature[];
  power: number; // 공격 무공: 위력, 심법: 내공 성장 배율
  main: StatKey;
  sub: StatKey;
  desc: string;
  where?: string;
  /** 무공 고유 특성 (선택). 효과는 rules.ts TRAITS, 계산은 combat.ts */
  trait?: ArtTrait;
  /** 문파 우두머리만 전수받는다 (src/data/arts-leader.ts) */
  leaderOnly?: boolean;
  /** 먼저 익혀야 하는 무공 id */
  requires?: string;
  /** 칸에 두지 않고 전투 중 한 번 쓰는 변신 무공 (천마강림). 심법 칸 목록에는 나오지 않는다 */
  form?: 'avatar';
}

/** 공격 무공 특성 / 심법 특성 / 경공 특성 */
export type AttackTrait = 'pierce' | 'bleed' | 'drain' | 'stagger' | 'combo' | 'keen' | 'execute' | 'breaker' | 'sure' | 'heavy';
export type MindTrait = 'guard' | 'regen' | 'insight' | 'fury';
export type MoveTrait = 'chain' | 'blink' | 'leap' | 'glide';
export type ArtTrait = AttackTrait | MindTrait | MoveTrait;

export type Stats = Record<StatKey, number>;
export type Special = Record<SpecialKey, number>;

export interface KnownArt {
  artId: string;
  mastery: number; // 0~100
}

export interface Weapon {
  uid: string;
  kind: WeaponKind;
  grade: WeaponGrade;
  legendId?: string;
  fromSectId?: string; // 문파 하사품 (파문 시 몰수)
  name?: string;
}

export type CondWhen = 'hp30' | 'hp50' | 'foeHp30' | 'start';
export type CondDo = 'slot2' | 'guard' | 'recover' | 'allout';
export interface Condition {
  when: CondWhen;
  act: CondDo;
}

export interface Loadout {
  attack: [string | null, string | null];
  move: string | null;
  mind: string | null;
  conds: Condition[]; // 최대 3
}

/** 전투에 들어가는 모든 인물(플레이어, NPC) 공통 */
export interface Fighter {
  id: string;
  name: string;
  stage: number; // 내부 단계 1~27
  stats: Stats;
  special: Special;
  arts: KnownArt[];
  loadout: Loadout;
  weapon: Weapon | null;
  shield: Weapon | null;
  /** 체질 (플레이어만. src/core/constitution.ts) */
  constitution?: string | null;
}

export type Talent = 1 | 1.2 | 1.5 | 2;

export interface Person extends Fighter {
  sectId: string | null;
  role: 'leader' | 'elder' | 'disciple' | 'wanderer' | 'ascended' | 'hidden' | 'origin' | 'guardian' | 'beast';
  birthMonth: number; // 절대 개월 (세계 시작 = 0)
  lifespan: number; // 수명 (세)
  talent: Talent;
  alignment: number; // −100(사) ~ +100(정)
  fame: number; // 강호 명성 0~10000
  alive: boolean;
  deathMonth?: number;
  wins: number;
  losses: number;
  title?: string;
  injuryUntil?: number; // 절대 개월
  agingShift: number; // 노화 시작 나이 보정
  peakLock?: number; // 등선 시 멈춘 나이
  peakBody?: [number, number, number]; // 노화 직전 몸 능력치
  /** 성별 (예전 저장에는 없음: 남자로 본다) */
  gender?: 'm' | 'f';
  /** 강호가 부르는 별호 (이름난 인물만) */
  alias?: string;
}

export type Tag =
  | 'kill_civilian' | 'kill_samesect' | 'kill_orthodox' | 'kill_evil' | 'loot' | 'loot_assist' | 'relief' | 'contract_keep' | 'contract_break'
  | 'chivalry' | 'betray' | 'mediate' | 'disobey' | 'gov_help' | 'gov_inform' | 'treason' | 'info_sell' | 'info_leak' | 'false_info'
  | 'duel' | 'poison' | 'demonic_art' | 'sorcery' | 'training' | 'cult_expand' | 'ritual' | 'doctrine_leak' | 'expand_power' | 'trade'
  | 'apostasy' | 'protect_home' | 'hunt_orthodox';

export interface Expulsion {
  sectId: string;
  month: number;
  tag: Tag;
  count: number;
  permanent: boolean;
}

export interface Membership {
  sectId: string;
  joinedMonth: number;
  sectFame: number; // 문파 명성 0~1000
  learnedCore: boolean;
  tags: Partial<Record<Tag, number>>; // 이 문파 소속 중 누적
  warnings: number; // 경고 단계 (0 없음, 1 경고, 2 근신)
  missionMonth: number; // 다음 문파 임무가 내려오는 달
  missionRefused: number;
  rank: number; // 0 제자, 1 핵심 제자, 2 장로급, 3 장문인
}

export interface QuestChoice {
  text: string;
  tags: Partial<Record<Tag, number>>;
  align: number;
  fight?: boolean;
  lethal?: boolean; // 생사결
  twist?: boolean; // 반전 확인
  reward: number; // 보상 배율
  check?: 'int' | 'agi' | 'luck';
  /** 싸우기 전에 이미 정한 처분 (이기면 창 없이 적용) */
  fate?: import('./aftermath').Fate;
}

export type QuestType = 'subdue' | 'escort' | 'relief' | 'intel' | 'bounty' | 'duel' | 'explore' | 'mediate' | 'contract' | 'cult' | 'mission' | 'event' | 'rejoin' | 'legend' | 'affair';

export interface Quest {
  id: string;
  type: QuestType;
  title: string;
  text: string;
  regionId: string;
  client: string;
  target: string;
  enemyStage: number;
  enemyFamily: Family;
  enemySectId: string | null;
  enemyKind: 'civilian' | 'orthodox' | 'evil' | 'samesect' | 'beast';
  deadline: number; // 절대 일
  silver: number;
  fame: number;
  days: number; // 소요 일수
  choices: QuestChoice[];
  eventId?: string;
  legendId?: string;
  /** 우두머리 전용 문파 대사 종류 (actions/affairs.ts) */
  affair?: string;
  /** 대사가 가리키는 인물·문파 id */
  affairTarget?: string;
  /** 지역 패자 문파가 직접 청한 부탁 (power.ts): 이루면 그 문파와 가까워진다 */
  patronId?: string;
  enemy?: Person; // 정해진 상대 (수동 전투용)
  /** 상대가 세상 인물이면 그 id (questEnemy가 세상 인물 그대로를 쓴다) */
  enemyId?: string;
  bracket?: Person[]; // 무림대회 예선·준결승·결승 상대
  /** 다대일: 상대 수(2~5). 있으면 싸움이 다대일이 된다 (첫째가 우두머리 = enemy) */
  hordeSize?: number;
  hordeKind?: 'bandits' | 'ambush' | 'wolves' | 'siege';
  horde?: Person[]; // 한 번 정한 무리 (수동 전투와 같게)
}

export interface ActiveEvent {
  id: string; // 이벤트 정의 id
  uid: string;
  startMonth: number;
  endMonth: number;
  regionId?: string;
  sides?: [string, string];
  joined?: string; // 플레이어가 고른 편/역할
  resolvedPeacefully?: boolean;
  data?: Record<string, string | number>;
}

export interface ChronicleEntry {
  month: number;
  text: string;
  major?: boolean;
  player?: boolean;
}

export interface SectState {
  leaderId: string | null;
  fame: number; // 세력 위상
  destroyed: boolean;
  regionId: string | null;
  relation: number; // 플레이어와의 관계 (−100~100)
  /** 이 문파가 받아주지 않는 파문 사유 */
  vassalOf?: string; // 복속시킨 세력: 'player'(플레이어) 또는 'sect:문파id'(후속 세계에서 원본 인물의 문파)
  /** 문도 규모 배율 (없으면 1). 후속 세계에서 명맥만 남은 문파가 작게 시작해 해마다 회복한다 */
  scale?: number;
  /**
   * 공성전으로 정복된 결과 (src/core/conquest.ts). 정복한 쪽을 인물이 아닌 문파 id로 남겨,
   * 정복한 우두머리가 죽거나 물러나도, 후속 세계로 넘어가도 누가 이 땅을 쥐었는지 이어진다.
   */
  conquest?: Conquest;
}

/** 정복 뒤 처리: 복속(우두머리를 살려 두고 휘하로) · 흡수(문도를 내 문파로) · 봉문(문을 닫게 함) */
export type ConquestHow = 'vassal' | 'absorb' | 'seal';
export interface Conquest {
  how: ConquestHow;
  /** 정복한 문파 id */
  by: string;
  /** 정복한 우두머리의 이름 (기록용) */
  byName: string;
  /** 절대 개월 */
  month: number;
  /** 흡수할 때 그 문파의 제 힘 (지역 패자를 가릴 때 흡수한 쪽 몫으로 쓴다) */
  power?: number;
}

export interface World {
  seed: number;
  rng: number;
  day: number; // 절대 일 (30일 = 1개월)
  startYear: number;
  people: Record<string, Person>;
  sects: Record<string, SectState>;
  top10: string[];
  tension: number;
  events: ActiveEvent[];
  lastMajorEnd: number; // 대형 이벤트가 끝난 달
  peacefulEnds: number; // 정사대전·마교 침공을 싸움 없이 끝낸 횟수
  wars: number; // 진행 중 문파 간 전쟁 수
  chronicle: ChronicleEntry[];
  legendOwner: Record<string, string | null>; // 전설 id → 인물 id (없으면 행방불명)
  boards: Record<string, { month: number; quests: Quest[] }>;
  ascendedSpawned: boolean;
  wanderingRegion: string;
  origin?: OriginInfo; // 후속 세계일 때 원본 정보
  nextId: number;
}

export interface OriginInfo {
  hallId: string;
  name: string;
  personId: string;
  endings: EndingId[];
  history: string[];
}

export type EndingId = 'unify' | 'strongest' | 'peace' | 'hero' | 'villain' | 'retire' | 'natural' | 'violent';

export interface Item {
  id: string; // 아이템 정의 id
  count: number;
}

/** 우두머리 자리가 비었거나 물려받을 때 플레이어에게 오는 제안 */
export interface SuccessionOffer {
  sectId: string;
  /** heir: 내가 후계로 추대·지명됨 (수락/거절), rival: 다른 장로가 자리를 이음 (따름/힘으로 제압) */
  kind: 'heir' | 'rival';
  reason: 'death' | 'abdicate';
  prevId: string | null; // 전임 우두머리
  rivalId: string | null; // 내가 아니면 자리를 이을 장로
}

export interface Player extends Person {
  regionId: string;
  succession?: SuccessionOffer | null;
  /** 이동 중 만난 조우 (고를 때까지 시간이 멈춘다) */
  encounter?: import('./encounters').PendingEncounter | null;
  /** 이긴 뒤 상대를 어떻게 대할지 고르는 중 (고를 때까지 시간이 멈춘다) */
  aftermath?: import('./aftermath').PendingAftermath | null;
  /** 처분이 남긴 원한·은혜: 나중에 길에서 찾아온다 */
  marks?: import('./aftermath').FoeMark[];
  /** 이 달까지는 살아 있는 우두머리가 다시 후계 지명을 하지 않는다 (거절한 뒤) */
  successionCooldown?: number;
  /** 마지막으로 알린 막 (core/act.ts). 막이 오르면 한 번 알린다 */
  actSeen?: number;
  silver: number; // 은자
  membership: Membership | null;
  pastSects: string[]; // 하산·파문한 문파
  descents: number; // 하산 횟수
  expulsions: Expulsion[];
  rejoinCount: Record<string, number>;
  tagTotals: Partial<Record<Tag, number>>;
  confiscated: Record<string, KnownArt[]>; // 문파 id → 몰수된 무공 (숙련도 기록 유지)
  inventory: Weapon[];
  items: Item[];
  titles: string[];
  mainTitle: string | null;
  nickname: string | null;
  endings: EndingId[];
  origin: 'commoner' | 'clan' | 'orphan' | 'merchant';
  gender: 'm' | 'f'; // 남자는 양(陽), 여자는 음(陰) 성질 무공과 잘 맞는다
  constitution: string | null;
  /** 히든 체질이 드러났는지 (없으면 아직) */
  constitutionRevealed?: boolean;
  activeQuests: Quest[];
  travel: { to: string; arriveDay: number; path: string[]; fromDay: number } | null;
  busyUntilDay: number; // 수련·회복 등으로 묶인 날
  busyLabel: string;
  seclusion: { untilMonth: number } | null;
  trainingFocus: 'body' | 'inner' | 'agility' | 'mastery' | 'study';
  masteryTarget: string | null;
  enlightenProgress: number; // 현재 단계 수련 진행도 0~1
  breakthroughReady: boolean;
  /** 능력치 화면에서 마지막으로 본 큰 경지(0~8). 이보다 높으면 다음에 능력치를 열 때 벽이 깨지는 연출을 한 번 보여 준다 */
  seenRealm?: number;
  masterId: string | null;
  rivalIds: string[];
  legendClues: Record<string, number>; // 전설 id → 단서 수 (0~3)
  legendHeard: string[];
  legendsSeen: string[];
  tower: { best: number; bestDays: number | null };
  generation: 1 | 2; // 원본=1, 후속 세계=2
  originWorldName?: string;
  retired: boolean;
  deathCause?: string;
  combatsWon: number;
  sectsVisited: string[];
  ngPlus: number; // 회차
  beatStrongest: string[]; // 최강자를 이긴 문파 id
  secretFound: string[]; // 기연으로 찾은 숨은 세력 id
  hallId?: string; // 명예의 전당에 등록된 기록 id
  sequelOf?: string; // 후속 세계라면 원본 전당 기록 id
}

export interface Notice {
  id: number;
  title: string;
  body: string;
  kind: 'info' | 'warn' | 'event' | 'good' | 'bad';
  pause: boolean;
}

export interface GameState {
  version: number;
  slot: number;
  player: Player;
  world: World;
  notices: Notice[];
  log: { month: number; text: string }[];
  settings: { speed: number; paused: boolean; autosave?: boolean; battleMode?: 'manual' | 'auto' | 'action'; autoWeak?: boolean }; // 전투 기본: 수동(기본값) 또는 자동
  playMs: number;
  lastBattle?: { title: string; out: import('./game').FightOutcome } | null;
  guide?: { done: import('./guide').GuideStepId[]; hidden: boolean; startDay: number }; // 첫 플레이 가이드 (옛 저장에는 없다)
}

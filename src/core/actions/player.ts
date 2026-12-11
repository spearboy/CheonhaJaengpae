import { zeroSpecial } from '../people';
import { type Rng } from '../rng';
import { type Player } from '../types';

export const PLAYER_ID = 'player';

// ───────── 체질·출신 ─────────
export const CONSTITUTIONS: { id: string; name: string; desc: string; weight: number }[] = [
  { id: 'none', name: '평범한 체질', desc: '특별한 것이 없다', weight: 60 },
  { id: 'yinyang', name: '음양조화체', desc: '상반 심법 습득 확률 +30%p (영구)', weight: 6 },
  { id: 'heavenbone', name: '천골(天骨)', desc: '재능 최대 2.0. 수련이 매우 빠르다', weight: 4 },
  { id: 'diamond', name: '금강체', desc: '체력 +5, 노화가 5년 늦게 온다', weight: 8 },
  { id: 'innate', name: '선천진기', desc: '내공 +6', weight: 8 },
  { id: 'spirit', name: '영안(靈眼)', desc: '지식 +5, 감각 +20', weight: 8 },
  { id: 'nine_yin', name: '구음절맥', desc: '수명이 짧지만(−15년) 내공 성장 ×1.3', weight: 3 },
  { id: 'lucky', name: '복성(福星)', desc: '행운 +8', weight: 6 },
];
export const ORIGINS = {
  commoner: { name: '평민', desc: '평범한 농가 출신. 능력치 8~12, 은자 20', silver: 20 },
  clan: { name: '무가 출신', desc: '이름 있는 무가의 방계. 능력치 10~15, 은자 200', silver: 200 },
  orphan: { name: '고아', desc: '저잣거리에서 자랐다. 능력치 5~12, 행운 +5', silver: 0 },
  merchant: { name: '상인 집안', desc: '셈이 밝다. 지식 +4, 은자 600', silver: 600 },
} as const;

export const ITEMS: Record<string, { name: string; desc: string; price: number }> = {
  salve: { name: '금창약', desc: '외상 회복 기간을 절반으로', price: 30 },
  qipill: { name: '선단', desc: '내공 1년치. 상반 심법 판정 +10%p(1회)', price: 800 },
  greatpill: { name: '대환단', desc: '내공 10년치', price: 0 },
  map: { name: '낡은 지도', desc: '전설 병기의 단서', price: 0 },
  dart: { name: '비표', desc: '전투 중 던지는 암기. 민첩 비례 피해, 명중 90%', price: 5 },
  poison: { name: '독분', desc: '전투 중 상대를 중독시킨다 (3회 생명력 6%). 쓰면 독 사용으로 기록된다', price: 40 },
};

export function rollConstitution(r: Rng) {
  return r.weighted(CONSTITUTIONS.map((c) => [c.id, c.weight] as const));
}

export function createPlayer(r: Rng, opts: { name: string; origin: Player['origin']; constitution: string; regionId: string; month: number; generation?: 1 | 2 }): Player {
  const o = opts.origin;
  const lo = o === 'clan' ? 10 : o === 'orphan' ? 5 : 8, hi = o === 'clan' ? 15 : 12;
  const st = () => r.int(lo, hi);
  const stats = { con: st(), str: st(), agi: st(), int: st() + (o === 'merchant' ? 4 : 0), qi: st(), luck: r.int(5, 15) + (o === 'orphan' ? 5 : 0) };
  const special = zeroSpecial();
  let talent: Player['talent'] = r.weighted([[1, 55], [1.2, 30], [1.5, 15]] as const);
  let lifespan = r.int(60, 80), agingShift = 0;
  const c = opts.constitution;
  if (c === 'heavenbone') talent = 2;
  if (c === 'diamond') { stats.con += 5; agingShift += 5; }
  if (c === 'innate') stats.qi += 6;
  if (c === 'spirit') { stats.int += 5; special.sense += 20; }
  if (c === 'nine_yin') lifespan -= 15;
  if (c === 'lucky') stats.luck += 8;
  return {
    id: PLAYER_ID, name: opts.name, stage: 1, stats, special, arts: [], loadout: { attack: [null, null], move: null, mind: null, conds: [{ when: 'hp30', act: 'recover' }] },
    weapon: null, shield: null, sectId: null, role: 'wanderer', birthMonth: opts.month, lifespan, talent, alignment: 0, fame: 0, alive: true, wins: 0, losses: 0, agingShift,
    regionId: opts.regionId, silver: ORIGINS[o].silver, membership: null, pastSects: [], descents: 0, expulsions: [], rejoinCount: {}, tagTotals: {}, confiscated: {},
    inventory: [], items: [], titles: [], mainTitle: null, nickname: null, endings: [], origin: o, gender: 'm', constitution: c, activeQuests: [], travel: null, busyUntilDay: 0, busyLabel: '',
    seclusion: null, trainingFocus: 'inner', masteryTarget: null, enlightenProgress: 0, breakthroughReady: false, masterId: null, rivalIds: [], legendClues: {}, legendHeard: [],
    legendsSeen: [], tower: { best: 0, bestDays: null }, generation: opts.generation ?? 1, retired: false, combatsWon: 0, sectsVisited: [], ngPlus: 0, beatStrongest: [], secretFound: [],
  };
}

// 무공별 초식·절초·비기. 이름은 src/data/moves.json(조사·창작), 없으면 계열별 기본 초식으로 채운다
import movesJson from '../data/moves.json';
import artsExtra from '../data/arts-extra.json';
import { LEADER_ARTS } from '../data/arts-leader';
import type { ArtData, Family } from './types';

export interface MoveSet {
  moves: string[];
  finishers: string[];
  ultimate: string;
}

const DATA: Record<string, Partial<MoveSet>> = {
  ...(movesJson as Record<string, Partial<MoveSet>>),
  ...Object.fromEntries((artsExtra as { name: string; moves: MoveSet }[]).map((a) => [a.name, a.moves])),
  ...Object.fromEntries(LEADER_ARTS.map((a) => [a.name, a.moves])),
};

const POOL: Record<Family, { m: string[]; f: string[]; u: string[] }> = {
  sword: { m: ['직자일검', '횡소천군', '백학량시', '유성간월', '청풍서래', '추풍낙엽', '선인지로'], f: ['만검귀종', '검기종횡'], u: ['심검합일', '이기어검'] },
  blade: { m: ['역벽화산', '횡단만리', '맹호하산', '도광섬섬', '단류참', '귀두참'], f: ['광풍폭우', '천붕지열'], u: ['일도양단', '도강천리'] },
  spear: { m: ['청룡출수', '백사토신', '회마창', '봉점두', '쇄후창', '이화접목'], f: ['폭우이화', '창룡출해'], u: ['일창천군', '혼천일기'] },
  fist: { m: ['흑호투심', '쌍풍관이', '충천포', '연환퇴', '철산고', '붕권'], f: ['맹호출림', '파산권'], u: ['일권파천', '금강불괴권'] },
  palm: { m: ['추창망월', '쌍장관일', '탁탑수', '면리장침', '분근착골'], f: ['장풍만리', '벽공장'], u: ['일장격산', '천지무광'] },
  hidden: { m: ['연주표', '매화침', '유성비도', '귀영표', '탈명침'], f: ['만천성우', '비화난무'], u: ['무영탈혼', '일침절명'] },
  movement: { m: ['답설무흔', '유운보', '섬영신법', '팔보간섬'], f: ['이형환위'], u: ['허공답보'] },
  mind: { m: ['운기조식', '호신진기'], f: ['진기폭발'], u: ['극성운공'] },
  formation: { m: ['팔문금쇄', '미혼진', '사상진', '구궁보'], f: ['천라지망'], u: ['주천대진'] },
  poison: { m: ['독무산포', '부골침', '칠보단장', '오독수'], f: ['만독귀원'], u: ['혈해독천'] },
  medicine: { m: ['점혈술', '해혈수', '침구탈명', '역혈수'], f: ['만혈봉쇄'], u: ['생사침'] },
  craft: { m: ['허실교착', '분광착영', '연환삼식', '탄지신통'], f: ['만상귀일'], u: ['천변만화'] },
};

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);

const cache = new Map<string, MoveSet>();
export function movesOf(a: ArtData): MoveSet {
  const hit = cache.get(a.id);
  if (hit) return hit;
  const d = DATA[a.name];
  const pool = POOL[a.family];
  const h = Math.abs(hash(a.name));
  const pick = (arr: string[], n: number, off: number) => Array.from({ length: Math.min(n, arr.length) }, (_, i) => arr[(h + off + i) % arr.length]);
  const set: MoveSet = {
    moves: d?.moves?.length ? d.moves : pick(pool.m, a.family === 'mind' ? 1 : 3, 0),
    finishers: d?.finishers ?? pick(pool.f, 1, 1),
    ultimate: d?.ultimate || pool.u[h % pool.u.length],
  };
  cache.set(a.id, set);
  return set;
}

export interface MoveInfo {
  name: string;
  tier: 'move' | 'finisher' | 'ultimate';
  power: number; // 무공 공격력에 곱하는 배율
  acc: number; // 명중률 (상대 회피 전)
}

/** 초식별 위력·명중률. 초식은 0.85~1.0배·명중 92~100%, 절초는 1.25~1.4배·명중 78~86%(2턴 대기), 비기는 숙련도 비례 1.15~1.65배·명중 70%(한 번) */
export function moveStats(a: ArtData, mastery: number): MoveInfo[] {
  const set = movesOf(a);
  const h = (s: string) => Math.abs(hash(s));
  return [
    ...set.moves.map((name) => ({ name, tier: 'move' as const, power: 0.85 + (h(name) % 4) * 0.05, acc: 0.92 + (h(name) % 5) * 0.02 })),
    ...set.finishers.map((name) => ({ name, tier: 'finisher' as const, power: 1.25 + (h(name) % 4) * 0.05, acc: 0.78 + (h(name) % 5) * 0.02 })),
    { name: set.ultimate, tier: 'ultimate' as const, power: 1.15 + 0.5 * (mastery / 100), acc: 0.7 },
  ];
}

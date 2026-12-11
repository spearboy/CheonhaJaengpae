import { GRADE_NAMES, GRADE_PRICE, LEGEND, WEAPON_TYPES, type WeaponGrade, type WeaponKind } from '../../data/weapons';
import { STAGE_MONTHS, monthOf, realmIndex, statCap } from '../rules';
import { curMonth, notify } from '../state';
import { type GameState, type Player, type Weapon } from '../types';
import { ITEMS } from './player';
import { isInjured } from './common';
import { priced, shopMult } from '../power';

// ───────── 장비 ─────────
export function equip(s: GameState, uid: string | null, slot: 'weapon' | 'shield'): string | null {
  const p = s.player;
  const cur = p[slot];
  if (uid === null) { if (cur) p.inventory.push(cur); p[slot] = null; return null; }
  const w = p.inventory.find((x) => x.uid === uid);
  if (!w) return '그런 병기가 없다';
  if (slot === 'shield' && w.kind !== 'shield') return '방패가 아니다';
  if (slot === 'weapon' && w.kind === 'shield') return '방패는 보조 슬롯에 든다';
  p.inventory = p.inventory.filter((x) => x !== w);
  if (cur) p.inventory.push(cur);
  p[slot] = w;
  if (slot === 'weapon' && WEAPON_TYPES[w.kind].twoHanded && p.shield) { p.inventory.push(p.shield); p.shield = null; }
  if (slot === 'shield' && p.weapon && WEAPON_TYPES[p.weapon.kind].twoHanded) return '양손 병기와 함께 들 수 없다';
  return null;
}

export const weaponName = (w: Weapon) => w.legendId ? LEGEND[w.legendId].name : `${GRADE_NAMES[w.grade]} ${WEAPON_TYPES[w.kind].name}`;
export const weaponPrice = (w: { grade: WeaponGrade; kind: WeaponKind }) => Math.round(GRADE_PRICE[w.grade] * (WEAPON_TYPES[w.kind].twoHanded ? 1.2 : 1));

/** 지금 있는 지역에서 치르는 값: 그 땅을 쥔 문파가 그대(와 그대의 문파)를 어떻게 보느냐에 따라 오르내린다 (power.ts) */
export const weaponCost = (s: GameState, w: { grade: WeaponGrade; kind: WeaponKind }) => priced(weaponPrice(w), shopMult(s));
export const itemCost = (s: GameState, id: string) => priced(ITEMS[id].price, shopMult(s));
export const DOCTOR_MONTHLY = 15;
export const doctorCost = (s: GameState) => priced(DOCTOR_MONTHLY, shopMult(s));

export function shopStock(s: GameState, regionId: string): { kind: WeaponKind; grade: WeaponGrade }[] {
  const big = ['henan', 'hebei', 'jiangnan', 'hubei', 'shaanxi', 'sichuan'].includes(regionId);
  const kinds = Object.keys(WEAPON_TYPES) as WeaponKind[];
  const out: { kind: WeaponKind; grade: WeaponGrade }[] = [];
  for (const k of kinds) {
    out.push({ kind: k, grade: 0 });
    out.push({ kind: k, grade: 1 });
    if (big) out.push({ kind: k, grade: 2 });
  }
  // 해마다 12월 대도시 경매: 신병이기
  if (big && monthOf(s.world.day) % 12 === 11) out.push({ kind: kinds[(monthOf(s.world.day) / 12 + regionId.length) % 12 | 0], grade: 3 });
  return out;
}

export function buyWeapon(s: GameState, kind: WeaponKind, grade: WeaponGrade): string | null {
  const price = weaponCost(s, { kind, grade });
  if (s.player.silver < price) return '은자가 모자라다';
  s.player.silver -= price;
  s.player.inventory.push({ uid: `w${s.world.nextId++}`, kind, grade });
  notify(s, '구입', `${GRADE_NAMES[grade]} ${WEAPON_TYPES[kind].name}을(를) 샀다.`, 'info');
  return null;
}

export function sellWeapon(s: GameState, uid: string): string | null {
  const w = s.player.inventory.find((x) => x.uid === uid);
  if (!w) return '그런 병기가 없다';
  if (w.legendId) return '전설 병기는 값을 매길 수 없다';
  if (w.fromSectId) return '문파에서 하사받은 병기는 팔 수 없다';
  s.player.inventory = s.player.inventory.filter((x) => x !== w);
  s.player.silver += Math.round(weaponPrice(w) * 0.4);
  return null;
}

export function buyItem(s: GameState, id: string): string | null {
  const it = ITEMS[id];
  if (!it.price) return '팔지 않는 물건이다';
  const price = itemCost(s, id);
  if (s.player.silver < price) return '은자가 모자라다';
  s.player.silver -= price;
  addItem(s.player, id);
  return null;
}
export function addItem(p: Player, id: string, n = 1) {
  const it = p.items.find((i) => i.id === id);
  if (it) it.count += n; else p.items.push({ id, count: n });
}

export function consumeItem(s: GameState, id: string): string | null {
  const p = s.player;
  const it = p.items.find((i) => i.id === id && i.count > 0);
  if (!it) return '가진 것이 없다';
  if (id === 'salve') {
    if (!isInjured(s)) return '다친 데가 없다';
    const m = curMonth(s);
    p.injuryUntil = m + Math.ceil((p.injuryUntil! - m) / 2);
    notify(s, '치료', '금창약을 발랐다. 회복이 빨라진다.', 'info');
  } else if (id === 'qipill' || id === 'greatpill') {
    const years = id === 'qipill' ? 1 : 10;
    p.enlightenProgress += (years * 12) / STAGE_MONTHS[realmIndex(p.stage)];
    p.stats.qi = Math.min(statCap(p.stage), p.stats.qi + years * 3);
    notify(s, '영약', `${ITEMS[id].name}을(를) 복용했다. 내공이 ${years}년치 늘었다.`, 'good');
  } else return '지금 쓸 수 없다';
  it.count--;
  return null;
}

export function healAtDoctor(s: GameState): string | null {
  const p = s.player;
  if (!isInjured(s)) return '다친 데가 없다';
  const m = curMonth(s);
  const months = p.injuryUntil! - m;
  const cost = months * doctorCost(s);
  if (p.silver < cost) return `의원비 은자 ${cost}냥이 필요하다`;
  p.silver -= cost;
  p.injuryUntil = m + Math.floor(months / 3);
  notify(s, '의원', '의원의 침술로 회복 기간이 크게 줄었다.', 'info');
  return null;
}

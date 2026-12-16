// 3D 인물의 자세·동작(키프레임)과 배경: 턴제 무대(Stage3D)와 액션 전투(ActionBattle)가 함께 쓴다
import * as THREE from 'three';
import { loadKit } from './kit';
import type { WeaponKind } from '../../data/weapons';
import type { FxReq } from './fx';
import type { Rig } from './figure';

/** 공격 한 번의 길이(초)와 주 타격 시점(비율): 보통 0.42초 중 0.43, 비기 0.8초 중 0.62 */
export const ATTACK = { normal: { dur: 0.42, hit: 0.43 }, big: { dur: 0.8, hit: 0.62 } };

/** 배경: 겹겹이 옅어지는 먹산, 소나무, 바위 */
export function scenery(scene: THREE.Object3D, spread = 1) { // spread: 소나무·바위를 중심에서 얼마나 멀리 둘지
  const rnd = (i: number) => (Math.sin(i * 91.7) + 1) / 2;
  const layers: [string, number, number][] = [['#6f6b62', -15, 9], ['#9a958a', -22, 12], ['#bdb7a8', -30, 14]];
  layers.forEach(([color, z, count], li) => {
    const m = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const h = 3 + rnd(i + li * 13) * (5 + li * 3);
      const c = new THREE.Mesh(new THREE.ConeGeometry(2.4 + rnd(i + 3 + li) * 3.5, h, 6), m);
      c.position.set(-20 + i * (40 / count) + rnd(i + li) * 2, h / 2 - 0.3, z - rnd(i + 7 + li) * 5);
      c.rotation.y = rnd(i) * 3;
      scene.add(c);
    }
  });
  const pineM = new THREE.MeshStandardMaterial({ color: '#3d4a3a', roughness: 0.9 }), trunkM = new THREE.MeshStandardMaterial({ color: '#4a3a2a', roughness: 0.9 });
  const PINES = [[-6, -5, 1.2], [5.5, -6.5, 1.4], [-4.5, -8, 1], [7.5, -3, 1.1], [-8, -2, 1.3]] as const;
  const ROCKS = [[-4, 0.5, 0.5], [3.8, 1.5, 0.35], [-0.5, -4, 0.6], [4.5, -2.5, 0.4]] as const;
  const simple: THREE.Object3D[] = [];
  for (const [x, z, s] of PINES) {
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.2, 6), trunkM);
    trunk.position.y = 0.6;
    t.add(trunk);
    for (let k = 0; k < 3; k++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.9 - k * 0.22, 0.8, 7), pineM);
      c.position.y = 1.2 + k * 0.45;
      c.castShadow = true;
      t.add(c);
    }
    t.position.set(x * spread, 0, z * spread);
    t.scale.setScalar(s);
    scene.add(t); simple.push(t);
  }
  const rockM = new THREE.MeshStandardMaterial({ color: '#8b8475', roughness: 0.85, flatShading: true });
  for (const [x, z, s] of ROCKS) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockM);
    r.position.set(x * spread, s * 0.4, z * spread);
    r.rotation.set(x, z, 0);
    r.castShadow = r.receiveShadow = true;
    scene.add(r); simple.push(r);
  }
  // Blender 소품이 오면 도형 소나무·바위를 바꾸고 석등·산문을 세운다 (못 읽으면 도형 그대로)
  void loadKit().then((kit) => {
    if (!kit) return;
    const put = (name: string, x: number, z: number, s: number, ry: number) => {
      const o = kit.get(name);
      if (!o) return null;
      o.position.set(x, 0, z); o.scale.setScalar(s); o.rotation.y = ry;
      scene.add(o);
      return o;
    };
    for (const o of simple) scene.remove(o);
    PINES.forEach(([x, z, s], i) => put(i % 2 ? 'pine_b' : 'pine_a', x * spread, z * spread, s * 0.72, i * 1.7));
    ROCKS.forEach(([x, z, s], i) => put(['rock_a', 'rock_b', 'rock_c'][i % 3], x * spread, z * spread, s * 1.25, x + z));
    const gz = -9 - (spread - 1) * 2.4, gx = 2.2;
    put('gate', gx, gz, 1, -0.3);
    for (const sx of [-1, 1]) put('lantern', gx + Math.cos(0.3) * 4.1 * sx, gz + 1.4 + Math.sin(0.3) * 4.1 * sx, 1, -0.3);
  });
}

// ───────── 자세와 동작 ─────────
// 자세: 왼·오른 어깨(앞으로 듦 x, 벌림 o), 팔꿈치, 손목 비틂(w)·꺾음(f), 엉덩이, 무릎, 몸 숙임, 몸 비틂
export interface Pose { sLx: number; sLo: number; sRx: number; sRo: number; eL: number; eR: number; wL: number; wR: number; fL: number; fR: number; hL: number; hR: number; kL: number; kR: number; lean: number; twist: number }
export const STANCE: Pose = { sLx: -0.95, sLo: 0.2, sRx: -0.35, sRo: 0.3, eL: -1.35, eR: -1.0, wL: 0, wR: 0, fL: 0, fR: 0, hL: -0.45, hR: 0.3, kL: 0.4, kR: 0.5, lean: 0.06, twist: 0.25 };
export const P = (o: Partial<Pose>): Pose => ({ ...STANCE, ...o });
export const mix = (a: Pose, b: Pose, k: number): Pose => {
  const o = { ...a };
  for (const key of Object.keys(a) as (keyof Pose)[]) o[key] = a[key] + (b[key] - a[key]) * k;
  return o;
};
export const ease = (k: number) => k * k * (3 - 2 * k);

/** 키프레임: t(0~1)에 자세 p, 앞으로 나간 거리 f, 높이 u, 몸 회전 s */
export interface Key { t: number; p: Pose; f: number; u?: number; s?: number }
export interface Motion { keys: Key[]; hits: number[] } // hits: 타격 시점(마지막이 주 타격)
const K = (t: number, p: Partial<Pose>, f: number, u = 0, s = 0): Key => ({ t, p: P(p), f, u, s });
const H = ATTACK.normal.hit;

// 자주 쓰는 자세
const LUNGE_LEGS = { hL: -0.95, kL: 0.85, hR: 0.55, kR: 0.25, lean: 0.3 };
const BACK = K(1, {}, 0);
const START = K(0, {}, 0);

export type Style = 'slash' | 'thrust' | 'punch' | 'palm' | 'throw';
export const MOTIONS: Record<Style, Motion[]> = {
  slash: [
    { keys: [START, K(0.22, { sRx: -2.9, sRo: 0.35, eR: -0.5, sLx: -0.5, twist: -0.45 }, 0.8), K(H, { sRx: -0.7, sRo: -0.25, eR: -0.1, sLx: -0.3, eL: -0.6, twist: 0.55, ...LUNGE_LEGS }, 1.7), K(0.7, { sRx: -0.6, sRo: -0.2, eR: -0.1, ...LUNGE_LEGS }, 1.55), BACK], hits: [H] }, // 내려베기
    { keys: [START, K(0.22, { sRx: -1.5, sRo: 1.3, eR: -0.2, twist: -1.0, sLx: -1.2, eL: -1.5 }, 0.8), K(H, { sRx: -1.5, sRo: -0.7, eR: -0.1, twist: 1.0, ...LUNGE_LEGS }, 1.7), K(0.7, { sRx: -1.3, sRo: -0.8, twist: 1.0, ...LUNGE_LEGS }, 1.5), BACK], hits: [H] }, // 가로베기
    { keys: [START, K(0.22, { sRx: 0.3, sRo: 0.4, eR: -0.1, hL: -1.0, kL: 1.4, hR: 0.1, kR: 1.3, lean: 0.4 }, 0.9), K(H, { sRx: -2.9, sRo: 0.1, eR: -0.1, twist: 0.3, lean: -0.15 }, 1.7, 0.3), K(0.7, { sRx: -2.6 }, 1.5, 0.1), BACK], hits: [H] }, // 올려베기
    { keys: [START, K(0.15, { sRx: -1.5, sRo: 1.4, eR: -0.1, sLx: -1.5, sLo: 1.4, eL: -0.1 }, 0.6), K(H, { sRx: -1.5, sRo: 1.4, eR: -0.1, sLx: -1.5, sLo: 1.4, eL: -0.1, ...LUNGE_LEGS }, 1.7, 0.15, Math.PI * 2), K(0.75, { sRx: -0.8, sRo: -0.2, ...LUNGE_LEGS }, 1.5, 0, Math.PI * 2), K(1, {}, 0, 0, Math.PI * 2)], hits: [0.3, H] }, // 회전베기
  ],
  thrust: [
    { keys: [START, K(0.22, { sRx: -0.8, eR: -1.7, sLx: -0.9, eL: -0.8, twist: -0.5 }, 0.7), K(H, { sRx: -1.55, eR: -0.02, sLx: -1.4, eL: -0.3, sRo: 0, ...LUNGE_LEGS, lean: 0.4 }, 1.9), K(0.7, { sRx: -1.5, eR: -0.1, ...LUNGE_LEGS }, 1.7), BACK], hits: [H] }, // 찌르기
    { keys: [START, K(0.16, { sRx: -1.2, eR: -1.6, twist: -0.4, ...LUNGE_LEGS }, 1.2), K(0.24, { sRx: -1.55, eR: 0, ...LUNGE_LEGS }, 1.6), K(0.3, { sRx: -1.2, eR: -1.6, ...LUNGE_LEGS }, 1.5), K(0.36, { sRx: -1.55, eR: 0, ...LUNGE_LEGS }, 1.7), K(0.39, { sRx: -1.2, eR: -1.6, ...LUNGE_LEGS }, 1.6), K(H, { sRx: -1.6, eR: 0, ...LUNGE_LEGS, lean: 0.45 }, 1.9), BACK], hits: [0.24, 0.36, H] }, // 삼연찌르기
    { keys: [START, K(0.25, { sRx: -3.0, eR: -0.2, sLx: -3.0, eL: -0.2, lean: -0.2 }, 0.9, 0.25), K(H, { sRx: -1.0, eR: 0, sLx: -1.0, eL: 0, ...LUNGE_LEGS, lean: 0.55 }, 1.7), K(0.7, { sRx: -0.9, sLx: -0.9, ...LUNGE_LEGS, lean: 0.5 }, 1.6), BACK], hits: [H] }, // 내려치기
  ],
  punch: [
    { keys: [START, K(0.22, { sRx: -0.6, eR: -2.1, twist: -0.45 }, 0.8), K(H, { sRx: -1.55, sRo: 0.05, eR: -0.05, sLx: -0.5, eL: -1.9, twist: 0.55, ...LUNGE_LEGS }, 1.75), K(0.7, { sRx: -1.4, eR: -0.3, ...LUNGE_LEGS }, 1.6), BACK], hits: [H] }, // 곧은 주먹
    { keys: [START, K(0.16, { sLx: -0.6, eL: -2.0, twist: 0.3 }, 0.8), K(0.27, { sLx: -1.55, eL: -0.05, twist: -0.4, ...LUNGE_LEGS }, 1.5), K(0.34, { sLx: -0.8, eL: -1.8, sRx: -0.6, eR: -2.1, ...LUNGE_LEGS }, 1.55), K(H, { sRx: -1.55, eR: -0.05, sLx: -0.6, eL: -1.9, twist: 0.6, ...LUNGE_LEGS }, 1.8), BACK], hits: [0.27, H] }, // 원투
    { keys: [START, K(0.22, { sRx: 0.2, eR: -1.6, hL: -0.9, kL: 1.3, hR: 0.2, kR: 1.2, lean: 0.35, twist: -0.4 }, 1.0), K(H, { sRx: -2.7, eR: -0.7, twist: 0.4, lean: -0.15 }, 1.7, 0.35), K(0.7, { sRx: -2.4, eR: -0.7 }, 1.5, 0.15), BACK], hits: [H] }, // 올려치기
    { keys: [START, K(0.22, { hL: -1.4, kL: 1.8, sLx: -1.3, eL: -1.6, sRx: -1.2, eR: -1.6, lean: -0.1 }, 0.9), K(H, { hL: -1.65, kL: 0.05, sLx: -0.8, sLo: 0.8, eL: -0.6, sRx: -0.6, sRo: 0.8, eR: -0.6, lean: -0.35, hR: 0.2, kR: 0.3 }, 1.6), K(0.7, { hL: -1.5, kL: 0.4, lean: -0.3 }, 1.5), BACK], hits: [H] }, // 앞차기
  ],
  palm: [
    { keys: [START, K(0.22, { sLx: -0.5, eL: -2.0, sRx: -0.5, eR: -2.0, twist: -0.2, lean: -0.05 }, 0.6), K(H, { sLx: -1.45, eL: -0.1, sRx: -1.45, eR: -0.1, sLo: -0.1, sRo: -0.1, twist: 0, ...LUNGE_LEGS }, 1.5), K(0.7, { sLx: -1.4, eL: -0.15, sRx: -1.4, eR: -0.15, ...LUNGE_LEGS }, 1.4), BACK], hits: [H] }, // 쌍장
    { keys: [START, K(0.22, { sRx: -3.0, eR: -0.4, sLx: -0.6, eL: -1.8, lean: -0.15 }, 0.8, 0.2), K(H, { sRx: -1.1, eR: -0.05, ...LUNGE_LEGS, lean: 0.5 }, 1.6), K(0.7, { sRx: -1.0, ...LUNGE_LEGS, lean: 0.45 }, 1.5), BACK], hits: [H] }, // 내려치는 장
    { keys: [START, K(0.25, { sLx: -1.3, sLo: 1.2, eL: -0.3, sRx: -1.3, sRo: 1.2, eR: -0.3, twist: -1.2 }, 0.7, 0, -0.6), K(H, { sLx: -1.5, eL: -0.05, sRx: -1.5, eR: -0.05, sLo: -0.1, sRo: -0.1, twist: 0.2, ...LUNGE_LEGS }, 1.5, 0, 0), K(0.7, { sLx: -1.4, sRx: -1.4, ...LUNGE_LEGS }, 1.4), BACK], hits: [H] }, // 소용돌이 장
  ],
  throw: [
    { keys: [START, K(0.25, { sRx: -3.0, eR: -1.3, twist: -0.4 }, 0.2), K(H, { sRx: -1.3, eR: -0.1, sRo: -0.2, twist: 0.45, lean: 0.2 }, 0.5), BACK], hits: [H] },
    { keys: [START, K(0.18, { sRx: -1.3, sRo: 1.3, eR: -1.2, twist: -0.8 }, 0.2), K(0.3, { sRx: -1.4, sRo: -0.4, eR: -0.1, twist: 0.6 }, 0.4), K(0.36, { sLx: -1.3, sLo: 1.3, eL: -1.2, twist: 0.3 }, 0.4), K(H, { sLx: -1.4, sLo: -0.4, eL: -0.1, twist: -0.5 }, 0.5), BACK], hits: [0.3, H] },
  ],
};

/** 비기: 계열마다 한 가지 큰 동작 (0.8초, 주 타격 0.62) */
const B = ATTACK.big.hit;
export const ULT: Record<string, Motion> = {
  sword: { keys: [START, K(0.15, { hL: -1.0, kL: 1.5, hR: -0.6, kR: 1.4, sRx: -0.4, lean: 0.3 }, 0.3), K(0.4, { sRx: -3.0, eR: -0.3, sLx: -2.6, eL: -0.6, hL: -1.4, kL: 1.8, hR: -0.9, kR: 1.6 }, 1.2, 1.7, Math.PI), K(B, { sRx: -0.5, sRo: -0.3, eR: 0, ...LUNGE_LEGS, lean: 0.6 }, 2.3, 0, Math.PI * 2), K(0.8, { sRx: -0.5, ...LUNGE_LEGS, lean: 0.55 }, 2.2, 0, Math.PI * 2), K(1, {}, 0, 0, Math.PI * 2)], hits: [B] }, // 도약 내려베기
  blade: { keys: [START, K(0.12, { sRx: -1.5, sRo: 1.4, eR: -0.1, sLx: -1.5, sLo: 1.4, eL: -0.1 }, 0.4), K(B, { sRx: -1.5, sRo: 1.4, eR: -0.1, sLx: -1.5, sLo: 1.4, eL: -0.1, ...LUNGE_LEGS, lean: 0.1 }, 2.1, 0.2, Math.PI * 6), K(0.8, { sRx: -0.7, sRo: -0.3, ...LUNGE_LEGS }, 2.0, 0, Math.PI * 6), K(1, {}, 0, 0, Math.PI * 6)], hits: [0.3, 0.42, 0.52, B] }, // 회오리베기
  spear: { keys: [START, K(0.25, { sRx: -1.2, eR: -1.6, ...LUNGE_LEGS }, 2.1), ...[0.31, 0.37, 0.43, 0.49, 0.55].flatMap((t) => [K(t, { sRx: -1.6, eR: 0, ...LUNGE_LEGS, lean: 0.45 }, 2.3), K(t + 0.03, { sRx: -1.2, eR: -1.5, ...LUNGE_LEGS }, 2.15)]), K(B, { sRx: -1.6, eR: 0, ...LUNGE_LEGS, lean: 0.5 }, 2.4), BACK], hits: [0.31, 0.37, 0.43, 0.49, 0.55, B] }, // 창우
  fist: { keys: [START, K(0.2, { sRx: -0.6, eR: -2.1, sLx: -0.6, eL: -2.1, ...LUNGE_LEGS }, 1.9), ...[0.26, 0.33, 0.4, 0.47].flatMap((t, i) => [K(t, i % 2 ? { sRx: -1.55, eR: 0, sLx: -0.6, eL: -2.0, twist: 0.5, ...LUNGE_LEGS } : { sLx: -1.55, eL: 0, sRx: -0.6, eR: -2.0, twist: -0.4, ...LUNGE_LEGS }, 2.05)]), K(0.52, { sRx: 0.2, eR: -1.6, hL: -1.0, kL: 1.4, hR: 0.1, kR: 1.3, lean: 0.4 }, 2.0), K(B, { sRx: -2.9, eR: -0.6, lean: -0.2 }, 2.1, 0.6), K(0.8, { sRx: -2.6 }, 2.0, 0.2), BACK], hits: [0.26, 0.33, 0.4, 0.47, B] }, // 백보신권
  palm: { keys: [START, K(0.4, { sLx: 0.5, sLo: 0.6, eL: -1.2, sRx: 0.5, sRo: 0.6, eR: -1.2, hL: -0.9, kL: 1.2, hR: 0.4, kR: 1.0, lean: -0.15, twist: -0.3 }, -0.3), K(B, { sLx: -1.5, eL: 0, sRx: -1.5, eR: 0, sLo: 0, sRo: 0, ...LUNGE_LEGS, lean: 0.45, twist: 0 }, 1.0), K(0.85, { sLx: -1.45, sRx: -1.45, ...LUNGE_LEGS, lean: 0.4 }, 0.9), BACK], hits: [B] }, // 기를 모아 쌍장
};

/** 손에 쥔 병기가 있으면 그 병기로 친다: 동작·이펙트의 계열을 병기에 맞춘다 (암기·독은 그대로 던진다) */
export function effFamily(family: FxReq['family'], weapon: WeaponKind | null): FxReq['family'] {
  if (family === 'hidden' || family === 'poison' || family === 'item') return family;
  switch (weapon) {
    case 'sword': case 'dualsword': case 'dagger': case 'fan': case 'whip': return 'sword';
    case 'greatsword': case 'blade': return 'blade';
    case 'spear': case 'glaive': case 'staff': return 'spear';
    default: return family; // 맨손·권갑·곤·방패는 무공 계열대로
  }
}

/** 무공 계열(없으면 병기)에 맞는 몸놀림 */
export function styleOf(family: FxReq['family'], weapon: WeaponKind | null): Style {
  family = effFamily(family, weapon);
  if (family === 'sword' || family === 'blade') return 'slash';
  if (family === 'spear') return 'thrust';
  if (family === 'fist') return 'punch';
  if (family === 'palm') return 'palm';
  if (family === 'hidden' || family === 'item' || family === 'poison') return 'throw';
  if (weapon === 'spear' || weapon === 'glaive' || weapon === 'staff') return 'thrust';
  if (weapon && !['gauntlet', 'tonfa', 'shield'].includes(weapon)) return 'slash';
  return 'punch';
}
const hashStr = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** 초식마다 정해진 동작: 같은 초식은 늘 같은 몸놀림, 절초는 큰 동작 쪽, 비기는 계열 전용 */
export function motionOf(q: FxReq, weapon: WeaponKind | null): Motion {
  q = { ...q, family: effFamily(q.family, weapon) };
  const style = styleOf(q.family, weapon);
  if (q.tier === 'ultimate') {
    const fam = q.family === 'sword' || q.family === 'blade' || q.family === 'spear' || q.family === 'fist' || q.family === 'palm' ? q.family
      : style === 'slash' ? 'sword' : style === 'thrust' ? 'spear' : style === 'punch' ? 'fist' : 'palm';
    return ULT[fam];
  }
  const list = MOTIONS[style];
  const h = hashStr(q.move ?? '');
  return q.tier === 'finisher' ? list[list.length - 1 - (h % Math.min(2, list.length))] : list[h % list.length];
}

export function sample(m: Motion, k: number) {
  const ks = m.keys;
  let i = 0;
  while (i < ks.length - 2 && k > ks[i + 1].t) i++;
  const a = ks[i], b = ks[i + 1];
  const u = ease(Math.max(0, Math.min(1, (k - a.t) / Math.max(1e-4, b.t - a.t))));
  const lerp = (x = 0, y = 0) => x + (y - x) * u;
  return { pose: mix(a.p, b.p, u), f: lerp(a.f, b.f), up: lerp(a.u, b.u), spin: lerp(a.s, b.s) };
}

export const GUARD = P({ sLx: -1.35, sLo: -0.25, eL: -1.7, sRx: -1.3, sRo: -0.25, eR: -1.7, hL: -0.7, kL: 1.0, hR: 0.15, kR: 1.0, lean: 0.12, twist: 0.1 });
export const HURT = P({ sLx: -0.3, sLo: 0.7, eL: -0.3, sRx: -0.2, sRo: 0.7, eR: -0.3, lean: -0.4, twist: -0.2, hL: -0.2, kL: 0.3 });
export const CHARGE = P({ sLx: -0.2, sLo: 0.9, sRx: -0.2, sRo: 0.9, eL: -0.6, eR: -0.6, lean: -0.15, hL: -0.5, kL: 0.8, hR: 0.4, kR: 0.8 });

/** 자세를 골격에 입힌다. 발이 땅에 닿도록 엉덩이 높이를 맞춘다 */
export function applyPose(r: Rig, p: Pose, breathe: number) {
  const [aL, aR] = r.arm, [lL, lR] = r.leg;
  aL.root.rotation.set(p.sLx + breathe, 0, -p.sLo);
  aR.root.rotation.set(p.sRx - breathe, 0, p.sRo);
  aL.mid.rotation.x = p.eL;
  aR.mid.rotation.x = p.eR;
  aL.end.rotation.set(p.fL, p.wL, 0);
  aR.end.rotation.set(p.fR, p.wR, 0);
  lL.root.rotation.x = p.hL; lL.mid.rotation.x = p.kL; lL.end.rotation.x = -(p.hL + p.kL);
  lR.root.rotation.x = p.hR; lR.mid.rotation.x = p.kR; lR.end.rotation.x = -(p.hR + p.kR);
  r.torso.rotation.set(p.lean, p.twist, 0);
  const reach = (h: number, k: number) => 0.47 * Math.cos(h) + 0.447 * Math.cos(h + k);
  r.hips.position.y = Math.max(reach(p.hL, p.kL), reach(p.hR, p.kR)) + 0.09;
}


/** 호랑이: 숨 쉬고, 덮칠 때 앞발을 뻗고 뒷발로 찬다 */
export function animateTiger(r: Rig, a: string, k: number, now: number, i: number) {
  const breathe = Math.sin(now * 2.2 + i) * 0.03;
  const pounce = a.startsWith('lunge') ? Math.sin(Math.PI * k) : 0;
  const hurt = a.startsWith('hurt') ? Math.sin(Math.PI * Math.min(1, k)) : 0;
  const [fL, fR] = r.arm, [bL, bR] = r.leg;
  for (const L of [fL, fR]) { L.root.rotation.x = -pounce * 1.1 + breathe; L.mid.rotation.x = -pounce * 0.6 + 0.15; }
  for (const L of [bL, bR]) { L.root.rotation.x = pounce * 0.9 - breathe; L.mid.rotation.x = 0.2 + pounce * 0.4; }
  r.head.rotation.x = -pounce * 0.3 + hurt * 0.4 + breathe;
  r.torso.rotation.x = -pounce * 0.15;
  r.hips.position.y = 0.82;
}

// ───────── 액션 전투: 3연속기와 병기별 방어 ─────────
/** 무공 계열과 병기로 정하는 싸움 갈래 */
export type Kind = 'sword' | 'blade' | 'dual' | 'spear' | 'staff' | 'fist' | 'palm' | 'hidden';
export function kindOf(family: FxReq['family'], weapon: WeaponKind | null): Kind {
  family = effFamily(family, weapon);
  if (family === 'sword') return weapon === 'dualsword' ? 'dual' : 'sword';
  if (family === 'blade') return 'blade';
  if (family === 'spear') return weapon === 'staff' ? 'staff' : 'spear';
  if (family === 'fist') return 'fist';
  if (family === 'palm') return 'palm';
  if (family === 'hidden' || family === 'poison' || family === 'item') return 'hidden';
  switch (weapon) {
    case 'sword': case 'dagger': case 'fan': case 'whip': return 'sword';
    case 'dualsword': return 'dual';
    case 'greatsword': case 'blade': return 'blade';
    case 'glaive': case 'spear': return 'spear';
    case 'staff': return 'staff';
    default: return 'fist';
  }
}
const LL = { hL: -0.8, kL: 0.8, hR: 0.5, kR: 0.35, lean: 0.22 }; // 가볍게 내딛은 다리
const HL = { hL: -1.0, kL: 0.95, hR: 0.6, kR: 0.2, lean: 0.4 }; // 깊게 내딛은 다리
const M = (keys: Key[], hits: number[]): Motion => ({ keys, hits });
/** 3연속기: [1타, 2타, 3타]. 3타는 크고 무겁다 */
export const COMBOS: Record<Kind, [Motion, Motion, Motion]> = {
  sword: [
    M([START, K(0.25, { sRx: -1.4, sRo: 1.1, eR: -0.4, wR: -0.5, twist: -0.7 }, 0.15), K(0.45, { sRx: -1.4, sRo: -0.6, eR: -0.05, wR: 0.3, twist: 0.7, ...LL }, 0.6), K(0.7, { sRx: -1.3, sRo: -0.7, twist: 0.7, ...LL }, 0.55), BACK], [0.45]),
    M([START, K(0.22, { sRx: -0.2, sRo: -0.7, eR: -0.6, wR: 1.2, twist: 0.7 }, 0.15), K(0.45, { sRx: -2.6, sRo: 0.6, eR: -0.1, wR: 0.4, twist: -0.6, ...LL, lean: 0 }, 0.6, 0.08), K(0.7, { sRx: -2.4, sRo: 0.5, ...LL }, 0.55), BACK], [0.45]),
    M([START, K(0.3, { sRx: -3.0, eR: -0.4, sLx: -2.6, eL: -0.6, lean: -0.15, hL: -0.9, kL: 1.3, hR: -0.2, kR: 1.0 }, 0.3, 0.2), K(0.5, { sRx: -0.55, eR: 0, sLx: -0.7, eL: -0.3, ...HL, lean: 0.55 }, 1.3), K(0.72, { sRx: -0.5, sLx: -0.6, ...HL, lean: 0.5 }, 1.25), BACK], [0.5]),
  ],
  blade: [
    M([START, K(0.28, { sRx: -2.7, sRo: 0.7, eR: -0.5, sLx: -2.3, sLo: 0.5, eL: -0.7, twist: -0.5 }, 0.15), K(0.5, { sRx: -0.7, sRo: -0.5, eR: -0.1, sLx: -0.8, eL: -0.4, twist: 0.6, ...HL }, 0.7), K(0.72, { sRx: -0.6, sRo: -0.5, ...HL }, 0.65), BACK], [0.5]),
    M([START, K(0.28, { sRx: -1.5, sRo: -0.8, eR: -0.3, sLx: -1.5, sLo: -0.6, eL: -0.5, twist: 1.0 }, 0.15), K(0.5, { sRx: -1.5, sRo: 1.2, eR: -0.1, sLx: -1.3, sLo: 0.9, eL: -0.3, twist: -1.0, ...LL }, 0.7), K(0.72, { sRx: -1.4, sRo: 1.2, twist: -1.0, ...LL }, 0.65), BACK], [0.5]),
    M([START, K(0.2, { sRx: -1.5, sRo: 1.4, eR: -0.1, sLx: -1.5, sLo: 1.4, eL: -0.1, hL: -0.8, kL: 1.2, hR: 0.2, kR: 1.1 }, 0.2), K(0.55, { sRx: -1.5, sRo: 1.4, eR: -0.1, sLx: -1.5, sLo: 1.4, eL: -0.1, ...HL, lean: 0.15 }, 1.2, 0.15, Math.PI * 2), K(0.75, { sRx: -0.7, sRo: -0.3, ...HL }, 1.15, 0, Math.PI * 2), K(1, {}, 0, 0, Math.PI * 2)], [0.35, 0.55]),
  ],
  dual: [
    M([START, K(0.22, { sRx: -1.3, sRo: 1.0, eR: -0.5, twist: -0.6 }, 0.15), K(0.42, { sRx: -1.3, sRo: -0.6, eR: -0.05, twist: 0.6, ...LL }, 0.55), BACK], [0.42]),
    M([START, K(0.22, { sLx: -1.3, sLo: 1.0, eL: -0.5, twist: 0.6 }, 0.15), K(0.42, { sLx: -1.3, sLo: -0.6, eL: -0.05, twist: -0.6, ...LL }, 0.55), BACK], [0.42]),
    M([START, K(0.28, { sRx: -2.6, sRo: 0.9, eR: -0.3, sLx: -2.6, sLo: 0.9, eL: -0.3, lean: -0.1 }, 0.2, 0.1), K(0.5, { sRx: -1.1, sRo: -0.7, eR: 0, sLx: -1.1, sLo: -0.7, eL: 0, ...HL }, 1.2), K(0.72, { sRx: -1.0, sRo: -0.7, sLx: -1.0, sLo: -0.7, ...HL }, 1.15), BACK], [0.42, 0.5]),
  ],
  spear: [
    M([START, K(0.22, { sRx: -0.9, eR: -1.7, sLx: -1.0, eL: -0.9, twist: -0.5 }, 0.1), K(0.42, { sRx: -1.55, eR: 0, sLx: -1.4, eL: -0.3, twist: 0.2, ...LL }, 0.7), BACK], [0.42]),
    M([START, K(0.25, { sRx: -1.3, sRo: 0.9, eR: -0.6, sLx: -1.2, sLo: 0.6, eL: -0.8, twist: -0.9 }, 0.1), K(0.48, { sRx: -1.3, sRo: -0.7, eR: -0.2, sLx: -1.2, sLo: -0.5, eL: -0.6, twist: 0.9, ...LL }, 0.6), BACK], [0.48]),
    M([START, K(0.3, { sRx: -0.7, eR: -1.9, sLx: -0.9, eL: -1.2, twist: -0.6, hL: -0.9, kL: 1.3, hR: 0.1, kR: 1.2 }, 0), K(0.5, { sRx: -1.6, eR: 0, sLx: -1.45, eL: -0.2, twist: 0.25, ...HL, lean: 0.5 }, 1.8), K(0.72, { sRx: -1.55, sLx: -1.4, ...HL }, 1.7), BACK], [0.5]),
  ],
  staff: [
    M([START, K(0.25, { sRx: -1.4, sRo: 1.0, eR: -0.5, sLx: -1.3, sLo: 0.7, eL: -0.7, twist: -0.8 }, 0.1), K(0.45, { sRx: -1.4, sRo: -0.6, eR: -0.2, sLx: -1.3, sLo: -0.4, eL: -0.5, twist: 0.8, ...LL }, 0.6), BACK], [0.45]),
    M([START, K(0.25, { sRx: 0.1, eR: -0.6, sLx: -0.2, eL: -0.9, lean: 0.3, hL: -0.8, kL: 1.1 }, 0.1), K(0.45, { sRx: -2.5, eR: -0.2, sLx: -2.2, eL: -0.4, lean: -0.15 }, 0.6, 0.15), BACK], [0.45]),
    M([START, K(0.3, { sRx: -3.0, eR: -0.2, sLx: -3.0, eL: -0.2, lean: -0.2 }, 0.2, 0.35), K(0.52, { sRx: -1.0, eR: 0, sLx: -1.0, eL: 0, ...HL, lean: 0.6 }, 1.3), K(0.74, { sRx: -0.9, sLx: -0.9, ...HL, lean: 0.55 }, 1.25), BACK], [0.52]),
  ],
  fist: [
    M([START, K(0.2, { sLx: -0.7, eL: -2.0, twist: 0.3 }, 0.1), K(0.4, { sLx: -1.55, eL: -0.05, sRx: -0.7, eR: -2.0, twist: -0.4, ...LL }, 0.5), BACK], [0.4]),
    M([START, K(0.2, { sRx: -0.6, eR: -2.1, twist: -0.4 }, 0.1), K(0.42, { sRx: -1.55, sRo: 0.05, eR: -0.05, sLx: -0.6, eL: -1.9, twist: 0.6, ...LL }, 0.6), BACK], [0.42]),
    M([START, K(0.25, { sLx: -1.3, eL: -1.6, sRx: -1.2, eR: -1.6, hR: 0.6, kR: 0.8, twist: 0.6 }, 0.2, 0, -0.6), K(0.5, { sLx: -0.9, sLo: 0.9, eL: -0.6, sRx: -0.9, sRo: 0.9, eR: -0.6, hR: -1.6, kR: 0.15, hL: -0.2, kL: 0.4, lean: -0.35, twist: 0 }, 0.9, 0.1, Math.PI * 1.4), K(0.75, { hR: -1.2, kR: 0.6, lean: -0.2 }, 0.85, 0, Math.PI * 2), K(1, {}, 0, 0, Math.PI * 2)], [0.5]),
  ],
  palm: [
    M([START, K(0.22, { sRx: -0.5, eR: -2.0, fR: -0.6, twist: -0.3 }, 0.1), K(0.42, { sRx: -1.5, eR: -0.1, fR: -1.2, twist: 0.4, ...LL }, 0.55), BACK], [0.42]),
    M([START, K(0.22, { sLx: -0.5, eL: -2.0, fL: -0.6, twist: 0.3 }, 0.1), K(0.42, { sLx: -1.5, eL: -0.1, fL: -1.2, twist: -0.4, ...LL }, 0.55), BACK], [0.42]),
    M([START, K(0.3, { sLx: 0.4, sLo: 0.5, eL: -1.2, sRx: 0.4, sRo: 0.5, eR: -1.2, hL: -0.9, kL: 1.2, hR: 0.4, kR: 1.0, lean: -0.15, twist: -0.3 }, -0.1), K(0.52, { sLx: -1.5, eL: 0, fL: -1.3, sRx: -1.5, eR: 0, fR: -1.3, sLo: 0, sRo: 0, ...HL, lean: 0.45, twist: 0 }, 1.0), K(0.74, { sLx: -1.45, sRx: -1.45, fL: -1.3, fR: -1.3, ...HL }, 0.95), BACK], [0.52]),
  ],
  hidden: [
    M([START, K(0.25, { sRx: -2.9, eR: -1.3, twist: -0.4 }, 0), K(0.42, { sRx: -1.3, eR: -0.1, sRo: -0.2, twist: 0.45, lean: 0.2 }, 0.2), BACK], [0.42]),
    M([START, K(0.25, { sLx: -1.3, sLo: 1.3, eL: -1.2, twist: 0.6 }, 0), K(0.42, { sLx: -1.4, sLo: -0.4, eL: -0.1, twist: -0.5 }, 0.2), BACK], [0.42]),
    M([START, K(0.2, { sRx: -1.4, sRo: 1.3, eR: -0.5, sLx: -1.4, sLo: 1.3, eL: -0.5, hL: -0.9, kL: 1.3 }, -0.2, 0.3), K(0.5, { sRx: -1.4, sRo: -0.3, eR: -0.1, sLx: -1.4, sLo: -0.3, eL: -0.1 }, -0.3, 0.5, Math.PI * 2), K(0.8, {}, -0.3, 0, Math.PI * 2), K(1, {}, 0, 0, Math.PI * 2)], [0.35, 0.5]),
  ],
};

/** 병기에 맞는 막기 자세 */
export function guardOf(kind: Kind, weapon: WeaponKind | null): Pose {
  const legs = { hL: -0.65, kL: 0.95, hR: 0.35, kR: 0.95, lean: 0.1 };
  if (weapon === 'shield') return P({ sLx: -1.45, sLo: -0.35, eL: -0.5, wL: 1.2, sRx: -0.5, eR: -1.4, twist: -0.25, ...legs });
  if (weapon === 'fan') return P({ sRx: -1.5, sRo: -0.4, eR: -1.3, wR: 1.5, fR: 0.3, sLx: -0.8, eL: -1.6, ...legs });
  switch (kind) {
    case 'sword': return P({ sRx: -1.15, sRo: -0.35, eR: -1.0, wR: 1.35, fR: 0.5, sLx: -1.0, sLo: -0.3, eL: -1.6, twist: -0.15, ...legs }); // 비스듬히 세운 칼날
    case 'blade': return P({ sRx: -1.0, sRo: -0.2, eR: -1.5, wR: 1.55, fR: 1.1, sLx: -1.0, sLo: -0.45, eL: -1.5, fL: 0.8, twist: -0.2, ...legs }); // 두 손으로 세운 칼
    case 'dual': return P({ sRx: -1.2, sRo: -0.5, eR: -1.3, wR: 0.8, fR: 0.9, sLx: -1.2, sLo: -0.5, eL: -1.3, wL: -0.8, fL: 0.9, ...legs }); // X자
    case 'spear': case 'staff': return P({ sRx: -1.0, sRo: 0.1, eR: -1.4, wR: 1.57, fR: 1.2, sLx: -1.0, sLo: 0.25, eL: -1.4, wL: -1.57, fL: 1.2, twist: 0, ...legs }); // 가로로 든 자루
    case 'palm': return P({ sRx: -1.2, sRo: -0.2, eR: -0.9, fR: -1.3, sLx: -0.8, sLo: 0.1, eL: -1.7, fL: -1.2, twist: -0.3, ...legs }); // 손바닥으로 흘리기
    default: return P({ sLx: -1.5, sLo: -0.7, eL: -1.95, sRx: -1.5, sRo: -0.7, eR: -1.95, lean: 0.2, hL: -0.65, kL: 0.95, hR: 0.35, kR: 0.95 }); // 팔 교차
  }
}

// ───────── 스프링: 자세와 천이 목표를 따라가며 반동한다 ─────────
/** 관절값이 목표 자세를 용수철처럼 따라간다 (살짝 넘쳤다 돌아오는 무게감) */
export class PoseSpring {
  cur: Pose | null = null;
  vel: Partial<Record<keyof Pose, number>> = {};
  update(target: Pose, dt: number, stiff = 650, ratio = 0.62): Pose {
    if (!this.cur) { this.cur = { ...target }; return this.cur; }
    const damp = 2 * Math.sqrt(stiff) * ratio;
    const h = Math.min(dt, 1 / 30);
    for (const k of Object.keys(target) as (keyof Pose)[]) {
      const v = (this.vel[k] ?? 0) + ((target[k] - this.cur[k]) * stiff - (this.vel[k] ?? 0) * damp) * h;
      this.vel[k] = v;
      this.cur[k] += v * h;
    }
    return this.cur;
  }
}

/** 천·머리카락: 몸이 내달리거나 멈추면 반대로 출렁인다 */
export class Cloth {
  private ang: number[] = []; private vel: number[] = [];
  private prev = new THREE.Vector3(); private pv = new THREE.Vector3(); private init = false;
  update(r: { root: THREE.Object3D; sway: THREE.Object3D[] }, dt: number, now: number, wind = 1) {
    const h = Math.min(Math.max(dt, 1e-4), 1 / 30);
    const p = r.root.position;
    const v = this.init ? p.clone().sub(this.prev).divideScalar(h) : new THREE.Vector3();
    const acc = this.init ? v.clone().sub(this.pv).divideScalar(h) : new THREE.Vector3();
    this.prev.copy(p); this.pv.copy(v); this.init = true;
    const fwd = new THREE.Vector3(Math.sin(r.root.rotation.y), 0, Math.cos(r.root.rotation.y));
    const spd = v.dot(fwd), accF = acc.dot(fwd), fall = v.y;
    r.sway.forEach((s, j) => {
      const sign = j % 2 ? -1 : 1; // 앞뒤 자락은 서로 반대로
      const target = Math.max(-1.1, Math.min(1.1, -spd * 0.12 * sign - accF * 0.012 + fall * 0.06 + Math.sin(now * 2.6 + j * 1.7) * 0.06 * wind));
      this.ang[j] ??= 0; this.vel[j] ??= 0;
      this.vel[j] += ((target - this.ang[j]) * 90 - this.vel[j] * 9) * h;
      this.ang[j] += this.vel[j] * h;
      s.rotation.x = this.ang[j] * (j < 2 ? 1 : 0.7);
    });
  }
}

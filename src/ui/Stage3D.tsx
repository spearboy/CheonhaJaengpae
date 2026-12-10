// 3D 전투 무대 (three.js): 관절이 있는 인물 둘이 대각선으로 마주 서서 싸운다.
// 동작은 BattleView가 주는 anim 문자열(lunge·hurt·dodge 등)과 초식 이름을 보고, 키프레임 동작 중 하나를 골라 재생한다.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { WeaponKind } from '../data/weapons';
import { FxKit, Trail, fxColor, type FxReq } from './three/fx';
import { buildFigure, toonGradient, type Look, type Rig } from './three/figure';

export type { Look };

interface Props {
  looks: [Look, Look];
  anim: [string, string];
  ko: [boolean, boolean];
  speed: number;
  anchors: [HTMLDivElement | null, HTMLDivElement | null];
  fxQueue: { current: FxReq[] };
  onFail: () => void;
}

const POS = [new THREE.Vector3(-1.7, 0, 1.5), new THREE.Vector3(1.6, 0, -1.7)];
/** 공격 한 번의 길이(초)와 주 타격 시점(비율): 보통 0.42초 중 0.43, 비기 0.8초 중 0.62 */
export const ATTACK = { normal: { dur: 0.42, hit: 0.43 }, big: { dur: 0.8, hit: 0.62 } };

/** 배경: 겹겹이 옅어지는 먹산, 소나무, 바위 */
function scenery(scene: THREE.Scene) {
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
  const pineM = new THREE.MeshToonMaterial({ color: '#3d4a3a' }), trunkM = new THREE.MeshToonMaterial({ color: '#4a3a2a' });
  for (const [x, z, s] of [[-6, -5, 1.2], [5.5, -6.5, 1.4], [-4.5, -8, 1], [7.5, -3, 1.1], [-8, -2, 1.3]] as const) {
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
    t.position.set(x, 0, z);
    t.scale.setScalar(s);
    scene.add(t);
  }
  const rockM = new THREE.MeshToonMaterial({ color: '#8b8475' });
  for (const [x, z, s] of [[-4, 0.5, 0.5], [3.8, 1.5, 0.35], [-0.5, -4, 0.6], [4.5, -2.5, 0.4]] as const) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockM);
    r.position.set(x, s * 0.4, z);
    r.rotation.set(x, z, 0);
    r.castShadow = r.receiveShadow = true;
    scene.add(r);
  }
}

// ───────── 자세와 동작 ─────────
// 자세: 왼·오른 어깨(앞으로 듦 x, 벌림 o), 팔꿈치, 엉덩이, 무릎, 몸 숙임, 몸 비틂
interface Pose { sLx: number; sLo: number; sRx: number; sRo: number; eL: number; eR: number; hL: number; hR: number; kL: number; kR: number; lean: number; twist: number }
const STANCE: Pose = { sLx: -0.95, sLo: 0.2, sRx: -0.35, sRo: 0.3, eL: -1.35, eR: -1.0, hL: -0.45, hR: 0.3, kL: 0.4, kR: 0.5, lean: 0.06, twist: 0.25 };
const P = (o: Partial<Pose>): Pose => ({ ...STANCE, ...o });
const mix = (a: Pose, b: Pose, k: number): Pose => {
  const o = { ...a };
  for (const key of Object.keys(a) as (keyof Pose)[]) o[key] = a[key] + (b[key] - a[key]) * k;
  return o;
};
const ease = (k: number) => k * k * (3 - 2 * k);

/** 키프레임: t(0~1)에 자세 p, 앞으로 나간 거리 f, 높이 u, 몸 회전 s */
interface Key { t: number; p: Pose; f: number; u?: number; s?: number }
interface Motion { keys: Key[]; hits: number[] } // hits: 타격 시점(마지막이 주 타격)
const K = (t: number, p: Partial<Pose>, f: number, u = 0, s = 0): Key => ({ t, p: P(p), f, u, s });
const H = ATTACK.normal.hit;

// 자주 쓰는 자세
const LUNGE_LEGS = { hL: -0.95, kL: 0.85, hR: 0.55, kR: 0.25, lean: 0.3 };
const BACK = K(1, {}, 0);
const START = K(0, {}, 0);

type Style = 'slash' | 'thrust' | 'punch' | 'palm' | 'throw';
const MOTIONS: Record<Style, Motion[]> = {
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
const ULT: Record<string, Motion> = {
  sword: { keys: [START, K(0.15, { hL: -1.0, kL: 1.5, hR: -0.6, kR: 1.4, sRx: -0.4, lean: 0.3 }, 0.3), K(0.4, { sRx: -3.0, eR: -0.3, sLx: -2.6, eL: -0.6, hL: -1.4, kL: 1.8, hR: -0.9, kR: 1.6 }, 1.2, 1.7, Math.PI), K(B, { sRx: -0.5, sRo: -0.3, eR: 0, ...LUNGE_LEGS, lean: 0.6 }, 2.3, 0, Math.PI * 2), K(0.8, { sRx: -0.5, ...LUNGE_LEGS, lean: 0.55 }, 2.2, 0, Math.PI * 2), K(1, {}, 0, 0, Math.PI * 2)], hits: [B] }, // 도약 내려베기
  blade: { keys: [START, K(0.12, { sRx: -1.5, sRo: 1.4, eR: -0.1, sLx: -1.5, sLo: 1.4, eL: -0.1 }, 0.4), K(B, { sRx: -1.5, sRo: 1.4, eR: -0.1, sLx: -1.5, sLo: 1.4, eL: -0.1, ...LUNGE_LEGS, lean: 0.1 }, 2.1, 0.2, Math.PI * 6), K(0.8, { sRx: -0.7, sRo: -0.3, ...LUNGE_LEGS }, 2.0, 0, Math.PI * 6), K(1, {}, 0, 0, Math.PI * 6)], hits: [0.3, 0.42, 0.52, B] }, // 회오리베기
  spear: { keys: [START, K(0.25, { sRx: -1.2, eR: -1.6, ...LUNGE_LEGS }, 2.1), ...[0.31, 0.37, 0.43, 0.49, 0.55].flatMap((t) => [K(t, { sRx: -1.6, eR: 0, ...LUNGE_LEGS, lean: 0.45 }, 2.3), K(t + 0.03, { sRx: -1.2, eR: -1.5, ...LUNGE_LEGS }, 2.15)]), K(B, { sRx: -1.6, eR: 0, ...LUNGE_LEGS, lean: 0.5 }, 2.4), BACK], hits: [0.31, 0.37, 0.43, 0.49, 0.55, B] }, // 창우
  fist: { keys: [START, K(0.2, { sRx: -0.6, eR: -2.1, sLx: -0.6, eL: -2.1, ...LUNGE_LEGS }, 1.9), ...[0.26, 0.33, 0.4, 0.47].flatMap((t, i) => [K(t, i % 2 ? { sRx: -1.55, eR: 0, sLx: -0.6, eL: -2.0, twist: 0.5, ...LUNGE_LEGS } : { sLx: -1.55, eL: 0, sRx: -0.6, eR: -2.0, twist: -0.4, ...LUNGE_LEGS }, 2.05)]), K(0.52, { sRx: 0.2, eR: -1.6, hL: -1.0, kL: 1.4, hR: 0.1, kR: 1.3, lean: 0.4 }, 2.0), K(B, { sRx: -2.9, eR: -0.6, lean: -0.2 }, 2.1, 0.6), K(0.8, { sRx: -2.6 }, 2.0, 0.2), BACK], hits: [0.26, 0.33, 0.4, 0.47, B] }, // 백보신권
  palm: { keys: [START, K(0.4, { sLx: 0.5, sLo: 0.6, eL: -1.2, sRx: 0.5, sRo: 0.6, eR: -1.2, hL: -0.9, kL: 1.2, hR: 0.4, kR: 1.0, lean: -0.15, twist: -0.3 }, -0.3), K(B, { sLx: -1.5, eL: 0, sRx: -1.5, eR: 0, sLo: 0, sRo: 0, ...LUNGE_LEGS, lean: 0.45, twist: 0 }, 1.0), K(0.85, { sLx: -1.45, sRx: -1.45, ...LUNGE_LEGS, lean: 0.4 }, 0.9), BACK], hits: [B] }, // 기를 모아 쌍장
};

/** 무공 계열(없으면 병기)에 맞는 몸놀림 */
function styleOf(family: FxReq['family'], weapon: WeaponKind | null): Style {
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
function motionOf(q: FxReq, weapon: WeaponKind | null): Motion {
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

function sample(m: Motion, k: number) {
  const ks = m.keys;
  let i = 0;
  while (i < ks.length - 2 && k > ks[i + 1].t) i++;
  const a = ks[i], b = ks[i + 1];
  const u = ease(Math.max(0, Math.min(1, (k - a.t) / Math.max(1e-4, b.t - a.t))));
  const lerp = (x = 0, y = 0) => x + (y - x) * u;
  return { pose: mix(a.p, b.p, u), f: lerp(a.f, b.f), up: lerp(a.u, b.u), spin: lerp(a.s, b.s) };
}

const GUARD = P({ sLx: -1.35, sLo: -0.25, eL: -1.7, sRx: -1.3, sRo: -0.25, eR: -1.7, hL: -0.7, kL: 1.0, hR: 0.15, kR: 1.0, lean: 0.12, twist: 0.1 });
const HURT = P({ sLx: -0.3, sLo: 0.7, eL: -0.3, sRx: -0.2, sRo: 0.7, eR: -0.3, lean: -0.4, twist: -0.2, hL: -0.2, kL: 0.3 });
const CHARGE = P({ sLx: -0.2, sLo: 0.9, sRx: -0.2, sRo: 0.9, eL: -0.6, eR: -0.6, lean: -0.15, hL: -0.5, kL: 0.8, hR: 0.4, kR: 0.8 });

/** 자세를 골격에 입힌다. 발이 땅에 닿도록 엉덩이 높이를 맞춘다 */
function applyPose(r: Rig, p: Pose, breathe: number) {
  const [aL, aR] = r.arm, [lL, lR] = r.leg;
  aL.root.rotation.set(p.sLx + breathe, 0, -p.sLo);
  aR.root.rotation.set(p.sRx - breathe, 0, p.sRo);
  aL.mid.rotation.x = p.eL;
  aR.mid.rotation.x = p.eR;
  lL.root.rotation.x = p.hL; lL.mid.rotation.x = p.kL; lL.end.rotation.x = -(p.hL + p.kL);
  lR.root.rotation.x = p.hR; lR.mid.rotation.x = p.kR; lR.end.rotation.x = -(p.hR + p.kR);
  r.torso.rotation.set(p.lean, p.twist, 0);
  const reach = (h: number, k: number) => 0.47 * Math.cos(h) + 0.447 * Math.cos(h + k);
  r.hips.position.y = Math.max(reach(p.hL, p.kL), reach(p.hR, p.kR)) + 0.09;
}

export default function Stage3D({ looks, anim, ko, speed, anchors, fxQueue, onFail }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef({ anim, ko, speed, anchors });
  live.current = { anim, ko, speed, anchors };

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch { onFail(); return; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const sky = '#ebe2cd';
    scene.background = new THREE.Color(sky);
    scene.fog = new THREE.Fog(sky, 10, 34);
    const cam = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    scene.add(new THREE.HemisphereLight('#fff8ea', '#8a7a60', 1.5));
    const sun = new THREE.DirectionalLight('#fff4e0', 1.6);
    sun.position.set(-4, 8, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 });
    sun.shadow.bias = -0.0005;
    scene.add(sun);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(45, 56), new THREE.MeshToonMaterial({ color: '#d9cdaf' }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    scenery(scene);
    const grad = toonGradient();
    const rigs = looks.map((lk, i) => {
      const plat = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.4, 0.1, 48), new THREE.MeshToonMaterial({ color: '#bfb08e' }));
      plat.position.copy(POS[i]).setY(0.0);
      plat.receiveShadow = true;
      scene.add(plat);
      const r = buildFigure(lk, grad);
      r.root.position.copy(POS[i]);
      scene.add(r.root);
      return r;
    });
    // 서로 마주 본다 (+z가 앞)
    const faceY = rigs.map((_, i) => { const d = POS[1 - i].clone().sub(POS[i]); return Math.atan2(d.x, d.z); });
    const dirTo = (i: number) => POS[1 - i].clone().sub(POS[i]).normalize();

    // 카메라: 평소 자리와 비기 때 다가가는 자리
    const camHome = new THREE.Vector3(), lookHome = new THREE.Vector3();
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      const back = w / h < 1.2 ? 2.2 : 0; // 좁은 화면에서는 뒤로 물러나 둘 다 들어오게
      camHome.set(-2.7 - back * 0.3, 2.2 + back * 0.4, 6.6 + back);
      lookHome.set(1.2 - back * 0.5, 1.0, -1.0);
      cam.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const kit = new FxKit(scene, cam);
    const trails = rigs.map(() => new Trail(scene));
    const motions: (Motion | null)[] = [null, null];
    const chest = (i: number) => rigs[i].root.position.clone().setY(looks[i].beast ? 0.85 : 1.4);
    const started: [string, number][] = [['', 0], ['', 0]];
    const v = new THREE.Vector3(), v2 = new THREE.Vector3(), look = new THREE.Vector3();
    let raf = 0, bt = 0; // bt: 전투 시계 (타격 순간에는 거의 멈춘다)
    let camPull = 0;
    const clock = new THREE.Clock();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const rawDt = Math.min(0.05, clock.getDelta());
      const now = clock.elapsedTime;
      const { anim, ko, speed, anchors } = live.current;
      const slow = kit.stop > 0 ? 0.05 : 1;
      kit.stop = Math.max(0, kit.stop - rawDt);
      const dt = rawDt * speed * slow;
      bt += dt;
      // 새 공격 → 동작을 고르고 이펙트를 예약한다
      for (const q of fxQueue.current.splice(0)) {
        const big = q.tier === 'ultimate';
        const m = looks[q.side].beast ? null : motionOf(q, looks[q.side].weapon);
        motions[q.side] = m;
        trails[q.side].color.copy(fxColor(q.natures));
        const A = big ? ATTACK.big : ATTACK.normal;
        const hits = (m?.hits ?? [A.hit]).map((h) => h * A.dur);
        const main = hits.pop()!;
        const from = POS[q.side].clone().setY(looks[q.side].beast ? 0.85 : 1.4).addScaledVector(dirTo(q.side), big ? 2.0 : 1.2);
        kit.play(q, from, chest(1 - q.side), main, hits);
      }
      kit.tick(dt);
      let pull = 0;
      rigs.forEach((r, i) => {
        if (started[i][0] !== anim[i]) {
          started[i] = [anim[i], bt];
          if (anim[i] === 'dodge' || anim[i] === 'ready') kit.dust(r.root.position.clone(), 0.7);
        }
        const a = anim[i], t = bt - started[i][1];
        const big = a.includes('big');
        const A = big ? ATTACK.big : ATTACK.normal;
        const k = Math.min(1, t / A.dur), arc = Math.sin(Math.PI * Math.min(1, t / 0.42));
        const dir = dirTo(i), base = POS[i];
        let off = 0, up = 0, spin = 0, glow = 0;
        let pose = STANCE;
        let swinging = false;
        if (a.startsWith('lunge')) {
          if (r.beast) { off = Math.sin(Math.PI * k) * (big ? 2.6 : 1.7); up = Math.sin(Math.PI * k) * 0.5; }
          else {
            const m = motions[i] ?? MOTIONS.punch[0];
            const s = sample(m, k);
            pose = s.pose; off = s.f; up = s.up; spin = s.spin;
            swinging = k > 0.1 && k < 0.8;
          }
          if (big) pull = Math.max(pull, Math.sin(Math.PI * k));
        } else if (a.startsWith('hurt')) {
          off = -arc * (a.includes('big') ? 0.7 : 0.35);
          pose = mix(STANCE, HURT, arc);
          glow = t < 0.2 ? 1 : 0;
        } else if (a === 'dodge') {
          off = -arc * 0.8; up = arc * 0.45;
          pose = mix(STANCE, P({ lean: -0.25, twist: -0.6, hL: -0.9, kL: 1.3, hR: -0.3, kR: 1.2 }), arc);
        } else if (a === 'guard') pose = mix(STANCE, GUARD, Math.sin(Math.PI * Math.min(1, t / 0.6)));
        else if (a === 'ready') { up = Math.sin(Math.PI * Math.min(1, t / 0.5)) * 0.4; pose = mix(STANCE, P({ hL: -0.9, kL: 1.4, hR: -0.6, kR: 1.3 }), Math.min(1, up * 2)); }
        else if (a === 'glow') glow = 0.6 * Math.sin(Math.PI * Math.min(1, t / 0.7));
        else if (a === 'charge') { glow = 0.5 + 0.3 * Math.sin(now * 20); pose = mix(STANCE, CHARGE, Math.min(1, t / 0.3)); }
        r.root.position.set(base.x + dir.x * off, up, base.z + dir.z * off);
        r.root.rotation.y = faceY[i] + spin;
        if (a === 'charge') r.root.position.x += Math.sin(now * 60) * 0.015;

        if (r.beast) animateTiger(r, a, k, now, i);
        else applyPose(r, pose, Math.sin(now * 2.2 + i * 2) * 0.04);
        // 천이 바람과 움직임에 날린다 (내달릴수록 뒤로 젖혀진다)
        const rush = a.startsWith('lunge') ? Math.min(1, Math.abs(off) * 0.6) : 0;
        r.sway.forEach((s, j) => { s.rotation.x = Math.sin(now * 3.2 + j * 1.7 + i) * (0.05 + rush * 0.1) + rush * 0.35 * (j % 2 ? -1 : 1) * (j < 2 ? 1 : 0.5); });
        // 쓰러짐
        const down = ko[i] ? Math.min(1, (now - (r.root.userData.koAt ??= now)) * 1.6) : 0;
        if (!ko[i]) r.root.userData.koAt = undefined;
        if (r.beast) r.root.rotation.z = down * 1.3;
        else if (down > 0) {
          r.hips.rotation.x = -down * 1.45;
          r.hips.position.y = r.hips.position.y * (1 - down) + 0.3 * down;
        } else r.hips.rotation.x = 0;
        // 궤적
        r.root.updateMatrixWorld(true);
        trails[i].update(r.tip.getWorldPosition(v), r.base.getWorldPosition(v2), swinging);

        const red = a.startsWith('hurt') && glow > 0;
        for (const m of r.mats) m.emissive.set(red ? '#c0281c' : glow > 0 ? '#e0b040' : '#000000').multiplyScalar(red ? 0.7 : glow);
        (r.aura.material as THREE.MeshBasicMaterial).opacity = a === 'charge' || a === 'glow' || (big && k < 0.6) ? 0.85 : 0;
        r.aura.scale.setScalar(1 + ((now * 1.5) % 1) * 0.6);
        // 피해 숫자·베기 자국을 놓을 화면 위치
        const anc = anchors[i];
        if (anc && el.clientWidth) {
          v.copy(r.root.position).project(cam);
          const fx = (v.x + 1) / 2 * el.clientWidth, fy = (1 - v.y) / 2 * el.clientHeight;
          v.copy(r.root.position).setY(r.height + r.root.position.y).project(cam);
          const hy = (1 - v.y) / 2 * el.clientHeight;
          const h = Math.max(40, fy - hy);
          anc.style.left = `${fx}px`; anc.style.top = `${hy}px`; anc.style.height = `${h}px`; anc.style.width = `${h * 0.6}px`;
        }
      });
      // 카메라: 비기 때 둘 사이로 다가가 낮게 잡는다
      camPull += (pull - camPull) * Math.min(1, rawDt * 6);
      const mid = POS[0].clone().lerp(POS[1], 0.5);
      cam.position.copy(camHome).lerp(new THREE.Vector3(mid.x - 3.2, 1.4, mid.z + 3.6), camPull * 0.45);
      look.copy(lookHome).lerp(mid.setY(1.1), camPull * 0.6);
      if (kit.shake > 0) { cam.position.x += (Math.random() - 0.5) * 0.14 * kit.shake; cam.position.y += (Math.random() - 0.5) * 0.14 * kit.shake; }
      cam.lookAt(look);
      renderer.render(scene, cam);
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      kit.clear();
      trails.forEach((t) => t.dispose());
      ro.disconnect();
      scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); } });
      grad.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={host} className="stage3d" aria-hidden="true" />;
}

/** 호랑이: 숨 쉬고, 덮칠 때 앞발을 뻗고 뒷발로 찬다 */
function animateTiger(r: Rig, a: string, k: number, now: number, i: number) {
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

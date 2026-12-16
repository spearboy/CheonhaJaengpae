// 3D 무인·호랑이 모형: 관절(어깨·팔꿈치·엉덩이·무릎)이 있는 골격에 옷·머리·병기를 입힌다.
// 먹선은 법선 방향으로 부풀린 뒷면 껍데기로 그려 두께가 고르다.
import * as THREE from 'three';
import type { WeaponKind } from '../../data/weapons';
import type { Nature } from '../../core/types';
import { clothMap, clothNormal, hairMap, hairNormal, skinMap, steelMap, steelRough, trimMap, woodMap, woodNormal } from './textures';
import { node, type Kit } from './kit';

// 색으로 재질을 고른다: 비단·피부·머리카락·쇠·금·나무·가죽·수놓은 테두리
const STEEL = new Set(['#dde1e6', '#8d9096']), GOLD = new Set(['#b08a2b', '#c9a227']), WOOD = new Set(['#6b4a2b', '#7a5a3a', '#8a6d3a', '#c2a066']);
const LEATHER = new Set(['#221c17', '#3b2a20', '#4a3322', '#2a1d18']), TRIM = new Set(['#efe2c4', '#e6dcc4']);
export function surface(c: string, map?: THREE.Texture): THREE.MeshStandardMaterial {
  if (map) return new THREE.MeshStandardMaterial({ map, normalMap: clothNormal(), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.8 });
  if (c === SKIN) return new THREE.MeshPhysicalMaterial({ color: c, map: skinMap(), roughness: 0.5, sheen: 0.3, sheenColor: new THREE.Color('#ffb59a') });
  if (c === INK) return new THREE.MeshStandardMaterial({ color: '#ffffff', map: hairMap(), normalMap: hairNormal(), roughness: 0.35, metalness: 0.1 });
  if (STEEL.has(c)) return new THREE.MeshStandardMaterial({ color: c, map: steelMap(), roughnessMap: steelRough(), roughness: 0.42, metalness: 0.9, envMapIntensity: 0.6 });
  if (GOLD.has(c)) return new THREE.MeshStandardMaterial({ color: c, roughness: 0.28, metalness: 1 });
  if (WOOD.has(c)) return new THREE.MeshStandardMaterial({ color: c, map: woodMap(), normalMap: woodNormal(), roughness: 0.7 });
  if (LEATHER.has(c)) return new THREE.MeshStandardMaterial({ color: c, normalMap: clothNormal(), normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.55 });
  if (TRIM.has(c)) return new THREE.MeshStandardMaterial({ map: trimMap(), roughness: 0.6, metalness: 0.1 });
  // 비단: 결과 은은한 광택
  return new THREE.MeshPhysicalMaterial({ color: c, map: clothMap(), normalMap: clothNormal(), normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.8, sheen: 0.8, sheenRoughness: 0.5, sheenColor: new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.5) });
}

export interface Look {
  gender: 'm' | 'f';
  mind?: { art: string; natures: Nature[] }; // 운용 중인 심법: 몸 주위에 그 기운이 흩날린다
  robe: string; // 옷 색
  weapon: WeaponKind | null;
  beast: boolean;
  hat: boolean; // 삿갓
  /** Blender 소품(병기·삿갓)을 쓰지 않고 예전 도형으로 (비교용) */
  plain?: boolean;
  /** 전설 병기 id: 전용 모델(L_<id>)이 있으면 그것을 쥔다 */
  legend?: string;
}

export interface Limb { root: THREE.Group; mid: THREE.Group; end: THREE.Group } // 어깨/엉덩이 → 팔꿈치/무릎 → 손/발
export interface Rig {
  root: THREE.Group; hips: THREE.Group; torso: THREE.Group; head: THREE.Group;
  arm: [Limb, Limb]; leg: [Limb, Limb]; // [왼, 오른]
  sway: THREE.Object3D[]; // 바람에 날리는 천 (띠 끝·치마·앞뒤 자락)
  tip: THREE.Object3D; base: THREE.Object3D; // 궤적을 그릴 병기 끝과 밑동 (맨손이면 주먹과 팔꿈치)
  mats: THREE.MeshStandardMaterial[]; aura: THREE.Mesh; height: number; beast: boolean;
}

export const SKIN = '#ecc9a3', INK = '#1a1511';

export function toonGradient() {
  const d = new Uint8Array([70, 140, 200, 255]);
  const t = new THREE.DataTexture(d, 4, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** 법선 방향으로 부풀린 먹선 재질 */
function outlineMat(width: number) {
  const m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * ${width.toFixed(4)};`);
  };
  return m;
}

function tigerTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#e0842c'; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#f6e7cc'; x.fillRect(0, 92, 256, 36); // 배
  x.fillStyle = '#1c1410';
  for (let i = 0; i < 14; i++) {
    const cx = 10 + i * 18 + (i % 2) * 4;
    x.beginPath();
    x.moveTo(cx, 0); x.quadraticCurveTo(cx + 10, 30, cx - 2, 70); x.lineTo(cx + 4, 70); x.quadraticCurveTo(cx + 14, 30, cx + 7, 0);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildFigure(look: Look, grad: THREE.Texture): Rig {
  const mats: THREE.MeshStandardMaterial[] = [];
  const line = outlineMat(0.018), thin = outlineMat(0.009);
  const mat = (c: string, map?: THREE.Texture) => {
    const m = surface(c, map);
    mats.push(m);
    return m;
  };
  /** 부품 하나: 색 + 먹선, 그림자도 드리운다 */
  const part = (g: THREE.BufferGeometry, color: string, parent: THREE.Object3D, x = 0, y = 0, z = 0, ol: THREE.Material | null = line, map?: THREE.Texture) => {
    const m = new THREE.Mesh(g, mat(color, map));
    m.position.set(x, y, z);
    m.castShadow = true;
    if (ol) m.add(new THREE.Mesh(g, ol));
    parent.add(m);
    return m;
  };
  const grp = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const limb = (parent: THREE.Object3D, x: number, y: number, z: number, upper: number): Limb => {
    const root = grp(parent, x, y, z);
    const mid = grp(root, 0, -upper, 0);
    const end = grp(mid, 0, -upper * 0.95, 0);
    return { root, mid, end };
  };
  const root = new THREE.Group();
  const sway: THREE.Object3D[] = [];

  if (look.beast) return buildTiger(root, part, grp, limb, mats, grad);

  const fem = look.gender === 'f';
  const robe = look.robe;
  const dark = new THREE.Color(robe).multiplyScalar(0.55).getStyle();
  const trim = fem ? '#efe2c4' : '#e6dcc4';
  const sashC = fem ? '#9a2f28' : '#2b2420';
  const W = fem ? 0.88 : 1.08; // 어깨 폭 배율 (남자는 넓게)

  const hips = grp(root, 0, 1.02, 0);
  const torso = grp(hips, 0, 0.02, 0);
  // 몸통: 허리에서 가슴·어깨로 넓어지는 회전체
  const chest = new THREE.LatheGeometry([
    new THREE.Vector2(0.24 * W, 0), new THREE.Vector2(0.26 * W, 0.18), new THREE.Vector2(0.3 * W, 0.42),
    new THREE.Vector2(0.33 * W, 0.6), new THREE.Vector2(0.24 * W, 0.72), new THREE.Vector2(0.09, 0.76),
  ], 20);
  const ch = part(chest, robe, torso);
  ch.scale.z = 0.72;
  // 교차 깃: 가슴 앞을 비스듬히 지나는 띠 두 줄
  for (const s of [-1, 1]) {
    const band = part(new THREE.BoxGeometry(0.07, 0.5, 0.02), trim, torso, s * 0.06, 0.5, 0.215, thin);
    band.rotation.z = s * 0.55;
  }
  // 허리띠 + 늘어진 띠 끝
  part(new THREE.CylinderGeometry(0.255 * W, 0.255 * W, 0.11, 20), sashC, torso, 0, 0.05, 0).scale.z = 0.75;
  for (const s of [-1, 1]) {
    const tail = grp(torso, 0.08 * s, 0.02, 0.17);
    part(new THREE.BoxGeometry(0.07, 0.42, 0.015), sashC, tail, 0, -0.2, 0, thin);
    sway.push(tail);
  }
  // 아랫자락: 허리에서 퍼지는 치마 (여자는 길고 넓게)
  const skirtLen = fem ? 0.82 : 0.58;
  const skirtG = new THREE.LatheGeometry([
    new THREE.Vector2(0.25 * W, 0), new THREE.Vector2(0.3 * W, -skirtLen * 0.4), new THREE.Vector2((fem ? 0.5 : 0.4), -skirtLen),
  ], 24);
  const skirtPivot = grp(hips, 0, 0.04, 0);
  const sk = part(skirtG, robe, skirtPivot, 0, 0, 0, line);
  sk.scale.z = 0.8;
  (sk.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  part(new THREE.CylinderGeometry(fem ? 0.505 : 0.405, fem ? 0.5 : 0.4, 0.05, 24, 1, true), dark, skirtPivot, 0, -skirtLen + 0.02, 0, null).scale.z = 0.8;
  sway.push(skirtPivot);
  // 앞뒤로 늘어진 자락: 걸음과 바람에 따로 펄럭인다
  for (const z of [1, -1]) {
    const flap = grp(hips, 0, 0.02, 0.2 * z * (fem ? 0.9 : 1));
    const fg = new THREE.PlaneGeometry(fem ? 0.36 : 0.3, skirtLen + 0.12, 1, 6);
    fg.translate(0, -(skirtLen + 0.12) / 2, 0);
    const pos = fg.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getY(i) / -(skirtLen + 0.12)) * 1.2) * 0.08 * z); // 살짝 바깥으로 휜다
    fg.computeVertexNormals();
    const fm = part(fg, z > 0 ? robe : dark, flap, 0, 0, 0, thin);
    (fm.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    part(new THREE.BoxGeometry(fem ? 0.36 : 0.3, 0.035, 0.012), trim, flap, 0, -skirtLen - 0.1, 0.0, null);
    sway.push(flap);
  }
  // 목·머리
  part(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 10), SKIN, torso, 0, 0.8, 0, thin);
  const head = grp(torso, 0, 0.98, 0);
  const skull = part(new THREE.SphereGeometry(0.2, 24, 18), SKIN, head);
  skull.scale.set(fem ? 0.92 : 1, 1.12, 0.98);
  part(new THREE.SphereGeometry(0.09, 12, 10), SKIN, head, 0, -0.12, 0.06, null).scale.set(1.2, 0.8, 1); // 턱
  for (const s of [-1, 1]) {
    part(new THREE.SphereGeometry(0.034, 10, 8), '#fbf6ec', head, 0.07 * s, 0.02, 0.172, null).scale.set(fem ? 1.15 : 1.3, fem ? 1.05 : 0.75, 0.45); // 흰자
    part(new THREE.SphereGeometry(0.02, 8, 6), INK, head, 0.068 * s, 0.018, 0.186, null).scale.set(1, fem ? 1.25 : 1, 0.5); // 눈동자
    const brow = part(new THREE.BoxGeometry(0.08, fem ? 0.012 : 0.02, 0.01), INK, head, 0.075 * s, 0.085, 0.185, null);
    brow.rotation.z = s * (fem ? -0.1 : 0.18);
    part(new THREE.SphereGeometry(0.035, 8, 6), SKIN, head, 0.2 * s, 0, 0, thin).scale.set(0.5, 1, 0.8); // 귀
  }
  part(new THREE.BoxGeometry(0.06, 0.008, 0.01), '#9a4a3a', head, 0, -0.1, 0.19, null); // 입
  const nose = part(new THREE.ConeGeometry(0.022, 0.06, 6), SKIN, head, 0, -0.03, 0.205, null); // 코
  nose.rotation.x = Math.PI / 2 + 0.3;
  // 머리카락
  const hair = part(new THREE.SphereGeometry(0.215, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.58), INK, head, 0, 0.03, -0.015);
  hair.scale.set(fem ? 0.95 : 1.03, 1.15, 1.03);
  hair.rotation.x = -0.25;
  if (fem) {
    part(new THREE.SphereGeometry(0.11, 14, 10), INK, head, 0, 0.2, -0.14); // 쪽머리
    const pin = part(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6), '#c9a227', head, 0, 0.22, -0.15, thin);
    pin.rotation.z = Math.PI / 2.3;
    const pony = grp(head, 0, 0.05, -0.18);
    part(new THREE.CapsuleGeometry(0.075, 0.55, 4, 10), INK, pony, 0, -0.35, -0.02);
    sway.push(pony);
    for (const s of [-1, 1]) part(new THREE.CapsuleGeometry(0.03, 0.28, 3, 6), INK, head, 0.17 * s, -0.1, 0.06); // 옆머리
  } else {
    part(new THREE.SphereGeometry(0.085, 12, 10), INK, head, 0, 0.27, -0.04); // 상투
    part(new THREE.TorusGeometry(0.06, 0.016, 6, 16), '#c9a227', head, 0, 0.24, -0.04, null).rotation.x = Math.PI / 2;
    part(new THREE.TorusGeometry(0.205, 0.018, 6, 30), sashC, head, 0, 0.07, -0.01, null).rotation.x = Math.PI / 2 - 0.2; // 머리띠
  }
  if (look.hat) { // 삿갓
    const hat = grp(head, 0, 0.2, 0);
    part(new THREE.ConeGeometry(0.55, 0.26, 28, 1, true), '#c2a066', hat, 0, 0.02, 0).material = mats[mats.length - 1];
    (mats[mats.length - 1]).side = THREE.DoubleSide;
    part(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 6), '#8a6d3a', hat, 0, 0.17, 0, null);
  }
  // 팔: 어깨 → 팔꿈치 → 손. 아래팔은 넓은 소매
  const arm = [-1, 1].map((s) => {
    const L = limb(torso, 0.34 * W * s, 0.63, 0, 0.33);
    part(new THREE.CapsuleGeometry(0.075, 0.24, 4, 10), robe, L.root, 0, -0.16, 0);
    const sleeve = new THREE.CylinderGeometry(0.09, 0.17, 0.34, 14, 1, true);
    const sl = part(sleeve, robe, L.mid, 0, -0.15, 0);
    (sl.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    part(new THREE.CylinderGeometry(0.172, 0.172, 0.04, 14, 1, true), trim, L.mid, 0, -0.31, 0, null);
    part(new THREE.CapsuleGeometry(0.055, 0.18, 4, 8), SKIN, L.mid, 0, -0.2, 0, thin); // 아래팔
    part(new THREE.CylinderGeometry(0.068, 0.062, 0.16, 12), '#3b2a20', L.mid, 0, -0.27, 0, thin); // 팔목 보호대
    part(new THREE.TorusGeometry(0.066, 0.008, 4, 16), '#b08a2b', L.mid, 0, -0.2, 0, null).rotation.x = Math.PI / 2;
    const hand = part(new THREE.BoxGeometry(0.1, 0.12, 0.06, 3, 3, 3), SKIN, L.end, 0, 0, 0.005);
    roundBox(hand.geometry as THREE.BoxGeometry, 0.03);
    const thumb = part(new THREE.CapsuleGeometry(0.018, 0.05, 3, 6), SKIN, L.end, -0.055 * s, 0.01, 0.03, null); // 엄지
    thumb.rotation.z = 0.6 * s;
    return L;
  }) as [Limb, Limb];
  // 다리: 바지 + 무릎 + 신
  const leg = [-1, 1].map((s) => {
    const L = limb(hips, 0.12 * s, 0, 0, 0.47);
    part(new THREE.CapsuleGeometry(0.1, 0.32, 4, 10), '#3a332c', L.root, 0, -0.23, 0);
    part(new THREE.CapsuleGeometry(0.085, 0.3, 4, 10), '#3a332c', L.mid, 0, -0.2, 0);
    part(new THREE.CylinderGeometry(0.09, 0.075, 0.12, 10), '#e8dfcc', L.mid, 0, -0.38, 0, thin); // 각반
    const shoe = part(new THREE.CapsuleGeometry(0.07, 0.16, 4, 8), '#221c17', L.end, 0, -0.02, 0.05);
    shoe.rotation.x = Math.PI / 2;
    return L;
  }) as [Limb, Limb];
  const ends = attachWeapon(look.weapon, arm, part, grp, thin) ?? { tip: grp(arm[1].end, 0, -0.06, 0), base: grp(arm[1].mid, 0, -0.1, 0) };

  const aura = makeAura(root);
  return { root, hips, torso, head, arm, leg, sway, mats, aura, height: look.hat ? 2.45 : 2.3, beast: false, ...ends };
}

export type Part = (g: THREE.BufferGeometry, color: string, parent: THREE.Object3D, x?: number, y?: number, z?: number, ol?: THREE.Material | null, map?: THREE.Texture) => THREE.Mesh;
export type Grp = (parent: THREE.Object3D, x?: number, y?: number, z?: number) => THREE.Group;

export function makeAura(root: THREE.Group) {
  const aura = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.05, 8, 40), new THREE.MeshBasicMaterial({ color: '#e0b040', transparent: true, opacity: 0 }));
  aura.rotation.x = Math.PI / 2;
  aura.position.y = 0.05;
  root.add(aura);
  return aura;
}

/** 병기: 장착한 종류대로 손에 쥔다 (팔을 앞으로 들면 날이 앞을 향한다) */
export function attachWeapon(w: WeaponKind | null, arm: [Limb, Limb], part: Part, grp: Grp, thin: THREE.Material, kit?: Kit | null, legend?: string): { tip: THREE.Object3D; base: THREE.Object3D } | null {
  const steel = '#dde1e6', wood = '#6b4a2b', gold = '#b08a2b', wrap = '#7a2a22';
  const grip = (L: Limb) => { const h = grp(L.end, 0, 0, 0.02); h.rotation.x = -1.3; return h; };
  const [aL, aR] = arm;
  // Blender 모델이 있으면 그것을 쥔다 (원점 = 쥐는 자리, 날은 -Y. tip·base 빈 노드가 들어 있다)
  if (kit && w) {
    const ends = (m: THREE.Object3D) => ({ tip: node(m, 'tip') ?? m, base: node(m, 'base') ?? m });
    const named = (n: string) => (legend && kit.get(`L_${legend}${n}`)) || null;
    switch (w) {
      case 'dualsword': {
        const a = named('_a') ?? kit.get('w_dualsword'), b = named('_b') ?? kit.get('w_dualsword');
        if (a && b) { grip(aL).add(a); grip(aR).add(b); return ends(b); }
        break;
      }
      case 'tonfa': case 'gauntlet': {
        const ms = arm.map(() => named('') ?? kit.get(`w_${w}`));
        if (ms.every(Boolean)) { arm.forEach((L, i) => L.mid.add(ms[i]!)); return null; }
        break;
      }
      case 'shield': {
        const m = named('') ?? kit.get('w_shield');
        if (m) { aL.mid.add(m); return null; }
        break;
      }
      default: {
        const m = named('') ?? kit.get(`w_${w}`);
        if (m) { grip(aR).add(m); return ends(m); }
      }
    }
  }
  /** 칼날: 끝이 뾰족한 납작한 모양 (휘면 도) */
  const bladeGeo = (len: number, wid: number, curve: number) => {
    const s = new THREE.Shape();
    s.moveTo(-wid / 2, 0);
    s.lineTo(-wid / 2 + curve * 0.3, -len * 0.9);
    s.quadraticCurveTo(curve * 0.5, -len * 1.02, wid / 2 + curve, -len * 0.82);
    s.lineTo(wid / 2, 0);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 });
    g.translate(0, 0, -0.009);
    return g;
  };
  const sword = (L: Limb, len: number, wid: number, curve = 0) => {
    const h = grip(L);
    part(new THREE.CylinderGeometry(0.025, 0.028, 0.24, 8), wrap, h, 0, 0.06, 0, thin); // 손잡이
    part(new THREE.SphereGeometry(0.035, 8, 6), gold, h, 0, 0.19, 0, null); // 칼자루 끝
    part(new THREE.BoxGeometry(wid + 0.12, 0.035, 0.07), gold, h, 0, -0.08, 0, thin); // 코등이
    part(bladeGeo(len, wid, curve), steel, h, 0, -0.1, 0, thin);
    return { tip: grp(h, curve, -0.1 - len * 0.95, 0), base: grp(h, 0, -0.16, 0) };
  };
  let ends: { tip: THREE.Object3D; base: THREE.Object3D } | null = null;
  const pole = (L: Limb, len: number) => { const h = grip(L); const p = part(new THREE.CylinderGeometry(0.03, 0.03, len, 8), wood, h, 0, -len * 0.22, 0, thin); ends = { tip: grp(p, 0, -len / 2 - 0.1, 0), base: grp(p, 0, -len * 0.15, 0) }; return p; };
  switch (w) {
    case 'sword': return sword(aR, 1.0, 0.055);
    case 'dualsword': sword(aL, 0.82, 0.05); return sword(aR, 0.82, 0.05);
    case 'greatsword': return sword(aR, 1.35, 0.16);
    case 'blade': return sword(aR, 0.95, 0.11, 0.07);
    case 'dagger': return sword(aR, 0.36, 0.06);
    case 'glaive': { const p = pole(aR, 2.2); part(bladeGeo(0.6, 0.2, 0.1), steel, p, 0, -1.05, 0, thin); part(new THREE.SphereGeometry(0.05, 8, 6), '#b0302a', p, 0, -1.05, 0, null); break; }
    case 'spear': { const p = pole(aR, 2.4); const tip = part(new THREE.ConeGeometry(0.06, 0.34, 8), steel, p, 0, -1.37, 0, thin); tip.rotation.x = Math.PI; part(new THREE.ConeGeometry(0.1, 0.2, 10), '#b0302a', p, 0, -1.12, 0, null); break; }
    case 'staff': { const p = pole(aR, 2.1); for (const y of [-1.02, 1.02]) part(new THREE.CylinderGeometry(0.036, 0.036, 0.1, 8), gold, p, 0, y, 0, null); break; }
    case 'tonfa': for (const L of arm) { const t = part(new THREE.BoxGeometry(0.05, 0.05, 0.55), wood, L.mid, 0, -0.28, 0.08, thin); t.rotation.x = 0.05; } break;
    case 'gauntlet': for (const L of arm) part(new THREE.CylinderGeometry(0.085, 0.075, 0.2, 10), '#8d9096', L.mid, 0, -0.3, 0, thin); break;
    case 'fan': { const h = grip(aR); ends = { tip: grp(h, 0, -0.45, 0), base: grp(h, 0, -0.1, 0) }; const f = part(new THREE.CylinderGeometry(0.38, 0.38, 0.015, 18, 1, false, -Math.PI * 0.4, Math.PI * 0.8), '#f1e6c8', h, 0, -0.1, 0, thin); f.rotation.z = Math.PI / 2; break; }
    case 'whip': { const h = grip(aR); ends = { tip: grp(h, 0.1, -1.5, 0.1), base: grp(h, 0, -0.4, 0.1) }; const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.1, -0.5, 0.1), new THREE.Vector3(-0.15, -1.0, 0.25), new THREE.Vector3(0.1, -1.5, 0.1)]); part(new THREE.TubeGeometry(c, 30, 0.02, 6), '#4a3322', h, 0, 0, 0, thin); break; }
    case 'shield': { const sh = part(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 24), '#7a5a3a', aL.mid, 0, -0.25, 0.14, thin); sh.rotation.x = Math.PI / 2; part(new THREE.SphereGeometry(0.07, 10, 8), gold, sh, 0, 0.05, 0, null); break; }
  }
  return ends;
}

/** 상자 모서리를 둥글린다 (손 모양) */
function roundBox(g: THREE.BoxGeometry, r: number) {
  const p = g.attributes.position;
  const { width: w, height: h, depth: d } = g.parameters;
  const v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(Math.max(-w / 2 + r, Math.min(w / 2 - r, v.x)), Math.max(-h / 2 + r, Math.min(h / 2 - r, v.y)), Math.max(-d / 2 + r, Math.min(d / 2 - r, v.z)));
    v.sub(c).normalize().multiplyScalar(r).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
}

function buildTiger(root: THREE.Group, part: Part, grp: Grp, limb: (p: THREE.Object3D, x: number, y: number, z: number, u: number) => Limb, mats: THREE.MeshStandardMaterial[], _grad: THREE.Texture): Rig {
  const tex = tigerTexture();
  const fur = '#e0842c';
  // 호랑이는 +z가 앞
  const hips = grp(root, 0, 0.82, -0.45);
  const torso = grp(root, 0, 0.88, 0.25);
  const body = part(new THREE.CapsuleGeometry(0.36, 0.8, 8, 16), fur, root, 0, 0.86, -0.08, undefined, tex);
  body.rotation.x = Math.PI / 2;
  body.scale.set(1, 1, 0.92);
  const head = grp(torso, 0, 0.22, 0.48);
  part(new THREE.SphereGeometry(0.3, 20, 16), fur, head, 0, 0, 0, undefined, tex).scale.set(1.05, 0.95, 1);
  part(new THREE.SphereGeometry(0.15, 14, 10), '#f6e7cc', head, 0, -0.08, 0.24).scale.set(1.2, 0.8, 1); // 주둥이
  part(new THREE.SphereGeometry(0.045, 8, 6), '#2a1d18', head, 0, -0.02, 0.37, null); // 코
  for (const s of [-1, 1]) {
    part(new THREE.SphereGeometry(0.04, 8, 6), '#d8b020', head, 0.11 * s, 0.08, 0.26, null);
    part(new THREE.SphereGeometry(0.018, 6, 4), '#111', head, 0.11 * s, 0.08, 0.295, null);
    part(new THREE.ConeGeometry(0.08, 0.14, 8), fur, head, 0.2 * s, 0.26, -0.02).rotation.z = -s * 0.4;
  }
  const leg = [[-1, hips], [1, hips]].map(([s, p]) => limbLeg(p as THREE.Group, s as number)) as [Limb, Limb];
  const arm = [[-1, torso], [1, torso]].map(([s, p]) => limbLeg(p as THREE.Group, s as number)) as [Limb, Limb];
  function limbLeg(p: THREE.Group, s: number) {
    const L = limb(p, 0.2 * s, 0, 0, 0.36);
    part(new THREE.CapsuleGeometry(0.11, 0.24, 4, 10), fur, L.root, 0, -0.18, 0, undefined, tex);
    part(new THREE.CapsuleGeometry(0.085, 0.24, 4, 10), fur, L.mid, 0, -0.18, 0);
    part(new THREE.SphereGeometry(0.1, 10, 8), '#f6e7cc', L.end, 0, 0.02, 0.04).scale.set(1, 0.6, 1.3);
    return L;
  }
  const tail = grp(root, 0, 0.95, -0.82);
  const tc = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.25, -0.3), new THREE.Vector3(0, 0.55, -0.45), new THREE.Vector3(0, 0.7, -0.35)]);
  part(new THREE.TubeGeometry(tc, 20, 0.05, 8), fur, tail);
  const aura = makeAura(root);
  return { root, hips, torso, head, arm, leg, sway: [tail], mats, aura, height: 1.5, beast: true, tip: grp(arm[1].end, 0, 0, 0.1), base: grp(arm[1].mid, 0, -0.1, 0) };
}

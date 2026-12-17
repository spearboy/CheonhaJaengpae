// 전투 인물의 몸: 뼈대가 있는 캐릭터 모델(Quaternius Universal Animation Library, CC0)에 무복·머리·병기를 입히고
// 만들어진 동작(달리기·구르기·검 공격·주먹·피격·쓰러짐)을 재생한다. 호랑이와 모델을 못 읽었을 때는 도형 인물을 쓴다.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { INK, SKIN, attachWeapon, buildFigure, makeAura, surface, toonGradient, type Limb, type Look, type Part, type Rig } from './figure';
import { CHARGE, Cloth, HURT, P, PoseSpring, STANCE, animateTiger, applyPose, guardOf, mix, sample, type Kind, type Motion } from './motion';
import { clothMap, clothNormal } from './textures';
import { retargetClips } from './retarget';
import { loadKit, standardMats, type Kit } from './kit';
import { handGuard, type HKey } from './handmotion';

/** 창·봉을 두 손으로 잡는 자세: 오른손은 허리 앞, 왼손은 자루 앞쪽, 끝은 상대를 향해 비스듬히 */
const HOLD: HKey = { t: 0, R: [0.3, 1.1, 0.3], D: [-0.05, 0.42, 0.9], grip: 0.55, tw: -0.25 };
const HOLD_RUN: HKey = { t: 0, R: [0.3, 1.15, 0.2], D: [0, 0.2, 1], grip: 0.5 };
const Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), QD = new THREE.Quaternion();
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), E1 = new THREE.Vector3(), E2 = new THREE.Vector3();
const clamp1 = (x: number) => Math.max(-1, Math.min(1, x));
/** 뼈를 세계 좌표 기준 회전 dq만큼 돌린다 (뼈의 축 방향을 몰라도 된다) */
function rotW(b: THREE.Object3D, dq: THREE.Quaternion) {
  b.parent!.getWorldQuaternion(Q1); b.getWorldQuaternion(Q2);
  b.quaternion.copy(Q1.invert().multiply(QD.copy(dq).multiply(Q2)));
  b.updateWorldMatrix(false, true);
}
const AX = new THREE.Quaternion(), QF = new THREE.Quaternion(), XA = new THREE.Vector3(1, 0, 0);
/** 두 마디 IK: 위(어깨·엉덩이)·가운데(팔꿈치·무릎)·끝(손·발)을 목표에 닿게 하고, 굽는 쪽을 pole로 향하게 한다 */
function ik2(up: THREE.Object3D, mid: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  up.getWorldPosition(A); mid.getWorldPosition(B); end.getWorldPosition(C);
  const lab = A.distanceTo(B), lcb = B.distanceTo(C);
  const lat = Math.max(0.01, Math.min(lab + lcb - 0.002, A.distanceTo(target)));
  const ac = C.clone().sub(A).normalize(), ab = B.clone().sub(A).normalize(), ba = A.clone().sub(B).normalize(), bc = C.clone().sub(B).normalize();
  const a0 = Math.acos(clamp1(ac.dot(ab))), b0 = Math.acos(clamp1(ba.dot(bc)));
  const a1 = Math.acos(clamp1((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat))), b1 = Math.acos(clamp1((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb)));
  N.crossVectors(ac, ab);
  if (N.lengthSq() < 1e-6) N.crossVectors(ac, pole);
  N.normalize();
  rotW(up, AX.setFromAxisAngle(N, a1 - a0));
  rotW(mid, AX.setFromAxisAngle(N, b1 - b0));
  end.getWorldPosition(C);
  E1.copy(C).sub(A).normalize(); E2.copy(target).sub(A).normalize();
  rotW(up, AX.setFromUnitVectors(E1, E2));
  // 굽는 방향 맞추기
  mid.getWorldPosition(B);
  T.copy(B).sub(A); T.addScaledVector(E2, -T.dot(E2));
  E1.copy(pole).addScaledVector(E2, -pole.dot(E2));
  if (T.lengthSq() > 1e-6 && E1.lengthSq() > 1e-6) {
    T.normalize(); E1.normalize();
    const ang = Math.atan2(N.crossVectors(T, E1).dot(E2), T.dot(E1));
    rotW(up, AX.setFromAxisAngle(E2, ang));
  }
}

export type Mode = 'idle' | 'run' | 'dash' | 'jump' | 'block' | 'hurt' | 'ko' | 'charge' | 'attack';
export interface BodyState { mode: Mode; k?: number; kind?: Kind; step?: number; motion?: Motion; speed?: number; big?: boolean }
export interface Body {
  root: THREE.Group; tip: THREE.Object3D; base: THREE.Object3D; aura: THREE.Mesh;
  height: number; beast: boolean; ghostable: boolean;
  set(st: BodyState, dt: number, now: number): void;
  tint(color: string | null, amount: number): void;
}

let lib: Promise<{ g: GLTF; clips: THREE.AnimationClip[] }> | null = null;
/** 1편 모델·동작 + 2편 동작(검 연속기·막기·돌진·갈고리·넉백·닌자 점프·던지기)을 1편 뼈대로 옮겨 붙인 것 */
const load = () => (lib ??= (async () => {
  const loader = new GLTFLoader(), base = import.meta.env.BASE_URL;
  const g = await loader.loadAsync(`${base}models/ual.gltf`);
  let extra: THREE.AnimationClip[] = [];
  try { const g2 = await loader.loadAsync(`${base}models/ual2.glb`); extra = retargetClips(g2.scene, g2.animations, g.scene); } catch { /* 2편이 없어도 1편 동작으로 돈다 */ }
  return { g, clips: [...g.animations, ...extra] };
})());
/** 쥔 병기로 정하는 몸놀림 갈래 */
function weaponKind(w: Look['weapon']): Kind | null {
  switch (w) {
    case 'sword': case 'dagger': case 'fan': case 'whip': return 'sword';
    case 'dualsword': return 'dual';
    case 'greatsword': case 'blade': return 'blade';
    case 'spear': case 'glaive': return 'spear';
    case 'staff': return 'staff';
    default: return null;
  }
}

export function createBody(look: Look): Body {
  return look.beast ? new ProcBody(look) : new AvatarBody(look);
}

// ───────── 뼈대 모델 ─────────
class AvatarBody implements Body {
  root = new THREE.Group();
  tip: THREE.Object3D = new THREE.Object3D(); base: THREE.Object3D = new THREE.Object3D();
  aura: THREE.Mesh;
  height = 2.3; beast = false; ghostable = true;
  private mats: THREE.MeshStandardMaterial[] = [];
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Record<string, THREE.AnimationAction> = {};
  private cur = '';
  private model: THREE.Object3D | null = null;
  private sway: THREE.Object3D[] = [];
  private cloth = new Cloth();
  private fallback: ProcBody | null = null;
  private look: Look;
  private armed: boolean;
  private bones: Record<string, THREE.Bone> = {};
  private guardW = 0;
  /** 손가락 뼈 (검지~새끼 × 세 마디)와 엄지 (둘째·셋째 마디) */
  private fingers: Record<'L' | 'R', THREE.Bone[][]> = { L: [], R: [] };
  private thumb: Record<'L' | 'R', THREE.Bone[]> = { L: [], R: [] };
  private rest = new Map<THREE.Bone, THREE.Quaternion>();

  constructor(look: Look) {
    this.look = look;
    this.armed = !!look.weapon && !['gauntlet', 'tonfa', 'shield'].includes(look.weapon);
    this.tip.position.set(0.3, 1.3, 0.3); this.base.position.set(0.3, 1.1, 0);
    this.root.add(this.tip, this.base);
    this.aura = makeAura(this.root);
    Promise.all([load(), look.plain ? null : loadKit()]).then(([{ g, clips }, kit]) => this.build(g, clips, kit)).catch(() => { // 모델을 못 읽으면 도형 인물로
      this.fallback = new ProcBody(look, this.root);
      this.tip = this.fallback.tip; this.base = this.fallback.base;
    });
  }

  private build(g: GLTF, clips: THREE.AnimationClip[], kit: Kit | null) {
    const look = this.look, fem = look.gender === 'f';
    const model = cloneSkinned(g.scene);
    model.updateMatrixWorld(true);
    const bone = (n: string) => model.getObjectByName(n.replace(/\./g, '')) as THREE.Bone;
    const robe = new THREE.Color(look.robe), dark = robe.clone().multiplyScalar(0.55), skin = new THREE.Color(SKIN);
    const pants = new THREE.Color('#3a332c'), shoe = new THREE.Color('#221c17');

    // 정점마다 가장 크게 따르는 뼈를 보고 칠한다: 손·얼굴은 살색, 다리는 바지, 발은 신, 몸은 무복.
    // 머리카락과 깃도 몸 표면에 직접 입혀서 몸이 움직이는 대로 자연스럽게 따라간다
    const boxes: Record<string, THREE.Box3> = {};
    const all = new THREE.Box3();
    const v = new THREE.Vector3();
    const meshes: THREE.SkinnedMesh[] = [];
    const domOf = (o: THREE.SkinnedMesh, i: number) => {
      const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
      let best = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
      return o.skeleton.bones[best]?.name ?? '';
    };
    model.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      meshes.push(o);
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        (boxes[domOf(o, i)] ??= new THREE.Box3()).expandByPoint(v);
        all.expandByPoint(v);
      }
    });
    const h = all.max.y - all.min.y;
    const hbx = boxes['DEF-head'] ?? all;
    const hc = hbx.getCenter(new THREE.Vector3()), hz = hbx.getSize(new THREE.Vector3());
    const hairC = new THREE.Color('#1c1612'), trimC = new THREE.Color('#e6dcc4');
    const k18 = h / 1.8;
    for (const o of meshes) {
      o.castShadow = true; o.frustumCulled = false;
      const geo = o.geometry.clone();
      const pos = geo.attributes.position, nor = geo.attributes.normal;
      const col = new Float32Array(pos.count * 3);
      const joint = (o.material as THREE.Material).name === 'M_Joints';
      const inv = o.matrixWorld.clone().invert();
      for (let i = 0; i < pos.count; i++) {
        const name = domOf(o, i);
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        let c = /hand|f_|thumb|head|neck/.test(name) ? skin : /foot|toe/.test(name) ? shoe : /thigh|shin/.test(name) ? pants : joint ? dark : robe;
        if (name === 'DEF-head') {
          // 머리선: 앞은 이마 위, 옆은 귀 위, 뒤는 목덜미까지
          const fr = (v.z - hbx.min.z) / hz.z;
          if (v.y > hc.y + hz.y * (-0.4 + 0.66 * fr * fr + (fem ? -0.03 : 0))) {
            c = hairC;
            const n = new THREE.Vector3().fromBufferAttribute(nor, i).transformDirection(o.matrixWorld);
            v.addScaledVector(n, 0.016 * k18 * (fem ? 1.25 : 1)).applyMatrix4(inv); // 살짝 부풀려 볼륨을 준다
            pos.setXYZ(i, v.x, v.y, v.z);
          }
        }
        col.set([c.r, c.g, c.b], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      o.geometry = geo;
      const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, map: clothMap(), normalMap: clothNormal(), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.75, sheen: 0.6, sheenRoughness: 0.5, sheenColor: robe.clone().lerp(new THREE.Color('#ffffff'), 0.5) });
      o.material = m; this.mats.push(m);
    }

    const u = h / 2.2; // 모델 길이 단위 ÷ 내 길이 단위

    const p: Part = (geo, color, parent, x = 0, y = 0, z = 0, _ol, map) => {
      const m = new THREE.Mesh(geo, surface(color, map));
      m.position.set(x, y, z); m.castShadow = true;
      this.mats.push(m.material as THREE.MeshStandardMaterial);
      parent.add(m);
      return m;
    };
    const grp = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => { const gr = new THREE.Group(); gr.position.set(x, y, z); parent.add(gr); return gr; };
    /** 뼈에 붙는 받침: 지금 자세(기본 자세)에서 세계 좌표 기준으로 놓고 뼈에 붙인다. dir를 주면 아래(-Y)가 그 방향을 향한다 */
    const holder = (b: THREE.Bone, at: THREE.Vector3, dir?: THREE.Vector3) => {
      const gr = new THREE.Group();
      gr.position.copy(at); gr.scale.setScalar(u);
      if (dir) gr.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
      model.add(gr); gr.updateMatrixWorld(true);
      b.attach(gr);
      return gr;
    };
    const bx = (n: string): THREE.Box3 | undefined => boxes[n.replace(/\./g, '')];
    const wp = (n: string) => bone(n).getWorldPosition(new THREE.Vector3());
    const center = (b: THREE.Box3) => b.getCenter(new THREE.Vector3()), size = (b: THREE.Box3) => b.getSize(new THREE.Vector3());

    // ── 머리: 얼굴·머리카락·삿갓
    const hb = bx('DEF-head') ?? new THREE.Box3().setFromCenterAndSize(wp('DEF-head').add(new THREE.Vector3(0, 0.1, 0)), new THREE.Vector3(0.18, 0.24, 0.2));
    const hs = size(hb);
    const head = holder(bone('DEF-head'), center(hb));
    const R = hs.x / 2 / u, f = R / 0.2, fz = hs.z / 2 / u, hy = hs.y / 2 / u;
    for (const s of [-1, 1]) {
      p(new THREE.SphereGeometry(0.034 * f, 10, 8), '#fbf6ec', head, 0.075 * f * s, 0.02 * f, fz * 0.9).scale.set(fem ? 1.15 : 1.3, fem ? 1.05 : 0.75, 0.45);
      p(new THREE.SphereGeometry(0.02 * f, 8, 6), INK, head, 0.073 * f * s, 0.018 * f, fz * 0.9 + 0.016 * f).scale.set(1, fem ? 1.25 : 1, 0.5);
      p(new THREE.BoxGeometry(0.085 * f, (fem ? 0.012 : 0.02) * f, 0.012), '#1a1511', head, 0.078 * f * s, 0.085 * f, fz * 0.9 + 0.01).rotation.z = s * (fem ? -0.1 : 0.18);
    }
    p(new THREE.BoxGeometry(0.06 * f, 0.01 * f, 0.01), '#9a4a3a', head, 0, -0.11 * f, fz * 0.88);
    if (fem) {
      p(new THREE.SphereGeometry(0.11 * f, 14, 10), INK, head, 0, hy * 0.95, -0.12 * f);
      p(new THREE.CylinderGeometry(0.012, 0.012, 0.36 * f, 6), '#c9a227', head, 0, hy * 0.98, -0.13 * f).rotation.z = Math.PI / 2.3;
      const pony = grp(head, 0, 0.05 * f, -fz * 0.9);
      p(new THREE.CapsuleGeometry(0.07 * f, 0.6 * f, 4, 10), INK, pony, 0, -0.38 * f, -0.03);
      this.sway.push(pony);
      for (const s of [-1, 1]) p(new THREE.CapsuleGeometry(0.03 * f, 0.3 * f, 3, 6), INK, head, R * 0.92 * s, -0.1 * f, 0.04 * f);
    } else {
      p(new THREE.SphereGeometry(0.085 * f, 12, 10), INK, head, 0, hy * 1.12, -0.04 * f);
      p(new THREE.TorusGeometry(0.06 * f, 0.016, 6, 16), '#c9a227', head, 0, hy * 1.0, -0.04 * f).rotation.x = Math.PI / 2;
    }
    const kitHat = look.hat ? kit?.get('hat') : null;
    if (kitHat) { // Blender 삿갓: 꼭지 0.3, 테두리 -0.06, 반지름 0.58
      kitHat.scale.setScalar(f); kitHat.position.set(0, hy * 0.95 - 0.15 * f, 0);
      head.add(kitHat); this.mats.push(...standardMats(kitHat));
    } else if (look.hat) {
      const hat = p(new THREE.ConeGeometry(0.58 * f, 0.28 * f, 28, 1, true), '#c2a066', head, 0, hy * 0.95, 0);
      (hat.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    }

    // ── 몸통: 교차 깃, 허리띠, 아랫자락
    // 깃: 목둘레를 감싸 앞에서 여미는 테두리 (가슴뼈에 붙어 몸과 함께 움직인다)
    {
      const nk = wp('DEF-neck'), cb = bx('DEF-spine.003');
      const col = holder(bone('DEF-spine.003'), new THREE.Vector3(nk.x, nk.y - 0.01 * h, nk.z));
      const cw = (cb ? cb.getSize(new THREE.Vector3()).x : 0.3 * h) / u;
      const ring = p(new THREE.TorusGeometry(cw * 0.2, 0.028, 8, 28, Math.PI * 1.5), '#e6dcc4', col, 0, 0, 0.01);
      ring.rotation.set(Math.PI / 2 - 0.5, 0, Math.PI * 0.75); ring.scale.set(1, 1.25, 1);
    }
    const hipsAt = wp('DEF-hips'), waistAt = wp('DEF-spine.001');
    const wbx = bx('DEF-spine.001') ?? bx('DEF-hips');
    const ws = wbx ? size(wbx) : new THREE.Vector3(0.3, 0.2, 0.2);
    const wr = (ws.x / 2 / u) * 1.06, wz = Math.min(1, (ws.z / ws.x) * 1.08);
    const sashC = fem ? '#9a2f28' : '#2b2420';
    const waist = holder(bone('DEF-spine.001'), waistAt);
    p(new THREE.CylinderGeometry(wr, wr, 0.13, 24), sashC, waist).scale.z = wz;
    for (const s of [-1, 1]) {
      const tail = grp(waist, 0.08 * s, -0.02, wr * wz);
      p(new THREE.BoxGeometry(0.07, 0.46, 0.015), sashC, tail, 0, -0.22, 0);
      this.sway.push(tail);
    }
    // 아랫자락: 뼈대에 스키닝된 천. 윗단은 골반을, 아래로 갈수록 좌우 허벅지를 따라가서 다리가 벌어지면 같이 늘어난다
    {
      const body = meshes[0], sk = body.skeleton;
      const iH = sk.bones.indexOf(bone('DEF-hips')), iL = sk.bones.indexOf(bone('DEF-thigh.L')), iR = sk.bones.indexOf(bone('DEF-thigh.R'));
      const kneeY = wp('DEF-shin.L').y, footY = wp('DEF-foot.L').y;
      const top = waistAt.y, bottom = fem ? footY + (kneeY - footY) * 0.25 : kneeY - (kneeY - footY) * 0.35;
      const hb2 = bx('DEF-hips'), hw = Math.max(ws.x, hb2 ? hb2.getSize(new THREE.Vector3()).x : 0), hd = Math.max(ws.z, hb2 ? hb2.getSize(new THREE.Vector3()).z : 0);
      const rx0 = hw / 2 * 1.38, rz0 = hd / 2 * 1.7, N = 28, M = 12;
      const P: number[] = [], Cc: number[] = [], SI: number[] = [], SW: number[] = [], UV: number[] = [], idx: number[] = [];
      const inv = body.matrixWorld.clone().invert();
      for (let j = 0; j <= M; j++) {
        const t = j / M, flare = 1 + t * (fem ? 1.0 : 0.75);
        for (let i = 0; i <= N; i++) {
          const a = (i / N) * Math.PI * 2;
          v.set(hipsAt.x + Math.sin(a) * rx0 * flare, top + (bottom - top) * t, hipsAt.z + Math.cos(a) * rz0 * (1 + t * 0.9)).applyMatrix4(inv);
          P.push(v.x, v.y, v.z);
          const side = Math.sin(a); // +면 왼다리 쪽
          const wl = THREE.MathUtils.smoothstep(side, -0.5, 0.5), leg = Math.min(1, Math.max(0, t - 0.05) * 1.8);
          SI.push(iH, iL, iR, 0); SW.push(1 - leg, leg * wl, leg * (1 - wl), 0);
          const c = t > 0.93 ? trimC : Math.cos(a) < -0.2 ? dark : robe; // 밑단 테두리, 뒤는 짙게
          Cc.push(c.r, c.g, c.b); UV.push(i / N * 4, t * 3);
        }
      }
      for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b2 = a + N + 1; idx.push(a, b2, a + 1, a + 1, b2, b2 + 1); }
      const g2 = new THREE.BufferGeometry();
      g2.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g2.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
      g2.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
      g2.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
      g2.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
      g2.setIndex(idx); g2.computeVertexNormals();
      const sm = new THREE.MeshPhysicalMaterial({ vertexColors: true, map: clothMap(), normalMap: clothNormal(), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.78, sheen: 0.6, sheenColor: robe.clone().lerp(new THREE.Color('#ffffff'), 0.5), side: THREE.DoubleSide });
      const skirt = new THREE.SkinnedMesh(g2, sm);
      skirt.castShadow = true; skirt.frustumCulled = false;
      body.parent!.add(skirt);
      skirt.position.copy(body.position); skirt.quaternion.copy(body.quaternion); skirt.scale.copy(body.scale);
      skirt.bind(sk, body.bindMatrix);
      this.mats.push(sm);
    }

    // ── 팔: 넓은 소매, 팔목 보호대, 병기
    const limbs = (['L', 'R'] as const).map((s) => {
      const fa = wp(`DEF-forearm.${s}`), hd = wp(`DEF-hand.${s}`);
      const dir = hd.clone().sub(fa);
      const flen = dir.length() / u;
      const mid = holder(bone(`DEF-forearm.${s}`), fa, dir);
      const sl = p(new THREE.CylinderGeometry(0.075, 0.125, flen * 0.8, 16, 1, true), look.robe, mid, 0, -flen * 0.4, 0);
      (sl.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      p(new THREE.CylinderGeometry(0.127, 0.127, 0.04, 16, 1, true), '#e6dcc4', mid, 0, -flen * 0.79, 0);
      p(new THREE.CylinderGeometry(0.062, 0.055, 0.16, 12), '#3b2a20', mid, 0, -flen * 0.86, 0);
      const end = holder(bone(`DEF-hand.${s}`), hd.clone().addScaledVector(dir.clone().normalize(), 0.06 * u), dir);
      return { root: mid, mid, end } as unknown as Limb;
    }) as [Limb, Limb];
    const ends = attachWeapon(look.weapon, limbs, p, grp, null as unknown as THREE.Material, kit, look.legend);
    if (kit) for (const L of limbs) for (const o of [L.mid, L.end]) for (const m of standardMats(o)) if (!this.mats.includes(m)) this.mats.push(m);
    this.root.remove(this.tip, this.base);
    this.tip = ends?.tip ?? grp(limbs[1].end, 0, -0.08, 0);
    this.base = ends?.base ?? grp(limbs[1].mid, 0, -0.1, 0);

    const s = 2.2 / h;
    model.scale.setScalar(s * (fem ? 0.95 : 1)); // 고르게 줄여야 IK 회전이 틀어지지 않는다
    this.root.add(model);
    this.model = model;
    for (const n of ['spine.002', 'upper_arm.L', 'forearm.L', 'hand.L', 'upper_arm.R', 'forearm.R', 'hand.R', 'thigh.R', 'shin.R', 'foot.R']) this.bones[n] = bone(`DEF-${n}`);
    for (const s of ['L', 'R'] as const) {
      this.fingers[s] = ['index', 'middle', 'ring', 'pinky'].map((f) => [1, 2, 3].map((k) => bone(`DEF-f_${f}.0${k}.${s}`)).filter(Boolean));
      for (const chain of this.fingers[s]) if (chain[0]) this.rest.set(chain[0], chain[0].quaternion.clone()); // 첫 마디의 기본 방향 (굽힘 없음)
      this.thumb[s] = [2, 3].map((k) => bone(`DEF-thumb.0${k}.${s}`)).filter(Boolean);
    }
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of clips) this.actions[clip.name] = this.mixer.clipAction(clip);
  }

  /** 상태에 맞는 동작을 고른다. scrub이 있으면 그 진행도(0~1)로 직접 맞춘다 */
  private pick(st: BodyState): { name: string; scrub?: number; once?: boolean; rate?: number } {
    const wk = weaponKind(this.look.weapon), blades = wk === 'sword' || wk === 'blade' || wk === 'dual';
    const shield = this.look.weapon === 'shield';
    const stance = shield ? { name: 'Idle_Shield_Loop' } : wk ? { name: 'Sword_Idle' } : { name: 'Punch_Enter', scrub: 0.999 };
    const k = st.k ?? 0;
    switch (st.mode) {
      case 'attack': {
        const kind = st.kind ?? 'fist', step = Math.min(2, st.step ?? 0);
        const reps = Math.min(4, st.motion?.hits.length ?? 1);
        if (blades && (kind === 'sword' || kind === 'blade' || kind === 'dual')) // 검 연속기: 1·2·3타, 비기는 연속 콤보
          return st.big ? { name: 'Sword_Regular_Combo', scrub: k } : { name: ['Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_C'][step], scrub: k };
        const rk = (k * reps) % 1, n = Math.floor(k * reps);
        // 창: 주먹 찌르기 동작을 그대로 찌르기로 쓴다 (뒷손이 밀고 앞손은 자루를 받친다). 비기는 크게 휘두른다
        if (this.look.weapon === 'spear') return st.big ? { name: 'Sword_Regular_C', scrub: k } : { name: (step + n) % 2 ? 'Punch_Cross' : 'Punch_Jab', scrub: rk };
        // 봉·대도: 검 연속기의 휘두르기를 두 손으로
        if (wk === 'spear' || wk === 'staff') return st.big ? { name: 'Sword_Regular_Combo', scrub: k } : { name: ['Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_C'][step], scrub: k };
        // 장법: 손바닥을 편 채 지르고, 비기는 두 손으로 장풍을 민다
        if (kind === 'palm') return st.big || (step === 2 && reps === 1) ? { name: 'Spell_Simple_Shoot', scrub: k } : { name: (step + n) % 2 ? 'Punch_Cross' : 'Punch_Jab', scrub: rk };
        if (kind === 'hidden') return { name: 'OverhandThrow', scrub: k };
        if (st.big || (step === 2 && reps === 1)) return { name: 'Melee_Hook', scrub: k };
        return { name: (step + n) % 2 ? 'Punch_Cross' : 'Punch_Jab', scrub: rk };
      }
      case 'block':
        if (shield) return { name: 'Shield_OneShot', scrub: 0.35 };
        if (blades) return { name: 'Sword_Block', scrub: 0.3 };
        return stance;
      case 'run': return { name: (st.speed ?? 1) > 1.25 ? 'Sprint_Loop' : 'Jog_Fwd_Loop', rate: Math.max(0.7, st.speed ?? 1) };
      case 'dash': return blades ? { name: 'Sword_Dash_RM', scrub: 0.25 + k * 0.35 } : { name: 'Sprint_Loop', scrub: 0.3 }; // 구르지 않고 몸을 숙여 내달린다
      case 'jump': return { name: 'NinjaJump_Idle_Loop' };
      case 'hurt': return st.big ? { name: 'Hit_Knockback', scrub: k } : { name: 'Hit_Chest', scrub: k };
      case 'ko': return { name: 'Death01', once: true };
      case 'charge': return { name: 'Spell_Simple_Idle_Loop' };
      default: return stance;
    }
  }

  set(st: BodyState, dt: number, now: number) {
    if (this.fallback) { this.fallback.set(st, dt, now); return; }
    if (!this.mixer || !this.model) return;
    const want = this.pick(st);
    const a = this.actions[want.name];
    if (a) {
      if (this.cur !== want.name) {
        const prev = this.actions[this.cur];
        a.reset(); a.enabled = true; a.setEffectiveWeight(1);
        a.setLoop(want.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = !!want.once;
        a.play();
        if (prev) a.crossFadeFrom(prev, st.mode === 'attack' ? 0.07 : 0.14, false);
        this.cur = want.name;
      }
      a.paused = want.scrub !== undefined;
      a.timeScale = want.rate ?? 1;
      if (want.scrub !== undefined) a.time = Math.min(0.999, Math.max(0, want.scrub)) * a.getClip().duration;
    }
    this.mixer.update(dt);
    this.handShape(st);
    // 손으로 짠 동작을 덮어쓴다: 창·봉 연속기와 잡는 자세, 장법, 병기에 맞는 막기
    const wk = weaponKind(this.look.weapon), pole = wk === 'spear' || wk === 'staff';
    const clipBlock = this.look.weapon === 'shield' || wk === 'sword' || wk === 'blade' || wk === 'dual';
    this.guardW += ((st.mode === 'block' && !clipBlock ? 1 : 0) - this.guardW) * Math.min(1, dt * 14);
    const kind = st.kind ?? wk ?? 'fist';
    if (st.mode === 'attack' && pole) { // 동작은 라이브러리 클립. 창은 날을 팔 뻗는 쪽으로 돌리고, 왼손은 자루에 붙인다
      if (this.look.weapon === 'spear') this.alignToForearm();
      this.supportHand();
    }
    else if (this.guardW > 0.02) this.applyHand(handGuard(kind, this.look.weapon), this.guardW);
    else if (pole && st.mode !== 'ko' && st.mode !== 'hurt') this.applyHand(st.mode === 'run' || st.mode === 'dash' ? HOLD_RUN : HOLD, 1); // 창은 두 손으로 비스듬히 겨눈다
    this.cloth.update({ root: this.root, sway: this.sway }, dt, now);
  }

  /** 손 모양: 병기를 쥔 손은 손가락을 말아 자루를 감싸고, 장법을 쓸 때는 손바닥을 편다.
   *  UAL 동작은 손가락이 늘 반쯤 굽은 한 자세라서, 동작을 돌린 뒤 마디마다 굽힘(로컬 X축)을 덮어쓴다 */
  private handShape(st: BodyState) {
    const w = this.look.weapon, wk = weaponKind(w);
    const twoHands = wk === 'spear' || wk === 'staff' || wk === 'dual' || w === 'greatsword' || w === 'glaive' || w === 'tonfa' || w === 'gauntlet';
    const palm = (st.kind === 'palm' && (st.mode === 'attack' || st.mode === 'charge')) || (!w && st.mode === 'charge');
    const shape = (s: 'L' | 'R'): 'grip' | 'open' | null => {
      if (st.mode === 'ko') return null;
      if (palm && (s === 'R' || !w || w === 'shield')) return 'open';
      if (w && w !== 'shield' && (s === 'R' || twoHands)) return 'grip';
      if (w === 'shield' && s === 'L') return 'grip';
      return null;
    };
    for (const s of ['L', 'R'] as const) {
      const sh = shape(s);
      if (!sh) continue;
      const bend = sh === 'grip' ? [1.15, 1.45, 1.1] : [0.05, 0.08, 0.05];
      for (const chain of this.fingers[s]) chain.forEach((b, k) => {
        if (k === 0) b.quaternion.copy(this.rest.get(b) ?? b.quaternion).multiply(QF.setFromAxisAngle(XA, bend[0])); // 첫 마디는 기본 방향에 굽힘을 더한다
        else b.quaternion.setFromAxisAngle(XA, bend[k]);
      });
      this.thumb[s].forEach((b) => b.quaternion.setFromAxisAngle(XA, sh === 'grip' ? 0.7 : 0.05));
    }
  }

  /** 찌르기: 창끝이 늘 상대(몸 앞)를 겨누게 손목을 돌린다. 팔이 뻗는 방향을 조금 섞어 지르는 맛을 살린다 */
  private alignToForearm() {
    const bn = this.bones;
    this.root.updateMatrixWorld(true);
    const fa = bn['forearm.R'].getWorldPosition(new THREE.Vector3()), hd = bn['hand.R'].getWorldPosition(new THREE.Vector3());
    const fwd = new THREE.Vector3(0, -0.08, 1).transformDirection(this.root.matrixWorld); // 몸 앞쪽(조금 아래)을 주로, 팔 방향을 섞는다
    const want = hd.sub(fa).normalize().multiplyScalar(0.45).add(fwd).normalize();
    const cur = this.tip.getWorldPosition(new THREE.Vector3()).sub(this.base.getWorldPosition(new THREE.Vector3())).normalize();
    rotW(bn['hand.R'], new THREE.Quaternion().setFromUnitVectors(cur, want));
  }

  /** 긴 자루 병기: 오른손에서 날 쪽으로 자루를 따라 조금 앞을 왼손으로 잡는다 */
  private supportHand() {
    const bn = this.bones;
    this.root.updateMatrixWorld(true);
    const tip = this.tip.getWorldPosition(new THREE.Vector3()), base = this.base.getWorldPosition(new THREE.Vector3());
    const dir = tip.sub(base).normalize();
    const hand = bn['hand.R'].getWorldPosition(new THREE.Vector3());
    const s = this.root.getWorldScale(new THREE.Vector3()).y;
    const target = hand.addScaledVector(dir, 0.42 * s);
    const pole = new THREE.Vector3(-0.6, -0.8, -0.3).transformDirection(this.root.matrixWorld);
    ik2(bn['upper_arm.L'], bn['forearm.L'], bn['hand.L'], target, pole);
  }

  /** 손·발 목표(인물 기준 좌표)를 IK로 풀어 뼈에 입힌다. w는 원래 동작과 섞는 세기 */
  private applyHand(key: HKey, w: number) {
    const bn = this.bones, root = this.root;
    root.updateMatrixWorld(true);
    const world = (v: [number, number, number]) => root.localToWorld(new THREE.Vector3(-v[0], v[1], v[2]));
    const dirW = (v: [number, number, number]) => new THREE.Vector3(-v[0], v[1], v[2]).normalize().transformDirection(root.matrixWorld);
    const used = ['spine.002', 'upper_arm.L', 'forearm.L', 'hand.L', 'upper_arm.R', 'forearm.R', 'hand.R', 'thigh.R', 'shin.R', 'foot.R'];
    const before = used.map((n) => bn[n].quaternion.clone());
    // 몸통
    if (key.tw) rotW(bn['spine.002'], AX.setFromAxisAngle(dirW([0, 1, 0]), key.tw));
    if (key.ln) rotW(bn['spine.002'], AX.setFromAxisAngle(dirW([-1, 0, 0]), key.ln));
    const down = dirW([0, -1, -0.3]);
    if (key.R) {
      ik2(bn['upper_arm.R'], bn['forearm.R'], bn['hand.R'], world(key.R), dirW([0.6, -0.8, -0.3]));
      if (key.D && this.armed) {
        const cur = this.tip.getWorldPosition(new THREE.Vector3()).sub(this.base.getWorldPosition(new THREE.Vector3())).normalize();
        rotW(bn['hand.R'], new THREE.Quaternion().setFromUnitVectors(cur, dirW(key.D)));
      }
    }
    let L = key.L ? world(key.L) : null;
    if (key.grip && key.R && key.D) L = world(key.R).addScaledVector(dirW(key.D), -key.grip); // 자루를 따라 잡는다
    if (L) ik2(bn['upper_arm.L'], bn['forearm.L'], bn['hand.L'], L, dirW([-0.6, -0.8, -0.3]));
    if (key.foot) ik2(bn['thigh.R'], bn['shin.R'], bn['foot.R'], world(key.foot), dirW([0.2, 0.3, 1]));
    void down;
    if (w < 0.999) used.forEach((n, i) => { const q = bn[n].quaternion.clone(); bn[n].quaternion.copy(before[i]).slerp(q, w); });
  }

  tint(color: string | null, amount: number) {
    if (this.fallback) { this.fallback.tint(color, amount); return; }
    for (const m of this.mats) m.emissive.set(color ?? '#000000').multiplyScalar(color ? amount : 0);
  }
}

// ───────── 도형 인물 (호랑이, 그리고 모델을 못 읽었을 때) ─────────
class ProcBody implements Body {
  root: THREE.Group; tip: THREE.Object3D; base: THREE.Object3D; aura: THREE.Mesh;
  height: number; beast: boolean; ghostable = true;
  private r: Rig;
  private spring = new PoseSpring(); private cloth = new Cloth();
  private walk = 0; private koT = 0;
  private guard;

  constructor(look: Look, into?: THREE.Group) {
    this.r = buildFigure(look, toonGradient());
    if (into) { into.add(...this.r.root.children.slice()); this.r.root = into; }
    this.root = this.r.root; this.tip = this.r.tip; this.base = this.r.base; this.aura = this.r.aura;
    this.height = this.r.height; this.beast = this.r.beast;
    this.guard = guardOf(look.weapon ? 'sword' : 'fist', look.weapon);
  }

  set(st: BodyState, dt: number, now: number) {
    const r = this.r, k = st.k ?? 0;
    this.koT = st.mode === 'ko' ? Math.min(1, this.koT + dt * 1.6) : 0;
    if (r.beast) {
      animateTiger(r, st.mode === 'attack' ? 'lunge' : st.mode === 'hurt' ? 'hurt' : '', k, now, 0);
      r.root.rotation.z = this.koT * 1.3;
    } else {
      this.walk += dt * 11 * (st.speed ?? 1);
      const gait = Math.sin(this.walk);
      let pose = STANCE;
      if (st.mode === 'attack' && st.motion) pose = sample(st.motion, k).pose;
      else if (st.mode === 'hurt') pose = mix(STANCE, HURT, Math.sin(Math.PI * k));
      else if (st.mode === 'block') pose = this.guard;
      else if (st.mode === 'charge') pose = CHARGE;
      else if (st.mode === 'dash') pose = P({ lean: 0.6, sLx: 0.6, sRx: 0.6, eL: -0.2, eR: -0.2, hL: -0.9, kL: 1.2, hR: 0.6, kR: 0.4 });
      else if (st.mode === 'jump') pose = P({ hL: -1.2, kL: 1.8, hR: -0.6, kR: 1.6, sLx: -1.8, sLo: 0.6, sRx: -1.8, sRo: 0.6, eL: -0.4, eR: -0.4 });
      else if (st.mode === 'run') pose = P({ hL: -0.7 * gait - 0.1, hR: 0.7 * gait - 0.1, kL: 0.5 + Math.max(0, gait) * 0.8, kR: 0.5 + Math.max(0, -gait) * 0.8, sLx: -0.6 + gait * 0.5, sRx: -0.6 - gait * 0.5, eL: -1.2, eR: -1.2, lean: 0.25, twist: gait * 0.15 });
      applyPose(r, this.spring.update(pose, dt), Math.sin(now * 2.2) * 0.04);
      if (this.koT > 0) { r.hips.rotation.x = -this.koT * 1.45; r.hips.position.y = r.hips.position.y * (1 - this.koT) + 0.3 * this.koT; } else r.hips.rotation.x = 0;
    }
    this.cloth.update(r, dt, now);
  }

  tint(color: string | null, amount: number) {
    for (const m of this.r.mats) m.emissive.set(color ?? '#000000').multiplyScalar(color ? amount : 0);
  }
}

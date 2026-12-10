// 전투 인물의 몸: 뼈대가 있는 캐릭터 모델(Quaternius Universal Animation Library, CC0)에 무복·머리·병기를 입히고
// 만들어진 동작(달리기·구르기·검 공격·주먹·피격·쓰러짐)을 재생한다. 호랑이와 모델을 못 읽었을 때는 도형 인물을 쓴다.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { INK, SKIN, attachWeapon, buildFigure, makeAura, surface, toonGradient, type Limb, type Look, type Part, type Rig } from './figure';
import { CHARGE, Cloth, HURT, P, PoseSpring, STANCE, animateTiger, applyPose, guardOf, mix, sample, type Kind, type Motion } from './motion';
import { clothMap, clothNormal } from './textures';

export type Mode = 'idle' | 'run' | 'dash' | 'jump' | 'block' | 'hurt' | 'ko' | 'charge' | 'attack';
export interface BodyState { mode: Mode; k?: number; kind?: Kind; step?: number; motion?: Motion; speed?: number; big?: boolean }
export interface Body {
  root: THREE.Group; tip: THREE.Object3D; base: THREE.Object3D; aura: THREE.Mesh;
  height: number; beast: boolean; ghostable: boolean;
  set(st: BodyState, dt: number, now: number): void;
  tint(color: string | null, amount: number): void;
}

let lib: Promise<GLTF> | null = null;
const load = () => (lib ??= new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/ual.gltf`));
const ARMED: Kind[] = ['sword', 'blade', 'dual', 'spear', 'staff'];

export function createBody(look: Look): Body {
  return look.beast ? new ProcBody(look) : new AvatarBody(look);
}

// ───────── 뼈대 모델 ─────────
class AvatarBody implements Body {
  root = new THREE.Group();
  tip: THREE.Object3D = new THREE.Object3D(); base: THREE.Object3D = new THREE.Object3D();
  aura: THREE.Mesh;
  height = 2.3; beast = false; ghostable = false;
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

  constructor(look: Look) {
    this.look = look;
    this.armed = !!look.weapon && !['gauntlet', 'tonfa', 'shield'].includes(look.weapon);
    this.tip.position.set(0.3, 1.3, 0.3); this.base.position.set(0.3, 1.1, 0);
    this.root.add(this.tip, this.base);
    this.aura = makeAura(this.root);
    load().then((g) => this.build(g)).catch(() => { // 모델을 못 읽으면 도형 인물로
      this.fallback = new ProcBody(look, this.root);
      this.tip = this.fallback.tip; this.base = this.fallback.base;
    });
  }

  private build(g: GLTF) {
    const look = this.look, fem = look.gender === 'f';
    const model = cloneSkinned(g.scene);
    model.updateMatrixWorld(true);
    const bone = (n: string) => model.getObjectByName(n.replace(/\./g, '')) as THREE.Bone;
    const robe = new THREE.Color(look.robe), dark = robe.clone().multiplyScalar(0.55), skin = new THREE.Color(SKIN);
    const pants = new THREE.Color('#3a332c'), shoe = new THREE.Color('#221c17');

    // 정점마다 가장 크게 따르는 뼈를 보고 색을 정한다: 손·머리는 살색, 다리는 바지, 발은 신, 나머지는 무복
    const boxes: Record<string, THREE.Box3> = {};
    const all = new THREE.Box3();
    const v = new THREE.Vector3();
    model.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      o.castShadow = true; o.frustumCulled = false;
      const geo = o.geometry.clone();
      const pos = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
      const col = new Float32Array(pos.count * 3);
      const joint = (o.material as THREE.Material).name === 'M_Joints';
      for (let i = 0; i < pos.count; i++) {
        let best = 0, bw = -1;
        for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
        const name = o.skeleton.bones[best]?.name ?? '';
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        (boxes[name] ??= new THREE.Box3()).expandByPoint(v);
        all.expandByPoint(v);
        const c = /hand|f_|thumb|head|neck/.test(name) ? skin : /foot|toe/.test(name) ? shoe : /thigh|shin/.test(name) ? pants : joint ? dark : robe;
        col.set([c.r, c.g, c.b], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      o.geometry = geo;
      const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, map: clothMap(), normalMap: clothNormal(), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.75, sheen: 0.6, sheenRoughness: 0.5, sheenColor: robe.clone().lerp(new THREE.Color('#ffffff'), 0.5) });
      o.material = m; this.mats.push(m);
    });
    const h = all.max.y - all.min.y;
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
    const hair = p(new THREE.SphereGeometry(R * 1.09, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.6), INK, head, 0, 0.02 * f, -0.02 * f);
    hair.scale.set(1, hy / R * 1.06, fz / R * 1.08); hair.rotation.x = -0.28;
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
    if (look.hat) {
      const hat = p(new THREE.ConeGeometry(0.58 * f, 0.28 * f, 28, 1, true), '#c2a066', head, 0, hy * 0.95, 0);
      (hat.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    }

    // ── 몸통: 교차 깃, 허리띠, 아랫자락
    const cb = bx('DEF-spine.003');
    const chestAt = wp('DEF-spine.003');
    const chest = holder(bone('DEF-spine.003'), chestAt);
    const cz = ((cb ? cb.max.z : chestAt.z + 0.12) - chestAt.z) / u;
    for (const s of [-1, 1]) {
      const band = p(new THREE.BoxGeometry(0.075, 0.5, 0.025), '#e6dcc4', chest, s * 0.07, 0.02, cz * 0.92);
      band.rotation.z = s * 0.55; band.rotation.x = -0.12;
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
    const hips = holder(bone('DEF-hips'), new THREE.Vector3(hipsAt.x, waistAt.y, hipsAt.z));
    const len = fem ? 0.95 : 0.7;
    const skirtPivot = grp(hips);
    const sk = p(new THREE.LatheGeometry([new THREE.Vector2(wr, 0), new THREE.Vector2(wr * 1.25, -len * 0.4), new THREE.Vector2(fem ? 0.52 : 0.44, -len)], 28), look.robe, skirtPivot);
    sk.scale.z = 0.85; (sk.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    this.sway.push(skirtPivot);
    for (const z of [1, -1]) {
      const flap = grp(hips, 0, 0, wr * wz * z);
      const fg = new THREE.PlaneGeometry(fem ? 0.36 : 0.3, len + 0.14, 1, 6);
      fg.translate(0, -(len + 0.14) / 2, 0);
      const fm = p(fg, z > 0 ? look.robe : `#${dark.getHexString()}`, flap);
      (fm.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      p(new THREE.BoxGeometry(fem ? 0.36 : 0.3, 0.04, 0.012), '#e6dcc4', flap, 0, -len - 0.12, 0);
      this.sway.push(flap);
    }

    // ── 팔: 넓은 소매, 팔목 보호대, 병기
    const limbs = (['L', 'R'] as const).map((s) => {
      const fa = wp(`DEF-forearm.${s}`), hd = wp(`DEF-hand.${s}`);
      const dir = hd.clone().sub(fa);
      const flen = dir.length() / u;
      const mid = holder(bone(`DEF-forearm.${s}`), fa, dir);
      const sl = p(new THREE.CylinderGeometry(0.085, 0.2, flen * 0.85, 16, 1, true), look.robe, mid, 0, -flen * 0.42, 0);
      (sl.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      p(new THREE.CylinderGeometry(0.202, 0.202, 0.045, 16, 1, true), '#e6dcc4', mid, 0, -flen * 0.83, 0);
      p(new THREE.CylinderGeometry(0.062, 0.055, 0.16, 12), '#3b2a20', mid, 0, -flen * 0.86, 0);
      const end = holder(bone(`DEF-hand.${s}`), hd.clone().addScaledVector(dir.clone().normalize(), 0.06 * u), dir);
      return { root: mid, mid, end } as unknown as Limb;
    }) as [Limb, Limb];
    const ends = attachWeapon(look.weapon, limbs, p, grp, null as unknown as THREE.Material);
    this.root.remove(this.tip, this.base);
    this.tip = ends?.tip ?? grp(limbs[1].end, 0, -0.08, 0);
    this.base = ends?.base ?? grp(limbs[1].mid, 0, -0.1, 0);

    const s = 2.2 / h;
    model.scale.set(s * (fem ? 0.9 : 1), s * (fem ? 0.96 : 1), s * (fem ? 0.92 : 1));
    this.root.add(model);
    this.model = model;
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of g.animations) this.actions[clip.name] = this.mixer.clipAction(clip);
  }

  /** 상태에 맞는 동작을 고른다. scrub이 있으면 그 진행도(0~1)로 직접 맞춘다 */
  private pick(st: BodyState): { name: string; scrub?: number; once?: boolean; rate?: number } {
    const stance = this.armed ? { name: 'Sword_Idle' } : { name: 'Punch_Enter', scrub: 0.999 };
    const k = st.k ?? 0;
    switch (st.mode) {
      case 'attack': {
        const reps = Math.min(4, st.motion?.hits.length ?? 1); // 연타는 동작을 그만큼 되풀이한다
        const rk = (k * reps) % 1, n = Math.floor(k * reps);
        const kind = st.kind ?? 'fist';
        if (ARMED.includes(kind) && this.armed) return { name: 'Sword_Attack', scrub: rk };
        if (kind === 'hidden') return { name: 'Spell_Simple_Shoot', scrub: rk };
        if (kind === 'palm' && (st.step === 2 || st.big) && reps === 1) return { name: 'Spell_Simple_Shoot', scrub: rk };
        return { name: ((st.step ?? 0) + n) % 2 ? 'Punch_Cross' : 'Punch_Jab', scrub: rk };
      }
      case 'run': return { name: (st.speed ?? 1) > 1.25 ? 'Sprint_Loop' : 'Jog_Fwd_Loop', rate: Math.max(0.7, st.speed ?? 1) };
      case 'dash': return { name: 'Roll', scrub: k };
      case 'jump': return { name: 'Jump_Loop' };
      case 'hurt': return { name: st.big ? 'Hit_Head' : 'Hit_Chest', scrub: k };
      case 'ko': return { name: 'Death01', once: true };
      case 'charge': return { name: 'Spell_Simple_Idle_Loop' };
      default: return stance; // idle·block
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
    // 막기: 몸을 낮추고 앞으로 숙인다
    const g = st.mode === 'block' ? 1 : 0;
    this.model.rotation.x += (g * 0.16 - this.model.rotation.x) * Math.min(1, dt * 12);
    this.model.position.y += (-g * 0.1 - this.model.position.y) * Math.min(1, dt * 12);
    this.cloth.update({ root: this.root, sway: this.sway }, dt, now);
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

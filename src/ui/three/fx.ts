// 무공 이펙트: 계열(검·도·창·권·장·암기·독…)마다 모양, 성질(양·음·불·도·마…)마다 색이 다르다
import * as THREE from 'three';
import type { Family, Nature } from '../../core/types';
import { brushArc, flameTex, smokeTex } from './textures';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface FxReq {
  side: 0 | 1;
  family: Family | 'item';
  natures: Nature[];
  tier?: string;
  miss?: boolean;
  crit?: boolean;
  move?: string; // 초식 이름 (동작 고르기)
  art?: string; // 무공 이름 (전용 이펙트 고르기)
}

/** 이펙트 하나: 매 프레임 update가 false를 돌려주면 치운다 */
export interface Fx { update: (dt: number) => boolean; dispose: () => void }

// 밝은 한지 배경에서도 보이도록 진한 색을 쓴다
const NATURE_COLOR: [Nature, string][] = [
  ['demonic', '#b0101f'], ['yang', '#ff5a00'], ['yin', '#1f8fff'], ['buddhist', '#e0a000'],
  ['taoist', '#10a890'], ['righteous', '#3a6fe0'], ['soft', '#2fa050'], ['hard', '#b8601f'],
];
export const fxColor = (n: Nature[]) => new THREE.Color(NATURE_COLOR.find(([k]) => n.includes(k))?.[1] ?? '#c87a10');

/** 빛나는 재질: 색을 밝기 1 넘게(HDR) 올려 블룸이 이펙트에만 걸리게 한다 */
const glowMat = (c: THREE.Color, opacity = 1, hdr = 2.6) =>
  new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(hdr), transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

let soft: THREE.Texture | null = null;
/** 가장자리가 부드럽게 사라지는 둥근 입자 */
function softTex() {
  if (soft) return soft;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  soft = new THREE.CanvasTexture(c);
  return soft;
}
let splat: THREE.Texture | null = null;
/** 먹물 자국: 가운데 덩어리 + 흩어진 방울 */
function splatTex() {
  if (splat) return splat;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#000';
  const blob = (cx: number, cy: number, r: number) => { x.beginPath(); for (let a = 0; a <= 24; a++) { const t = (a / 24) * Math.PI * 2, rr = r * (0.75 + Math.random() * 0.4); x.lineTo(cx + Math.cos(t) * rr, cy + Math.sin(t) * rr); } x.fill(); };
  blob(64, 64, 26);
  for (let i = 0; i < 22; i++) { const t = Math.random() * Math.PI * 2, d = 28 + Math.random() * 30; blob(64 + Math.cos(t) * d, 64 + Math.sin(t) * d, 2 + Math.random() * 6); }
  splat = new THREE.CanvasTexture(c);
  return splat;
}
const INK_C = new THREE.Color('#1a1410');

/** 플립북: public/fx/<이름>.png (4×4칸, 흰색 + 투명도). scripts/fx/make_flipbooks.py가 만든다 */
export type Sheet = 'burst' | 'smoke' | 'flame' | 'arc';
const sheets = new Map<Sheet, THREE.Texture>();
function sheetTex(name: Sheet) {
  let t = sheets.get(name);
  if (!t) {
    t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}fx/${name}.png`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(0.25, 0.25);
    sheets.set(name, t);
  }
  const c = t.clone(); // 칸 위치(offset)만 따로 쓴다. 그림은 함께 쓴다
  c.repeat.set(0.25, 0.25);
  return c;
}

/** 무공의 성격: 이름에서 먼저 찾고, 없으면 성질로 정한다. 무공마다 전용 이펙트를 붙인다 */
export type Flavor = 'dragon' | 'taiji' | 'finger' | 'ice' | 'fire' | 'petal' | 'thunder' | 'sound' | 'lotus' | 'blood' | 'poison' | 'wind';
const FLAVOR_NAME: [Flavor, RegExp][] = [
  ['dragon', /항룡|도룡|흑룡|용왕|천룡|해룡|비룡|룡/], ['taiji', /태극|양의|음양/], ['finger', /지$|지법|일양지|육맥|탄지/],
  ['ice', /빙|설봉|한빙|현명/], ['petal', /매화|화우|산화|낙화/], ['fire', /염|성화|열양|천양|화염|백염/],
  ['thunder', /뇌|벼락|섬전|전광/], ['sound', /사자후|음공|음파|음풍/], ['lotus', /나한|금강|반야|여래|달마|소림/],
  ['blood', /혈|천마|흡성|흡혈/], ['poison', /독/],
];
export function flavorOf(art: string | undefined, natures: Nature[]): Flavor {
  for (const [f, re] of FLAVOR_NAME) if (art && re.test(art)) return f;
  if (natures.includes('demonic')) return 'blood';
  if (natures.includes('yang')) return 'fire';
  if (natures.includes('yin')) return 'ice';
  if (natures.includes('buddhist')) return 'lotus';
  if (natures.includes('taoist')) return 'taiji';
  return 'wind';
}
let taijiT: THREE.Texture | null = null;
function taijiTex() {
  if (taijiT) return taijiT;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.translate(64, 64);
  x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 0, 60, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#1a1410'; x.beginPath(); x.arc(0, 0, 60, -Math.PI / 2, Math.PI / 2); x.arc(0, 30, 30, Math.PI / 2, -Math.PI / 2, true); x.arc(0, -30, 30, Math.PI / 2, -Math.PI / 2); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 30, 9, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#1a1410'; x.beginPath(); x.arc(0, -30, 9, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#1a1410'; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 60, 0, Math.PI * 2); x.stroke();
  taijiT = new THREE.CanvasTexture(c);
  return taijiT;
}

/** 무기 끝이 지나간 자리를 따라 그리는 궤적 리본 */
export class Trail {
  private n = 16;
  private pts: THREE.Vector3[] = [];
  mesh: THREE.Mesh;
  private pos: Float32Array; private col: Float32Array;
  color = new THREE.Color('#ffffff');
  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.n * 2 * 3);
    this.col = new Float32Array(this.n * 2 * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    const idx: number[] = [];
    for (let i = 0; i < this.n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.6, 2.6, 2.6), transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }
  /** active일 때 새 점을 쌓고, 아니면 끝으로 모아 사라지게 한다 */
  update(tip: THREE.Vector3, base: THREE.Vector3, active: boolean) {
    if (active) { this.pts.unshift(tip.clone(), base.clone()); }
    else if (this.pts.length) { this.pts.splice(-2, 2); }
    if (this.pts.length > this.n * 2) this.pts.length = this.n * 2;
    const m = this.pts.length / 2;
    for (let i = 0; i < this.n; i++) {
      const j = Math.min(i, Math.max(0, m - 1));
      const a = this.pts[j * 2] ?? tip, b = this.pts[j * 2 + 1] ?? base;
      this.pos.set([a.x, a.y, a.z, b.x, b.y, b.z], i * 6);
      const al = m ? Math.max(0, 1 - i / m) * 0.85 : 0;
      this.col.set([this.color.r, this.color.g, this.color.b, al, this.color.r, this.color.g, this.color.b, al * 0.15], i * 8);
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

/** 이펙트를 만드는 도구 상자: 장면·카메라와 시간 배율을 안다 */
export class FxKit {
  list: Fx[] = [];
  shake = 0;
  stop = 0; // 타격 순간 잠깐 멈춤(초)
  private timers: { t: number; fn: () => void }[] = [];
  later(t: number, fn: () => void) { this.timers.push({ t, fn }); }
  scene: THREE.Scene;
  cam: THREE.Camera;
  constructor(scene: THREE.Scene, cam: THREE.Camera) { this.scene = scene; this.cam = cam; }

  private add(obj: THREE.Object3D, life: number, step: (k: number, obj: THREE.Object3D) => void, delay = 0) {
    let t = -delay;
    obj.visible = false;
    this.scene.add(obj);
    this.list.push({
      update: (dt) => {
        t += dt;
        if (t < 0) return true;
        obj.visible = true;
        const k = Math.min(1, t / life);
        step(k, obj);
        return k < 1;
      },
      dispose: () => {
        this.scene.remove(obj);
        obj.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
      },
    });
  }

  tick(dt: number) {
    this.timers = this.timers.filter((x) => { x.t -= dt; if (x.t <= 0) { x.fn(); return false; } return true; });
    this.list = this.list.filter((f) => { const alive = f.update(dt); if (!alive) f.dispose(); return alive; });
    this.shake = Math.max(0, this.shake - dt * 3);
  }

  clear() { this.list.forEach((f) => f.dispose()); this.list = []; }

  /** 플립북 한 번 재생: 카메라를 보는 판에 16칸을 차례로. add면 빛처럼 더하고(섬광·불꽃), 아니면 덮는다(연기) */
  flip(name: Sheet, at: THREE.Vector3, c: THREE.Color | string, size = 1, life = 0.4, delay = 0, opts: { add?: boolean; hdr?: number; rot?: number; rise?: number; opacity?: number; loops?: number } = {}) {
    const { add = true, hdr = 2.2, rot = Math.random() * Math.PI * 2, rise = 0, opacity = 1, loops = 1 } = opts;
    const tex = sheetTex(name);
    const col = new THREE.Color(c);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
      map: tex, color: add ? col.multiplyScalar(hdr) : col, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
      blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    this.add(m, life, (k, o) => {
      const f = Math.min(15, Math.floor(((k * loops) % 1) * 16));
      tex.offset.set((f % 4) * 0.25, 0.75 - Math.floor(f / 4) * 0.25);
      o.position.copy(at).add(new THREE.Vector3(0, rise * k, 0));
      o.lookAt(this.cam.position);
      o.rotateZ(rot);
    }, delay);
  }

  /** 초승달 검기: 마른 붓으로 그은 기운 + 먹빛 그림자 */
  slash(at: THREE.Vector3, c: THREE.Color, size = 1, delay = 0, tiltZ = Math.random() * Math.PI) {
    const g = new THREE.PlaneGeometry(2.4 * size, 1.2 * size);
    const qi = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(3), alphaMap: brushArc(), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    const ink = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#1a1410', alphaMap: brushArc(), transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    ink.position.set(0.04, -0.06, -0.03); ink.scale.setScalar(1.06);
    const core = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color('#fffbe8').multiplyScalar(4), alphaMap: brushArc(), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    core.scale.set(0.96, 0.9, 1);
    const grp = new THREE.Group();
    grp.add(ink, qi, core);
    this.flip('arc', at, c, 2.6 * size, 0.3, delay, { rot: tiltZ + Math.PI * 0.25, hdr: 2.6 });
    grp.position.copy(at);
    grp.lookAt(this.cam.position);
    grp.rotateZ(tiltZ);
    this.add(grp, 0.42, (k, o) => {
      o.scale.set(0.75 + k * 0.5, 0.75 + k * 0.35, 1);
      (o as THREE.Group).rotateZ(0.05);
      (qi.material as THREE.MeshBasicMaterial).opacity = Math.min(1, (1 - k) * 1.6);
      (core.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - k * 2.2);
      (ink.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
    }, delay);
  }

  /** 먹 연기: 묵직한 타격에 피어오르는 먹빛 뭉게 */
  inkPuff(at: THREE.Vector3, size = 1, delay = 0, color = '#2a2420') {
    for (let i = 0; i < 2; i++) this.flip('smoke', at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.2 * i, (Math.random() - 0.5) * 0.5).multiplyScalar(size)), color, 2.2 * size, 1.0 + i * 0.2, delay + i * 0.06, { add: false, rise: 0.5 * size, opacity: 0.75 });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color, map: smokeTex(), transparent: true, opacity: 0.5, depthWrite: false }));
      const off = new THREE.Vector3((Math.random() - 0.5) * 0.8, Math.random() * 0.6, (Math.random() - 0.5) * 0.8).multiplyScalar(size);
      const rot = (Math.random() - 0.5) * 2;
      this.add(m, 1.1, (k, o) => {
        o.position.copy(at).add(off).add(new THREE.Vector3(0, k * 0.6 * size, 0));
        o.lookAt(this.cam.position); o.rotateZ(rot * k);
        o.scale.setScalar(size * (0.6 + k * 1.6));
        ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - k) * Math.min(1, k * 8);
      }, delay + i * 0.03);
    }
  }

  /** 땅을 따라 퍼지는 충격파 */
  ring(at: THREE.Vector3, c: THREE.Color, size = 1, delay = 0, life = 0.5) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 48), glowMat(c));
    m.position.copy(at).setY(0.08);
    m.rotation.x = -Math.PI / 2;
    this.add(m, life, (k, o) => { o.scale.setScalar(0.4 + k * 2.4 * size); ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 1 - k; }, delay);
  }

  /** 맞은 자리에서 튀는 불티 */
  sparks(at: THREE.Vector3, c: THREE.Color, n = 36, power = 1, delay = 0) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), vel: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      vel.push(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).normalize().multiplyScalar((2 + Math.random() * 3) * power));
      pos.set([at.x, at.y, at.z], i * 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color: c.clone().multiplyScalar(3), size: 0.09 * power + 0.05, map: softTex(), transparent: true, depthWrite: false }));
    let last = 0;
    this.add(p, 0.55, (k) => {
      const dt = (k - last) * 0.55; last = k;
      for (let i = 0; i < n; i++) {
        vel[i].y -= 6 * dt;
        pos[i * 3] += vel[i].x * dt; pos[i * 3 + 1] += vel[i].y * dt; pos[i * 3 + 2] += vel[i].z * dt;
      }
      g.attributes.position.needsUpdate = true;
      (p.material as THREE.PointsMaterial).opacity = 1 - k;
    }, delay);
  }

  /** 빛나는 공(장력·기탄)이 날아간다 */
  orb(from: THREE.Vector3, to: THREE.Vector3, c: THREE.Color, size = 0.3, life = 0.22, delay = 0) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 12), glowMat(c, 0.9));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(size * 1.8, 16, 12), glowMat(c, 0.3));
    m.add(halo);
    this.add(m, life, (k, o) => { o.position.lerpVectors(from, to, k); o.scale.setScalar(0.6 + k * 0.6); }, delay);
  }

  /** 찌르기 기운: 공격자에서 상대까지 뻗는 빛줄기 */
  beam(from: THREE.Vector3, to: THREE.Vector3, c: THREE.Color, width = 0.06, delay = 0) {
    const len = from.distanceTo(to);
    const g = new THREE.CylinderGeometry(width, width * 0.2, len, 10);
    g.rotateX(Math.PI / 2); g.translate(0, 0, len / 2);
    const m = new THREE.Mesh(g, glowMat(c));
    m.position.copy(from);
    m.lookAt(to);
    this.add(m, 0.3, (k, o) => { o.scale.set(1 + k * 2, 1 + k * 2, Math.min(1, k * 4)); ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 1 - k; }, delay);
  }

  /** 암기: 작은 표창들이 날아간다 */
  darts(from: THREE.Vector3, to: THREE.Vector3, c: THREE.Color, n = 3, delay = 0) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), glowMat(c));
      const off = new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.4, 0);
      const a = from.clone().add(off), b = to.clone().add(off.multiplyScalar(0.3));
      this.add(m, 0.2, (k, o) => { o.position.lerpVectors(a, b, k); o.rotation.y += 0.6; o.rotation.x += 0.4; }, delay + i * 0.05);
    }
  }

  /** 독무: 퍼지는 연기 */
  cloud(at: THREE.Vector3, c: THREE.Color, delay = 0) {
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.5, depthWrite: false }));
      const p = at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.3) * 0.8, (Math.random() - 0.5) * 0.8));
      m.position.copy(p);
      this.add(m, 0.9, (k, o) => { o.scale.setScalar(0.5 + k * 1.6); o.position.y = p.y + k * 0.4; ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - k); }, delay + i * 0.04);
    }
  }

  /** 기둥처럼 솟는 빛 (비기 기 모으기) */
  pillar(at: THREE.Vector3, c: THREE.Color, life = 1) {
    const g = new THREE.CylinderGeometry(0.7, 0.9, 6, 24, 1, true);
    g.translate(0, 3, 0);
    const m = new THREE.Mesh(g, glowMat(c, 0.25));
    m.position.copy(at).setY(0);
    this.add(m, life, (k, o) => { o.scale.set(1 - k * 0.6, Math.min(1, k * 5), 1 - k * 0.6); ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.28 * (1 - k * k); });
  }

  /** 기룡: 빛구슬 사슬이 굽이치며 날아든다 (권·장·심법 비기) */
  dragon(from: THREE.Vector3, to: THREE.Vector3, c: THREE.Color, delay = 0) {
    const n = 18;
    const grp = new THREE.Group();
    const balls = Array.from({ length: n }, (_, i) => {
      const s = 0.32 * (1 - i / n) + 0.06;
      const m = new THREE.Mesh(new THREE.SphereGeometry(s, 12, 10), glowMat(i === 0 ? new THREE.Color('#ffffff') : c, 0.85));
      grp.add(m);
      return m;
    });
    const side = new THREE.Vector3().subVectors(to, from).cross(new THREE.Vector3(0, 1, 0)).normalize();
    this.add(grp, 0.7, (k) => {
      balls.forEach((m, i) => {
        const u = Math.max(0, Math.min(1, k * 1.5 - i * 0.03));
        m.position.lerpVectors(from, to, u);
        const wave = Math.sin(u * Math.PI * 3) * 0.7 * (1 - u);
        m.position.addScaledVector(side, wave);
        m.position.y += Math.sin(u * Math.PI) * 1.2;
        m.visible = u > 0 && u < 1;
      });
    }, delay);
  }

  /** 하늘에서 쏟아지는 검기 (검법 비기) */
  swordRain(at: THREE.Vector3, c: THREE.Color, delay = 0) {
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.1, 0.02), glowMat(i % 2 ? c : new THREE.Color('#ffffff')));
      const x = at.x + (Math.random() - 0.5) * 1.6, z = at.z + (Math.random() - 0.5) * 1.6;
      this.add(m, 0.28, (k, o) => { o.position.set(x, 5 - k * 4.6, z); ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = k < 0.85 ? 1 : (1 - k) * 6; }, delay + i * 0.045);
    }
  }

  /** 큰 폭발 구 */
  blast(at: THREE.Vector3, c: THREE.Color, size = 1, delay = 0) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 16), glowMat(c, 0.55));
    m.position.copy(at);
    this.add(m, 0.5, (k, o) => { o.scale.setScalar(0.3 + k * 2.6 * size); ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k); }, delay);
  }

  /** 부드러운 기운 입자가 퍼진다 */
  qi(at: THREE.Vector3, c: THREE.Color, n = 24, spread = 1, delay = 0, life = 0.7) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), vel: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) { vel.push(new THREE.Vector3().randomDirection().multiplyScalar((0.6 + Math.random()) * spread)); pos.set([at.x, at.y, at.z], i * 3); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color: c.clone().multiplyScalar(2.2), size: 0.35 * spread, map: softTex(), transparent: true, depthWrite: false }));
    let last = 0;
    this.add(p, life, (k) => {
      const dt = (k - last) * life; last = k;
      for (let i = 0; i < n; i++) { pos[i * 3] += vel[i].x * dt; pos[i * 3 + 1] += vel[i].y * dt + 0.3 * dt; pos[i * 3 + 2] += vel[i].z * dt; vel[i].multiplyScalar(0.94); }
      g.attributes.position.needsUpdate = true;
      (p.material as THREE.PointsMaterial).opacity = 0.9 * (1 - k);
    }, delay);
  }

  /** 먹물이 튄다: 방울이 떨어져 땅에 자국을 남긴다 */
  ink(at: THREE.Vector3, dir: THREE.Vector3, n = 22, power = 1, delay = 0) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), vel: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      vel.push(dir.clone().multiplyScalar(2 + Math.random() * 2).add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3)).multiplyScalar(power));
      pos.set([at.x, at.y, at.z], i * 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color: INK_C, size: 0.13, map: softTex(), transparent: true, depthWrite: false, alphaTest: 0.05 }));
    let last = 0;
    this.add(p, 0.7, (k) => {
      const dt = (k - last) * 0.7; last = k;
      for (let i = 0; i < n; i++) {
        if (pos[i * 3 + 1] <= 0.03) continue;
        vel[i].y -= 9 * dt;
        pos[i * 3] += vel[i].x * dt; pos[i * 3 + 1] = Math.max(0.03, pos[i * 3 + 1] + vel[i].y * dt); pos[i * 3 + 2] += vel[i].z * dt;
      }
      g.attributes.position.needsUpdate = true;
      (p.material as THREE.PointsMaterial).opacity = k < 0.7 ? 1 : (1 - k) / 0.3;
    }, delay);
    this.decal(at.clone().addScaledVector(dir, 0.6).setY(0.025), 0.9 * power, delay + 0.25);
  }

  /** 땅에 번지는 먹 자국 (천천히 옅어진다) */
  decal(at: THREE.Vector3, size = 1, delay = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6 * size, 1.6 * size), new THREE.MeshBasicMaterial({ color: INK_C, alphaMap: splatTex(), transparent: true, opacity: 0.55, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.random() * Math.PI * 2;
    m.position.copy(at);
    this.add(m, 2.6, (k, o) => { o.scale.setScalar(0.6 + Math.min(1, k * 6) * 0.4); ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.55 * (k < 0.6 ? 1 : (1 - k) / 0.4); }, delay);
  }

  /** 발밑에서 이는 흙먼지 */
  dust(at: THREE.Vector3, size = 1, delay = 0) {
    this.flip('smoke', at.clone().setY(0.35 * size), '#c9b896', 1.6 * size, 0.8, delay, { add: false, rise: 0.3, opacity: 0.55 });
    this.qi(at.clone().setY(0.15), new THREE.Color('#b9a98a'), 14, 0.9 * size, delay, 0.6);
  }

  /** 위로 흩날리는 입자 (불꽃·꽃잎·피안개·서리) */
  private drift(at: THREE.Vector3, colors: string[], n: number, opts: { up?: number; spread?: number; size?: number; life?: number; delay?: number; gravity?: number; spin?: boolean; tex?: THREE.Texture; hdr?: number }) {
    const { up = 1, spread = 1, size = 0.18, life = 0.9, delay = 0, gravity = 0, spin = false, tex, hdr = 1 } = opts;
    const grp = new THREE.Group();
    const parts = Array.from({ length: n }, (_, i) => {
      const geo = spin ? new THREE.PlaneGeometry(size, size * 0.6) : new THREE.PlaneGeometry(size, size);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(colors[i % colors.length]).multiplyScalar(hdr), map: spin ? null : tex ?? softTex(), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      m.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.6 * spread, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6 * spread));
      const vel = new THREE.Vector3((Math.random() - 0.5) * 2.4 * spread, (0.6 + Math.random()) * up, (Math.random() - 0.5) * 2.4 * spread);
      const rot = new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      grp.add(m);
      return { m, vel, rot };
    });
    let last = 0;
    this.add(grp, life, (k) => {
      const dt = (k - last) * life; last = k;
      for (const p of parts) {
        p.vel.y -= gravity * dt; p.vel.multiplyScalar(0.97);
        p.m.position.addScaledVector(p.vel, dt);
        if (spin) { p.m.rotation.x += p.rot.x * dt; p.m.rotation.y += p.rot.y * dt; } else p.m.lookAt(this.cam.position);
        (p.m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.95;
      }
    }, delay);
  }

  /** 번개: 꺾인 빛줄기가 번쩍인다 */
  thunder(from: THREE.Vector3, to: THREE.Vector3, c: THREE.Color, delay = 0) {
    for (let b = 0; b < 3; b++) {
      const pts: THREE.Vector3[] = [];
      const top = to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 4 + Math.random() * 2, (Math.random() - 0.5) * 2));
      const start = b === 0 ? from : top;
      for (let i = 0; i <= 10; i++) pts.push(start.clone().lerp(to, i / 10).add(i && i < 10 ? new THREE.Vector3().randomDirection().multiplyScalar(0.35) : new THREE.Vector3()));
      const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0), 40, 0.035, 5), glowMat(b ? new THREE.Color('#fffbe0') : c));
      this.add(line, 0.28, (k, o) => { o.visible = Math.random() > 0.25; ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 1 - k; }, delay + b * 0.04);
    }
    this.blast(to, new THREE.Color('#fff6c0'), 0.5, delay);
  }

  /** 음파: 공격자에게서 퍼지는 겹 고리 */
  sound(from: THREE.Vector3, dir: THREE.Vector3, c: THREE.Color, delay = 0) {
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.03, 6, 40), glowMat(c, 0.8));
      const start = from.clone();
      this.add(m, 0.5, (k, o) => {
        o.position.copy(start).addScaledVector(dir, k * 4);
        o.lookAt(o.position.clone().add(dir));
        o.scale.setScalar(1 + k * 3);
        ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
      }, delay + i * 0.07);
    }
  }

  /** 연꽃: 발밑에 피어나는 꽃잎 고리 */
  lotus(at: THREE.Vector3, c: THREE.Color, size = 1, delay = 0) {
    const grp = new THREE.Group();
    grp.position.copy(at).setY(0.06);
    for (let i = 0; i < 10; i++) {
      const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.quadraticCurveTo(0.25, 0.4, 0, 0.9); shape.quadraticCurveTo(-0.25, 0.4, 0, 0);
      const pm = new THREE.Mesh(new THREE.ShapeGeometry(shape), glowMat(i % 2 ? c : new THREE.Color('#ffe9c8'), 0.85));
      const holder = new THREE.Group(); holder.rotation.y = (i / 10) * Math.PI * 2; pm.rotation.x = -1.1; holder.add(pm); grp.add(holder);
    }
    this.add(grp, 0.9, (k, o) => {
      o.scale.setScalar(size * (0.3 + Math.min(1, k * 3) * 0.9));
      o.rotation.y += 0.02;
      o.traverse((m) => { if (m instanceof THREE.Mesh) (m.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k); });
    }, delay);
  }

  /** 태극: 둘 사이에 도는 음양 원반 */
  taiji(at: THREE.Vector3, size = 1, delay = 0) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48), new THREE.MeshBasicMaterial({ map: taijiTex(), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    m.position.copy(at);
    m.lookAt(this.cam.position);
    this.add(m, 0.7, (k, o) => { o.rotateZ(0.25); o.scale.setScalar(size * (0.4 + k * 1.2)); ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k * k); }, delay);
  }

  /** 얼음 조각이 터져 나간다 */
  ice(at: THREE.Vector3, size = 1, delay = 0) {
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.07 * size, 0.5 * size, 5), new THREE.MeshBasicMaterial({ color: i % 3 ? '#bfe6ff' : '#ffffff', transparent: true, depthWrite: false }));
      const dir = new THREE.Vector3().randomDirection(); dir.y = Math.abs(dir.y) * 0.8;
      const start = at.clone();
      m.lookAt(start.clone().add(dir)); m.rotateX(Math.PI / 2);
      this.add(m, 0.6, (k, o) => { o.position.copy(start).addScaledVector(dir, (1 - (1 - k) ** 3) * 1.4 * size); ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = k < 0.6 ? 1 : (1 - k) / 0.4; }, delay);
    }
    this.ring(at, new THREE.Color('#a8dcff'), size, delay, 0.6);
  }

  /** 지법: 손끝에서 곧게 뻗는 가는 기운 */
  finger(from: THREE.Vector3, to: THREE.Vector3, c: THREE.Color, n = 1, delay = 0) {
    for (let i = 0; i < n; i++) {
      this.beam(from.clone().add(new THREE.Vector3(0, (i - (n - 1) / 2) * 0.12, 0)), to, c, 0.025, delay + i * 0.05);
      this.beam(from.clone().add(new THREE.Vector3(0, (i - (n - 1) / 2) * 0.12, 0)), to, new THREE.Color('#ffffff'), 0.01, delay + i * 0.05);
    }
  }

  /** 금빛 용: 기룡을 더 굵고 길게 */
  goldDragon(from: THREE.Vector3, to: THREE.Vector3, delay = 0) {
    this.dragon(from, to, new THREE.Color('#e0a800'), delay);
    this.dragon(from.clone().add(new THREE.Vector3(0, 0.4, 0)), to, new THREE.Color('#ffd84a'), delay + 0.08);
  }

  /** 잔상: 몸의 반투명한 그림자가 남았다가 사라진다 (도형은 원본과 함께 쓰므로 재질만 버린다) */
  ghost(src: THREE.Object3D, c: THREE.Color, life = 0.32) {
    // 뼈대 인물은 뼈까지 복제해 그 순간의 자세를 굳힌다
    let skinned = false; src.traverse((o) => { if (o instanceof THREE.SkinnedMesh) skinned = true; });
    const g = skinned ? cloneSkinned(src) : src.clone(true);
    g.matrixAutoUpdate = true;
    const mat = new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.6), transparent: true, opacity: 0.32, depthWrite: false });
    g.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = mat; o.castShadow = false; } });
    if (skinned) g.updateMatrixWorld(true);
    this.scene.add(g);
    let t = 0;
    this.list.push({ update: (dt) => { t += dt; mat.opacity = 0.32 * Math.max(0, 1 - t / life); return t < life; }, dispose: () => { this.scene.remove(g); mat.dispose(); } });
  }

  /** 무공의 기운이 계속 흩날린다: 휘두르는 병기 끝이나 몸 주위에서 조금씩 (매화 꽃잎, 검붉은 마기, 불티, 서리…) */
  ambient(f: Flavor, at: THREE.Vector3, n = 1) {
    switch (f) {
      case 'petal': this.drift(at, ['#f4a7b9', '#ffd1dc', '#e8708c', '#ffffff'], 2 * n, { up: 0.5, spread: 0.9, size: 0.11, life: 1.6, gravity: 0.9, spin: true }); break;
      case 'blood': this.drift(at, ['#5a0010', '#8a0a18', '#1a0006'], 2 * n, { up: 1.0, spread: 0.5, size: 0.34, life: 1.1, tex: smokeTex() }); if (Math.random() < 0.4) this.drift(at, ['#ff2030'], n, { up: 1.4, spread: 0.4, size: 0.06, life: 0.8, hdr: 3 }); break;
      case 'fire': this.drift(at, ['#ff6a00', '#ffb000'], 2 * n, { up: 1.6, spread: 0.4, size: 0.2, life: 0.6, tex: flameTex(), hdr: 3 }); break;
      case 'ice': this.drift(at, ['#ffffff', '#cfeaff'], 2 * n, { up: -0.2, spread: 0.6, size: 0.07, life: 1.2, gravity: 0.5, hdr: 1.6 }); break;
      case 'dragon': case 'lotus': this.drift(at, ['#ffd84a', '#e0a800'], n, { up: 1.0, spread: 0.5, size: 0.07, life: 1.0, hdr: 3 }); break;
      case 'thunder': this.drift(at, ['#fff27a'], n, { up: 0.6, spread: 1.2, size: 0.05, life: 0.25, hdr: 4 }); break;
      case 'poison': this.drift(at, ['#4a9a3a', '#2f6b2a'], n, { up: 0.5, spread: 0.5, size: 0.3, life: 1.0, tex: smokeTex() }); break;
      case 'taiji': this.drift(at, ['#ffffff', '#1a1410'], n, { up: 0.5, spread: 0.6, size: 0.07, life: 0.9 }); break;
      default: break; // 지법·음공·바람은 평소엔 보이지 않는다
    }
  }

  /** 무공 전용 이펙트 */
  private flavor(f: Flavor, r: FxReq, from: THREE.Vector3, to: THREE.Vector3, at: number, big: boolean) {
    const c = fxColor(r.natures), dir = to.clone().sub(from).normalize();
    const s = big ? 1.6 : r.tier === 'finisher' ? 1.2 : 0.8;
    switch (f) {
      case 'dragon': if (big || r.tier === 'finisher') this.goldDragon(from, to, at - 0.4); this.drift(to, ['#ffd84a', '#e0a800'], Math.round(16 * s), { delay: at, up: 1.5, hdr: 2.5 }); break;
      case 'taiji': this.taiji(from.clone().lerp(to, 0.6), s, at - 0.1); break;
      case 'finger': this.finger(from, to, c, big ? 6 : r.tier === 'finisher' ? 3 : 1, at - 0.08); break;
      case 'ice': this.ice(to, s, at); this.drift(to, ['#ffffff', '#d8f0ff'], Math.round(18 * s), { delay: at, up: 0.4, gravity: 1, size: 0.12, hdr: 1.8 }); this.inkPuff(to, 0.7 * s, at, '#cfe8f5'); break;
      case 'fire': for (let i = 0; i < 3; i++) this.flip('flame', to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.3 * s, (Math.random() - 0.5) * 0.6)), i ? '#ff8a1a' : '#ff4a00', 1.6 * s, 0.7, at + i * 0.05, { rot: 0, loops: 2, hdr: 2.6 });
        this.drift(to, ['#ff6a00', '#ffb000', '#ff3000'], Math.round(30 * s), { delay: at, up: 2.4, size: 0.42 * s, life: 0.8, tex: flameTex(), hdr: 3 }); this.inkPuff(to, 0.8 * s, at + 0.1, '#3a2a20'); break;
      case 'petal': this.drift(to, ['#f4a7b9', '#ffd1dc', '#e8708c'], Math.round(30 * s), { delay: at, up: 1.2, spread: 1.6, size: 0.14, life: 1.4, gravity: 0.8, spin: true }); break;
      case 'thunder': this.thunder(from, to, new THREE.Color('#ffe14a'), at - 0.02); break;
      case 'sound': this.sound(from, dir, c, at - 0.2); break;
      case 'lotus': this.lotus(big ? from : to, new THREE.Color('#e0a000'), s, at - (big ? 0.3 : 0)); break;
      case 'blood': this.drift(to, ['#7a0010', '#b0101f', '#3a0008'], Math.round(24 * s), { delay: at, up: 0.8, size: 0.4 * s, life: 1.0 }); this.inkPuff(to, s, at, '#4a0008'); break;
      case 'poison': this.cloud(to, new THREE.Color('#5fbf4a'), at); break;
      case 'wind': this.drift(to, ['#e8e0cc', '#cfc4a8'], Math.round(10 * s), { delay: at, up: 0.6, spread: 2, size: 0.25 }); break;
    }
  }

  /** 타격 순간: 화면 멈춤·흔들림 */
  private impactAt(t: number, stop: number, shake: number) {
    this.later(t, () => { this.stop = Math.max(this.stop, stop); this.shake = Math.max(this.shake, shake); });
  }

  /** 공격 하나를 계열·성질에 맞는 이펙트로 바꾼다. from/to는 공격자·상대의 가슴 위치 */
  play(r: FxReq, from: THREE.Vector3, to: THREE.Vector3, impact: number, extraHits: number[] = []) {
    const c = fxColor(r.natures);
    const dir = to.clone().sub(from).setY(0).normalize();
    // 연타의 앞선 타격들: 작은 불티·먹물·충격
    if (!r.miss) for (const t of extraHits) {
      this.sparks(to, c, 14, 0.8, t);
      this.ink(to, dir, 8, 0.6, t);
      if (r.family === 'sword' || r.family === 'blade') this.slash(to, c, 0.8, t);
      else this.ring(to, c, 0.6, t, 0.35);
      this.impactAt(t, 0.035, 0.3);
    }
    const big = r.tier === 'ultimate', fin = r.tier === 'finisher';
    const hitAt = r.miss ? to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 0.4, (Math.random() - 0.5) * 1.5)) : to;
    const size = big ? 1.8 : fin ? 1.35 : 1;
    switch (r.family) {
      case 'sword':
        this.slash(hitAt, c, size, impact);
        if (fin || big) this.slash(hitAt, c, size * 0.85, impact + 0.08, Math.random() * Math.PI);
        if (big) this.swordRain(to, c, impact - 0.1);
        break;
      case 'blade':
        this.slash(hitAt, c, size * 1.25, impact, Math.PI * 0.55);
        if (fin || big) this.ring(to, c, size, impact);
        if (big) this.slash(hitAt, c, size * 1.6, impact + 0.1, Math.PI * 0.45);
        break;
      case 'spear':
        this.beam(from, hitAt, c, 0.05 * size, impact - 0.12);
        if (fin || big) for (let i = 0; i < (big ? 6 : 2); i++) this.beam(from.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.8, 0)), hitAt, c, 0.04, impact - 0.1 + i * 0.05);
        break;
      case 'fist':
        this.ring(to, c, size, impact);
        this.blast(hitAt, c, 0.35 * size, impact);
        if (big) this.dragon(from, to, c, impact - 0.55);
        break;
      case 'palm':
        this.orb(from, hitAt, c, 0.22 * size, 0.22, impact - 0.22);
        this.ring(to, c, size * 0.9, impact);
        if (big) this.dragon(from, to, c, impact - 0.55);
        break;
      case 'hidden': case 'item':
        this.darts(from, hitAt, c, fin || big ? 6 : 3, impact - 0.2);
        break;
      case 'poison':
        this.cloud(to, new THREE.Color('#5fbf4a'), impact);
        break;
      default:
        this.orb(from, hitAt, c, 0.18 * size, 0.22, impact - 0.22);
        this.ring(to, c, size, impact);
    }
    if (big) { this.pillar(from.clone().setY(0), c, 1.1); this.blast(to, c, 1.2, impact + 0.05); }
    this.dust(from.clone().addScaledVector(dir, -0.3), big ? 1.4 : 0.8, Math.max(0, impact - 0.15));
    if (!r.miss || big) this.flavor(flavorOf(r.art, r.natures), r, from, to, impact, big);
    if (!r.miss) {
      this.flip('burst', to, r.crit ? '#ff3a2a' : c, (big ? 3.2 : r.crit || fin ? 2.4 : 1.7), big ? 0.5 : 0.34, impact, { hdr: 2.4 });
      this.flip('burst', to, '#fff6e0', (big ? 1.6 : 1.0), 0.2, impact, { hdr: 3 });
      this.sparks(to, r.crit ? new THREE.Color('#d01818') : c, r.crit || big ? 60 : 30, r.crit || big ? 1.5 : 1, impact);
      this.qi(to, c, big ? 40 : 18, big ? 1.6 : 0.9, impact);
      this.ink(to, dir, big ? 40 : r.crit || fin ? 28 : 16, big ? 1.4 : 1, impact);
      if (big || fin || r.crit) this.inkPuff(to, big ? 1.5 : 1, impact);
      this.impactAt(impact, big ? 0.16 : r.crit || fin ? 0.09 : 0.05, big ? 1 : r.crit || fin ? 0.6 : 0.25);
    }
  }
}

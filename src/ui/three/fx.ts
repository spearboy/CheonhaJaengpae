// 무공 이펙트: 계열(검·도·창·권·장·암기·독…)마다 모양, 성질(양·음·불·도·마…)마다 색이 다르다
import * as THREE from 'three';
import type { Family, Nature } from '../../core/types';

export interface FxReq {
  side: 0 | 1;
  family: Family | 'item';
  natures: Nature[];
  tier?: string;
  miss?: boolean;
  crit?: boolean;
}

/** 이펙트 하나: 매 프레임 update가 false를 돌려주면 치운다 */
export interface Fx { update: (dt: number) => boolean; dispose: () => void }

// 밝은 한지 배경에서도 보이도록 진한 색을 쓴다
const NATURE_COLOR: [Nature, string][] = [
  ['demonic', '#b0101f'], ['yang', '#ff5a00'], ['yin', '#1f8fff'], ['buddhist', '#e0a000'],
  ['taoist', '#10a890'], ['righteous', '#3a6fe0'], ['soft', '#2fa050'], ['hard', '#b8601f'],
];
export const fxColor = (n: Nature[]) => new THREE.Color(NATURE_COLOR.find(([k]) => n.includes(k))?.[1] ?? '#c87a10');

const glowMat = (c: THREE.Color, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

/** 이펙트를 만드는 도구 상자: 장면·카메라와 시간 배율을 안다 */
export class FxKit {
  list: Fx[] = [];
  shake = 0;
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
    this.list = this.list.filter((f) => { const alive = f.update(dt); if (!alive) f.dispose(); return alive; });
    this.shake = Math.max(0, this.shake - dt * 3);
  }

  clear() { this.list.forEach((f) => f.dispose()); this.list = []; }

  /** 초승달 검기: 화면을 향해 그어진다 */
  slash(at: THREE.Vector3, c: THREE.Color, size = 1, delay = 0, tiltZ = Math.random() * Math.PI) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.75 * size, 0.95 * size, 40, 1, 0, Math.PI * 0.85), glowMat(c));
    m.position.copy(at);
    m.lookAt(this.cam.position);
    m.rotateZ(tiltZ);
    const core = new THREE.Mesh(new THREE.RingGeometry(0.82 * size, 0.88 * size, 40, 1, 0, Math.PI * 0.85), glowMat(new THREE.Color('#fffbe8')));
    m.add(core);
    this.add(m, 0.38, (k, o) => {
      o.scale.setScalar(0.7 + k * 0.6);
      (o as THREE.Mesh).rotateZ(0.06);
      ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 1 - k;
      (core.material as THREE.MeshBasicMaterial).opacity = 1 - k;
    }, delay);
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
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color: c, size: 0.09 * power + 0.05, transparent: true, depthWrite: false }));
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

  /** 공격 하나를 계열·성질에 맞는 이펙트로 바꾼다. from/to는 공격자·상대의 가슴 위치 */
  play(r: FxReq, from: THREE.Vector3, to: THREE.Vector3, impact: number) {
    const c = fxColor(r.natures);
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
    if (!r.miss) {
      this.sparks(to, r.crit ? new THREE.Color('#d01818') : c, r.crit || big ? 60 : 30, r.crit || big ? 1.5 : 1, impact);
      if (r.crit || big || fin) this.shake = Math.max(this.shake, big ? 1 : 0.6);
    }
  }
}

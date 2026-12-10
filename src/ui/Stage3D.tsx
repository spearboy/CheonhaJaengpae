// 3D 전투 무대 (three.js): 관절이 있는 인물 둘이 대각선으로 마주 서서 싸운다.
// 동작은 BattleView가 주는 anim 문자열(lunge·hurt·dodge 등)을 보고 매 프레임 자세를 계산한다.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { WeaponKind } from '../data/weapons';
import { FxKit, type FxReq } from './three/fx';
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

type Style = 'slash' | 'thrust' | 'punch' | 'palm' | 'throw';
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

// 자세: 왼·오른 어깨(앞으로 듦 x, 벌림 o), 팔꿈치, 엉덩이, 무릎, 몸 숙임, 몸 비틂
interface Pose { sLx: number; sLo: number; sRx: number; sRo: number; eL: number; eR: number; hL: number; hR: number; kL: number; kR: number; lean: number; twist: number }
const STANCE: Pose = { sLx: -0.95, sLo: 0.2, sRx: -0.35, sRo: 0.3, eL: -1.35, eR: -1.0, hL: -0.45, hR: 0.3, kL: 0.4, kR: 0.5, lean: 0.06, twist: 0.25 };
const P = (o: Partial<Pose>): Pose => ({ ...STANCE, ...o });
const MOVES: Record<Style, [Pose, Pose]> = {
  slash: [P({ sRx: -2.9, sRo: 0.35, eR: -0.5, sLx: -0.5, twist: -0.45, lean: -0.05 }), P({ sRx: -0.8, sRo: -0.25, eR: -0.1, sLx: -0.3, eL: -0.6, twist: 0.55, lean: 0.3, hL: -0.85, kL: 0.75, hR: 0.45 })],
  thrust: [P({ sRx: -0.8, eR: -1.7, sLx: -0.9, eL: -0.8, twist: -0.5 }), P({ sRx: -1.55, eR: -0.02, sLx: -1.4, eL: -0.3, sRo: 0, twist: 0.25, lean: 0.35, hL: -0.95, kL: 0.85, hR: 0.55 })],
  punch: [P({ sRx: -0.6, eR: -2.1, twist: -0.45 }), P({ sRx: -1.55, sRo: 0.05, eR: -0.05, sLx: -0.5, eL: -1.9, twist: 0.55, lean: 0.25, hL: -0.75, kL: 0.7 })],
  palm: [P({ sLx: -0.5, eL: -2.0, sRx: -0.5, eR: -2.0, twist: -0.2, lean: -0.05 }), P({ sLx: -1.45, eL: -0.1, sRx: -1.45, eR: -0.1, sLo: -0.1, sRo: -0.1, twist: 0, lean: 0.3, hL: -0.85, kL: 0.8 })],
  throw: [P({ sRx: -3.0, eR: -1.3, twist: -0.4 }), P({ sRx: -1.3, eR: -0.1, sRo: -0.2, twist: 0.45, lean: 0.2 })],
};
const GUARD = P({ sLx: -1.35, sLo: -0.25, eL: -1.7, sRx: -1.3, sRo: -0.25, eR: -1.7, hL: -0.7, kL: 1.0, hR: 0.15, kR: 1.0, lean: 0.12, twist: 0.1 });
const HURT = P({ sLx: -0.3, sLo: 0.7, eL: -0.3, sRx: -0.2, sRo: 0.7, eR: -0.3, lean: -0.4, twist: -0.2, hL: -0.2, kL: 0.3 });
const mix = (a: Pose, b: Pose, k: number): Pose => {
  const o = { ...a };
  for (const key of Object.keys(a) as (keyof Pose)[]) o[key] = a[key] + (b[key] - a[key]) * k;
  return o;
};
const ease = (k: number) => k * k * (3 - 2 * k);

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
    rigs.forEach((r, i) => { const d = POS[1 - i].clone().sub(POS[i]); r.root.rotation.y = Math.atan2(d.x, d.z); });
    const dirTo = (i: number) => POS[1 - i].clone().sub(POS[i]).normalize();

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      // 좁은 화면에서는 뒤로 물러나 둘 다 들어오게
      const back = w / h < 1.2 ? 2.2 : 0;
      cam.position.set(-2.7 - back * 0.3, 2.2 + back * 0.4, 6.6 + back);
      cam.lookAt(1.2 - back * 0.5, 1.0, -1.0);
      cam.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const kit = new FxKit(scene, cam);
    const styles: Style[] = [styleOf('fist', looks[0].weapon), styleOf('fist', looks[1].weapon)];
    const chest = (i: number) => rigs[i].root.position.clone().setY(looks[i].beast ? 0.85 : 1.4);
    const camBase = new THREE.Vector3();
    const started: [string, number][] = [['', 0], ['', 0]];
    const v = new THREE.Vector3();
    let raf = 0;
    const clock = new THREE.Clock();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const rawDt = clock.getDelta();
      const now = clock.elapsedTime;
      const { anim, ko, speed, anchors } = live.current;
      const dt = Math.min(0.05, rawDt) * speed;
      // 새 공격 → 몸놀림을 정하고 이펙트를 띄운다 (맞는 순간은 내딛기 0.18초 뒤)
      for (const q of fxQueue.current.splice(0)) {
        styles[q.side] = styleOf(q.family, looks[q.side].weapon);
        kit.play(q, POS[q.side].clone().setY(looks[q.side].beast ? 0.85 : 1.4).addScaledVector(dirTo(q.side), 0.6), chest(1 - q.side), 0.18);
      }
      kit.tick(dt);
      rigs.forEach((r, i) => {
        if (started[i][0] !== anim[i]) started[i] = [anim[i], now];
        const a = anim[i], t = (now - started[i][1]) * speed;
        const k = Math.min(1, t / 0.42), arc = Math.sin(Math.PI * k);
        const dir = dirTo(i), base = POS[i];
        let off = 0, up = 0, glow = 0;
        let pose = STANCE;
        if (a.startsWith('lunge')) {
          const big = a.includes('big');
          off = arc * (big ? 2.6 : 1.7);
          up = big ? arc * 0.6 : 0;
          const [wind, strike] = MOVES[styles[i]];
          pose = k < 0.3 ? mix(STANCE, wind, ease(k / 0.3)) : k < 0.5 ? mix(wind, strike, ease((k - 0.3) / 0.2)) : mix(strike, STANCE, ease((k - 0.5) / 0.5));
        } else if (a.startsWith('hurt')) {
          off = -arc * (a.includes('big') ? 0.7 : 0.35);
          pose = mix(STANCE, HURT, arc);
          glow = k < 0.5 ? 1 : 0;
        } else if (a === 'dodge') {
          off = -arc * 0.8; up = arc * 0.45;
          pose = mix(STANCE, P({ lean: -0.25, twist: -0.6, hL: -0.9, kL: 1.3, hR: -0.3, kR: 1.2 }), arc);
        } else if (a === 'guard') pose = mix(STANCE, GUARD, Math.sin(Math.PI * Math.min(1, t / 0.6)));
        else if (a === 'ready') { up = Math.sin(Math.PI * Math.min(1, t / 0.5)) * 0.4; pose = mix(STANCE, P({ hL: -0.9, kL: 1.4, hR: -0.6, kR: 1.3 }), up * 2); }
        else if (a === 'glow') glow = 0.6 * Math.sin(Math.PI * Math.min(1, t / 0.7));
        else if (a === 'charge') { glow = 0.5 + 0.3 * Math.sin(now * 20); pose = mix(STANCE, P({ sLx: -0.2, sLo: 0.9, sRx: -0.2, sRo: 0.9, eL: -0.6, eR: -0.6, lean: -0.15, hL: -0.5, kL: 0.8, hR: 0.4, kR: 0.8 }), 1); }
        r.root.position.set(base.x + dir.x * off, up, base.z + dir.z * off);
        if (a === 'charge') r.root.position.x += Math.sin(now * 60) * 0.015;

        if (r.beast) animateTiger(r, a, k, arc, now, i);
        else applyPose(r, pose, Math.sin(now * 2.2 + i * 2) * 0.04);
        // 천이 바람과 움직임에 날린다
        r.sway.forEach((s, j) => { s.rotation.x = Math.sin(now * 3 + j + i) * 0.06 + arc * (a.startsWith('lunge') ? 0.35 : 0) * (j < 2 ? 1 : 0.3); });
        // 쓰러짐: 뒤로 넘어간다
        const down = ko[i] ? Math.min(1, (now - (r.root.userData.koAt ??= now)) * 1.6) : 0;
        if (!ko[i]) r.root.userData.koAt = undefined;
        if (r.beast) r.root.rotation.z = down * 1.3; // 옆으로 쓰러진다
        else if (down > 0) {
          r.hips.rotation.x = -down * 1.45;
          r.hips.position.y = r.hips.position.y * (1 - down) + 0.3 * down;
        } else r.hips.rotation.x = 0;

        const red = a.startsWith('hurt') && glow > 0;
        for (const m of r.mats) m.emissive.set(red ? '#c0281c' : glow > 0 ? '#e0b040' : '#000000').multiplyScalar(red ? 0.7 : glow);
        (r.aura.material as THREE.MeshBasicMaterial).opacity = a === 'charge' || a === 'glow' ? 0.85 : 0;
        r.aura.scale.setScalar(1 + ((now * 1.5) % 1) * 0.6);
        // 피해 숫자·베기 자국을 놓을 화면 위치
        const anc = anchors[i];
        if (anc && el.clientWidth) {
          v.copy(r.root.position).project(cam);
          const fx = (v.x + 1) / 2 * el.clientWidth, fy = (1 - v.y) / 2 * el.clientHeight;
          v.copy(r.root.position).setY(r.height).project(cam);
          const hy = (1 - v.y) / 2 * el.clientHeight;
          const h = Math.max(40, fy - hy);
          anc.style.left = `${fx}px`; anc.style.top = `${hy}px`; anc.style.height = `${h}px`; anc.style.width = `${h * 0.6}px`;
        }
      });
      if (kit.shake > 0) { camBase.copy(cam.position); cam.position.x += (Math.random() - 0.5) * 0.12 * kit.shake; cam.position.y += (Math.random() - 0.5) * 0.12 * kit.shake; }
      renderer.render(scene, cam);
      if (kit.shake > 0) cam.position.copy(camBase);
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      kit.clear();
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
function animateTiger(r: Rig, a: string, k: number, arc: number, now: number, i: number) {
  const breathe = Math.sin(now * 2.2 + i) * 0.03;
  const pounce = a.startsWith('lunge') ? arc : 0;
  const [fL, fR] = r.arm, [bL, bR] = r.leg;
  for (const L of [fL, fR]) { L.root.rotation.x = -pounce * 1.1 + breathe; L.mid.rotation.x = -pounce * 0.6 + 0.15; }
  for (const L of [bL, bR]) { L.root.rotation.x = pounce * 0.9 - breathe; L.mid.rotation.x = 0.2 + pounce * 0.4; }
  r.head.rotation.x = -pounce * 0.3 + (a.startsWith('hurt') ? arc * 0.4 : 0) + breathe;
  r.torso.rotation.x = -pounce * 0.15;
  r.hips.position.y = 0.82;
  void k;
}

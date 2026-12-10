// 3D 전투 무대 (three.js): 도형으로 만든 인물 둘이 대각선으로 마주 서서 싸운다.
// 동작은 BattleView가 주는 anim 문자열(lunge·hurt·dodge 등)을 보고 매 프레임 계산한다.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { WeaponKind } from '../data/weapons';
import { FxKit, type FxReq } from './three/fx';

export interface Look {
  gender: 'm' | 'f';
  robe: string; // 옷 색
  weapon: WeaponKind | null;
  beast: boolean;
  hat: boolean; // 삿갓
}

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
const SKIN = '#e8c9a6', INK = '#1d1813';

function toonGradient() {
  const d = new Uint8Array([90, 170, 255]);
  const t = new THREE.DataTexture(d, 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

interface Rig {
  root: THREE.Group; body: THREE.Group; armL: THREE.Group; armR: THREE.Group;
  mats: THREE.MeshToonMaterial[]; aura: THREE.Mesh; height: number;
}

function buildFighter(look: Look, grad: THREE.Texture): Rig {
  const mats: THREE.MeshToonMaterial[] = [];
  const outline = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  const mat = (c: string) => { const m = new THREE.MeshToonMaterial({ color: c, gradientMap: grad }); mats.push(m); return m; };
  // 먹선: 뒤집은 검은 껍데기를 살짝 크게 겹친다
  const part = (g: THREE.BufferGeometry, color: string, parent: THREE.Object3D, x = 0, y = 0, z = 0, line = 1.06) => {
    const m = new THREE.Mesh(g, mat(color));
    m.position.set(x, y, z);
    const o = new THREE.Mesh(g, outline);
    o.scale.setScalar(line);
    m.add(o);
    parent.add(m);
    return m;
  };
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const armL = new THREE.Group(), armR = new THREE.Group();
  let height = 2;

  if (look.beast) { // 호랑이
    const fur = '#d9822b';
    const torso = part(new THREE.CapsuleGeometry(0.42, 1.1, 6, 12), fur, body, 0, 0.75, 0);
    torso.rotation.z = Math.PI / 2;
    for (const sx of [-0.25, 0.05, 0.35]) part(new THREE.BoxGeometry(0.08, 0.6, 0.86), INK, body, sx, 0.82, 0, 1);
    part(new THREE.SphereGeometry(0.4, 16, 12), fur, body, 0.95, 1.05, 0);
    part(new THREE.SphereGeometry(0.12, 8, 6), '#f3ead8', body, 1.28, 0.98, 0);
    for (const ez of [-0.22, 0.22]) part(new THREE.ConeGeometry(0.1, 0.18, 8), fur, body, 0.88, 1.42, ez);
    for (const [lx, lz] of [[-0.5, -0.25], [-0.5, 0.25], [0.55, -0.25], [0.55, 0.25]]) part(new THREE.CylinderGeometry(0.11, 0.1, 0.5, 8), fur, body, lx, 0.25, lz);
    const tail = part(new THREE.CylinderGeometry(0.05, 0.07, 0.8, 6), fur, body, -1.05, 1.0, 0);
    tail.rotation.z = -0.9;
    height = 1.5;
  } else {
    const fem = look.gender === 'f';
    const robe = look.robe, sash = fem ? '#8a2f2a' : '#2b2520';
    // 다리·치마
    part(new THREE.CylinderGeometry(0.13, 0.15, 0.8, 10), '#3a332b', body, -0.14, 0.4, 0);
    part(new THREE.CylinderGeometry(0.13, 0.15, 0.8, 10), '#3a332b', body, 0.14, 0.4, 0);
    part(new THREE.CylinderGeometry(0.3, fem ? 0.55 : 0.46, 0.75, 14, 1, true), robe, body, 0, 0.75, 0, 1.04);
    // 몸통·띠
    part(new THREE.CapsuleGeometry(fem ? 0.27 : 0.31, 0.5, 6, 14), robe, body, 0, 1.4, 0);
    part(new THREE.CylinderGeometry(fem ? 0.29 : 0.33, fem ? 0.29 : 0.33, 0.1, 14), sash, body, 0, 1.18, 0, 1.03);
    // 머리
    const head = new THREE.Group();
    head.position.set(0, 2.0, 0);
    body.add(head);
    part(new THREE.SphereGeometry(0.27, 18, 14), SKIN, head);
    part(new THREE.SphereGeometry(0.285, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), INK, head, 0, 0.02, -0.02, 1.02).rotation.x = -0.35;
    if (fem) {
      part(new THREE.CapsuleGeometry(0.17, 0.55, 4, 10), INK, head, 0, -0.25, -0.2); // 늘어뜨린 머리
      part(new THREE.SphereGeometry(0.13, 10, 8), INK, head, 0, 0.18, -0.24); // 쪽머리
      const pin = part(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 6), '#c9a227', head, 0, 0.2, -0.26, 1.15);
      pin.rotation.z = Math.PI / 2.4;
    } else {
      part(new THREE.SphereGeometry(0.11, 10, 8), INK, head, 0, 0.3, -0.04); // 상투
    }
    if (look.hat) { // 삿갓
      const hat = part(new THREE.ConeGeometry(0.62, 0.3, 18), '#b8955a', head, 0, 0.27, 0, 1.03);
      hat.rotation.x = 0.08;
    }
    // 팔: 어깨에서 돌도록 피벗
    for (const [arm, sx] of [[armL, -1], [armR, 1]] as const) {
      arm.position.set(sx * (fem ? 0.33 : 0.38), 1.66, 0);
      body.add(arm);
      part(new THREE.CapsuleGeometry(0.1, 0.5, 4, 8), robe, arm, 0, -0.32, 0);
      part(new THREE.SphereGeometry(0.09, 8, 6), SKIN, arm, 0, -0.7, 0);
    }
    // 병기: 장착한 종류대로 손에 쥔다 (팔을 앞으로 들면 날이 앞을 향한다)
    const steel = '#d4d8de', wood = '#6b4a2b', gold = '#a8832b';
    const grip = (arm: THREE.Group) => { const h = new THREE.Group(); h.position.set(0, -0.72, 0.02); h.rotation.x = -1.25; arm.add(h); return h; };
    const blade = (h: THREE.Group, len: number, wid: number, curve = 0) => {
      part(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6), wood, h, 0, 0.02, 0); // 손잡이
      part(new THREE.BoxGeometry(wid + 0.14, 0.04, 0.08), gold, h, 0, -0.1, 0); // 코등이
      const b = part(new THREE.BoxGeometry(wid, len, 0.025), steel, h, curve * 0.5, -len / 2 - 0.12, 0, 1.05);
      b.rotation.z = curve;
      return b;
    };
    const pole = (h: THREE.Group, len: number) => part(new THREE.CylinderGeometry(0.032, 0.032, len, 8), wood, h, 0, -len * 0.2, 0);
    switch (look.weapon) {
      case 'sword': blade(grip(armR), 1.0, 0.06); break;
      case 'dualsword': blade(grip(armR), 0.85, 0.055); blade(grip(armL), 0.85, 0.055); break;
      case 'greatsword': blade(grip(armR), 1.4, 0.17); break;
      case 'blade': blade(grip(armR), 0.95, 0.13, 0.08); break;
      case 'dagger': blade(grip(armR), 0.38, 0.06); break;
      case 'glaive': { const h = grip(armR); const p2 = pole(h, 2.2); part(new THREE.BoxGeometry(0.2, 0.6, 0.025), steel, p2, 0.08, -1.3, 0, 1.05); break; }
      case 'spear': { const h = grip(armR); const p2 = pole(h, 2.4); part(new THREE.ConeGeometry(0.07, 0.34, 8), steel, p2, 0, -1.36, 0).rotation.x = Math.PI; part(new THREE.ConeGeometry(0.09, 0.18, 8), '#b0302a', p2, 0, -1.12, 0); break; }
      case 'staff': pole(grip(armR), 2.1); break;
      case 'tonfa': for (const arm of [armL, armR]) { const t = part(new THREE.BoxGeometry(0.06, 0.06, 0.6), wood, arm, 0, -0.62, 0.12); t.rotation.x = 0.1; } break;
      case 'gauntlet': for (const arm of [armL, armR]) part(new THREE.BoxGeometry(0.22, 0.24, 0.22), '#8d8f94', arm, 0, -0.68, 0); break;
      case 'fan': { const h = grip(armR); const f = part(new THREE.CylinderGeometry(0.4, 0.4, 0.02, 16, 1, false, -Math.PI * 0.4, Math.PI * 0.8), '#efe3c4', h, 0, -0.1, 0); f.rotation.z = Math.PI / 2; break; }
      case 'whip': { const h = grip(armR); const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.1, -0.5, 0.1), new THREE.Vector3(-0.15, -1.0, 0.25), new THREE.Vector3(0.1, -1.5, 0.1)]); part(new THREE.TubeGeometry(curve, 24, 0.022, 6), '#4a3322', h); break; }
      case 'shield': { const sh = part(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 20), '#7a5a3a', armL, 0, -0.5, 0.2); sh.rotation.x = Math.PI / 2; part(new THREE.SphereGeometry(0.07, 8, 6), gold, sh, 0, 0.05, 0); break; }
    }
    height = look.hat ? 2.45 : 2.35;
  }
  // 기 모으기 고리
  const aura = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.05, 8, 40), new THREE.MeshBasicMaterial({ color: '#e0b040', transparent: true, opacity: 0 }));
  aura.rotation.x = Math.PI / 2;
  aura.position.y = 0.05;
  root.add(aura);
  return { root, body, armL, armR, mats, aura, height };
}

function mountains(scene: THREE.Scene) {
  const m = new THREE.MeshBasicMaterial({ color: '#8d8a80' });
  const rnd = (i: number) => ((Math.sin(i * 91.7) + 1) / 2);
  for (let i = 0; i < 9; i++) {
    const h = 3 + rnd(i) * 5;
    const c = new THREE.Mesh(new THREE.ConeGeometry(2.5 + rnd(i + 3) * 3, h, 5), m);
    c.position.set(-14 + i * 3.6, h / 2 - 0.2, -16 - rnd(i + 7) * 6);
    scene.add(c);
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
  if (weapon === 'spear' || weapon === 'glaive') return 'thrust';
  if (weapon && !['gauntlet', 'tonfa', 'shield'].includes(weapon)) return 'slash';
  return 'punch';
}
// 팔 자세 [오른팔 x, 오른팔 z, 왼팔 x, 왼팔 z, 몸 숙임]: 준비 → 들어올림 → 내지름
const POSE: Record<Style, [number[], number[]]> = {
  slash: [[-2.9, 0.5, -0.6, -0.2, -0.15], [-0.7, -0.6, -0.3, -0.2, 0.25]],
  thrust: [[-1.0, 0.2, -1.0, -0.3, -0.1], [-1.6, 0, -1.4, -0.1, 0.35]],
  punch: [[-1.2, 0.3, -1.4, -0.4, 0], [-1.65, -0.1, -0.4, -0.2, 0.3]],
  palm: [[-0.9, 0.5, -0.9, -0.5, -0.1], [-1.6, -0.25, -1.6, 0.25, 0.3]],
  throw: [[-3.0, 0.3, -0.3, -0.2, -0.1], [-1.2, -0.3, -0.3, -0.2, 0.2]],
};
const IDLE = [-0.35, 0.15, -0.25, -0.15, 0];
const lerpPose = (a: number[], b: number[], k: number) => a.map((x, i) => x + (b[i] - x) * k);

export default function Stage3D({ looks, anim, ko, speed, anchors, fxQueue, onFail }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef({ anim, ko, speed, anchors });
  live.current = { anim, ko, speed, anchors };

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch { onFail(); return; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const sky = '#e9e0cc';
    scene.background = new THREE.Color(sky);
    scene.fog = new THREE.Fog(sky, 9, 30);
    const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    scene.add(new THREE.HemisphereLight('#fff8ea', '#8a7a60', 1.6));
    const sun = new THREE.DirectionalLight('#ffffff', 1.4);
    sun.position.set(-3, 6, 4);
    scene.add(sun);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshBasicMaterial({ color: '#d8ccb0' }));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    mountains(scene);
    const grad = toonGradient();
    const rigs = looks.map((lk, i) => {
      const plat = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.35, 0.12, 40), new THREE.MeshBasicMaterial({ color: '#b5a685' }));
      plat.position.copy(POS[i]).setY(0.02);
      scene.add(plat);
      const r = buildFighter(lk, grad);
      r.root.position.copy(POS[i]);
      scene.add(r.root);
      return r;
    });
    // 서로 마주 본다 (인물은 +z가 앞, 호랑이는 +x가 앞)
    const face = (i: number) => {
      const d = POS[1 - i].clone().sub(POS[i]);
      return Math.atan2(d.x, d.z) - (looks[i].beast ? Math.PI / 2 : 0);
    };
    rigs.forEach((r, i) => { r.root.rotation.y = face(i); });
    const dirTo = (i: number) => POS[1 - i].clone().sub(POS[i]).normalize();

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      // 좁은 화면에서는 뒤로 물러나 둘 다 들어오게
      const back = w / h < 1.2 ? 2.2 : 0;
      cam.position.set(-2.6 - back * 0.3, 2.3 + back * 0.4, 6.8 + back);
      cam.lookAt(1.3 - back * 0.5, 1.0, -1.0);
      cam.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const kit = new FxKit(scene, cam);
    const styles: Style[] = [styleOf('fist', looks[0].weapon), styleOf('fist', looks[1].weapon)];
    const chest = (i: number) => rigs[i].root.position.clone().setY(looks[i].beast ? 0.8 : 1.35);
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
        kit.play(q, POS[q.side].clone().setY(looks[q.side].beast ? 0.8 : 1.35).addScaledVector(dirTo(q.side), 0.6), chest(1 - q.side), 0.18);
      }
      kit.tick(dt);
      rigs.forEach((r, i) => {
        if (started[i][0] !== anim[i]) started[i] = [anim[i], now];
        const a = anim[i], t = (now - started[i][1]) * speed;
        const D = 0.42;
        const k = Math.min(1, t / D), arc = Math.sin(Math.PI * k);
        const dir = dirTo(i);
        const base = POS[i];
        let off = 0, up = 0, tilt = 0, swing = 0, guard = 0, glow = 0, sq = 1;
        if (a.startsWith('lunge')) { off = arc * (a.includes('big') ? 2.6 : 1.7); swing = arc; up = a.includes('big') ? arc * 0.5 : 0; }
        else if (a.startsWith('hurt')) { off = -arc * (a.includes('big') ? 0.7 : 0.35); tilt = -arc * 0.35; glow = k < 0.5 ? 1 : 0; }
        else if (a === 'dodge') { off = -arc * 0.8; up = arc * 0.5; }
        else if (a === 'guard') { guard = Math.sin(Math.PI * Math.min(1, t / 0.6)); sq = 1 - guard * 0.08; }
        else if (a === 'ready') { up = Math.sin(Math.PI * Math.min(1, t / 0.5)) * 0.4; }
        else if (a === 'glow') glow = 0.6 * Math.sin(Math.PI * Math.min(1, t / 0.7));
        else if (a === 'charge') glow = 0.5 + 0.3 * Math.sin(now * 20);
        r.root.position.set(base.x + dir.x * off, up, base.z + dir.z * off);
        // 쓰러짐
        const down = ko[i] ? Math.min(1, (now - (r.root.userData.koAt ??= now)) * 1.5) : 0;
        if (!ko[i]) r.root.userData.koAt = undefined;
        r.body.rotation.x = -tilt - down * 1.35;
        r.body.position.y = ko[i] ? 0 : Math.sin(now * 2.4 + i * 2) * 0.03;
        r.body.scale.y = sq;
        // 팔: 평소엔 늘어뜨리고, 공격 때 휘두르고, 막을 때 앞으로 모은다
        let pose = IDLE;
        if (swing > 0 || a.startsWith('lunge')) {
          const [wind, strike] = POSE[styles[i]];
          pose = k < 0.3 ? lerpPose(IDLE, wind, k / 0.3) : k < 0.5 ? lerpPose(wind, strike, (k - 0.3) / 0.2) : lerpPose(strike, IDLE, (k - 0.5) / 0.5);
        }
        r.armR.rotation.x = pose[0] - guard * 1.3 + Math.sin(now * 2.4) * 0.05;
        r.armR.rotation.z = pose[1];
        r.armL.rotation.x = pose[2] - guard * 1.3;
        r.armL.rotation.z = pose[3];
        r.body.rotation.x += pose[4];
        if (a === 'charge') r.root.position.x += Math.sin(now * 60) * 0.02;
        const red = a.startsWith('hurt') && glow > 0;
        for (const m of r.mats) m.emissive.set(red ? '#c0281c' : glow > 0 ? '#e0b040' : '#000000').multiplyScalar(red ? 0.8 : glow);
        const am = r.aura.material as THREE.MeshBasicMaterial;
        am.opacity = a === 'charge' || a === 'glow' ? 0.85 : 0;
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

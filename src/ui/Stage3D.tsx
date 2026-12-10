// 3D 전투 무대 (three.js): 도형으로 만든 인물 둘이 대각선으로 마주 서서 싸운다.
// 동작은 BattleView가 주는 anim 문자열(lunge·hurt·dodge 등)을 보고 매 프레임 계산한다.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { WeaponKind } from '../data/weapons';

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
    // 병기
    const w = look.weapon;
    const steel = '#c9ccd1', wood = '#6b4a2b';
    const hand = new THREE.Group();
    hand.position.set(0, -0.7, 0);
    armR.add(hand);
    const blade = (len: number, wid: number) => { const b = part(new THREE.BoxGeometry(wid, len, 0.03), steel, hand, 0, -len / 2 - 0.1, 0.05, 1.04); part(new THREE.BoxGeometry(0.22, 0.04, 0.08), '#8a6d2b', hand, 0, -0.08, 0.05); return b; };
    if (w === 'sword' || w === 'dualsword' || w === 'dagger') blade(w === 'dagger' ? 0.4 : 1.0, 0.07);
    else if (w === 'greatsword' || w === 'blade' || w === 'glaive') blade(w === 'greatsword' ? 1.3 : 0.95, 0.16);
    else if (w === 'spear' || w === 'staff') {
      const pole = part(new THREE.CylinderGeometry(0.035, 0.035, 2.4, 6), wood, hand, 0, -0.3, 0.05);
      pole.rotation.x = Math.PI / 2.2;
      if (w === 'spear') part(new THREE.ConeGeometry(0.07, 0.3, 6), steel, pole, 0, 1.3, 0);
    } else if (w === 'fan') part(new THREE.CylinderGeometry(0.35, 0.35, 0.02, 12, 1, false, 0, Math.PI * 0.8), '#efe3c4', hand, 0, -0.1, 0.1);
    if (w === 'dualsword') { const h2 = new THREE.Group(); h2.position.set(0, -0.7, 0); armL.add(h2); part(new THREE.BoxGeometry(0.07, 1.0, 0.03), steel, h2, 0, -0.6, 0.05); }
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

export default function Stage3D({ looks, anim, ko, speed, anchors, onFail }: Props) {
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

    const started: [string, number][] = [['', 0], ['', 0]];
    const v = new THREE.Vector3();
    let raf = 0;
    const clock = new THREE.Clock();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = clock.getElapsedTime();
      const { anim, ko, speed, anchors } = live.current;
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
        r.armR.rotation.x = -0.35 - swing * 2.2 - guard * 1.3 + Math.sin(now * 2.4) * 0.05;
        r.armR.rotation.z = 0.15 + swing * 0.4;
        r.armL.rotation.x = -0.25 - guard * 1.3 - swing * 0.6;
        r.armL.rotation.z = -0.15;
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
      renderer.render(scene, cam);
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); } });
      grad.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={host} className="stage3d" aria-hidden="true" />;
}

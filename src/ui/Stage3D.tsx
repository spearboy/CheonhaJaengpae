// 3D 전투 무대 (three.js): 관절이 있는 인물 둘이 대각선으로 마주 서서 싸운다.
// 동작은 BattleView가 주는 anim 문자열(lunge·hurt·dodge 등)과 초식 이름을 보고, 키프레임 동작 중 하나를 골라 재생한다.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { FxKit, Trail, fxColor, type FxReq } from './three/fx';
import { buildFigure, toonGradient, type Look } from './three/figure';
import { ATTACK, CHARGE, Cloth, PoseSpring, effFamily, HURT, guardOf, kindOf, MOTIONS, STANCE, P, animateTiger, applyPose, mix, motionOf, sample, scenery, type Motion } from './three/motion';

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
    // 역광: 뒤에서 비춰 윤곽을 살린다
    const rim = new THREE.DirectionalLight('#ffd9a0', 1.1);
    rim.position.set(4, 5, -8);
    scene.add(rim);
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
    const springs = rigs.map(() => new PoseSpring()), cloths = rigs.map(() => new Cloth());
    let ghostT = 0;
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
        kit.play({ ...q, family: effFamily(q.family, looks[q.side].weapon) }, from, chest(1 - q.side), main, hits);
      }
      kit.tick(dt);
      ghostT -= dt;
      const ghostNow = ghostT <= 0; // 0.06초마다 잔상 하나
      if (ghostNow) ghostT = 0.06;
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
        } else if (a === 'guard') pose = mix(STANCE, guardOf(kindOf('mind', looks[i].weapon), looks[i].weapon), Math.sin(Math.PI * Math.min(1, t / 0.6)));
        else if (a === 'ready') { up = Math.sin(Math.PI * Math.min(1, t / 0.5)) * 0.4; pose = mix(STANCE, P({ hL: -0.9, kL: 1.4, hR: -0.6, kR: 1.3 }), Math.min(1, up * 2)); }
        else if (a === 'glow') glow = 0.6 * Math.sin(Math.PI * Math.min(1, t / 0.7));
        else if (a === 'charge') { glow = 0.5 + 0.3 * Math.sin(now * 20); pose = mix(STANCE, CHARGE, Math.min(1, t / 0.3)); }
        r.root.position.set(base.x + dir.x * off, up, base.z + dir.z * off);
        r.root.rotation.y = faceY[i] + spin;
        if (a === 'charge') r.root.position.x += Math.sin(now * 60) * 0.015;

        if (r.beast) animateTiger(r, a, k, now, i);
        else applyPose(r, springs[i].update(pose, dt), Math.sin(now * 2.2 + i * 2) * 0.04);
        // 비기 돌진·회피 때 잔상
        if ((a === 'lunge big' || a === 'dodge') && ghostNow) kit.ghost(r.root, trails[i].color.clone().lerp(new THREE.Color('#ffffff'), 0.3));
        cloths[i].update(r, dt, now);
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


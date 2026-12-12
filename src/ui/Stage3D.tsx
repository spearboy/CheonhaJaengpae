// 3D 전투 무대 (three.js): 관절이 있는 인물 둘이 대각선으로 마주 서서 싸운다.
// 동작은 BattleView가 주는 anim 문자열(lunge·hurt·dodge 등)과 초식 이름을 보고, 키프레임 동작 중 하나를 골라 재생한다.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { FxKit, Trail, flavorOf, fxColor, type Flavor, type FxReq } from './three/fx';
import type { Look } from './three/figure';
import { createBody, type BodyState } from './three/avatar';
import { createStage, platform, type Stage } from './three/render';
import { playAvatar, playSignature, avatarAura } from './three/fxSpecial';
import { LEGENDS } from '../data/weapons';
import { ATTACK, MOTIONS, effFamily, kindOf, motionOf, sample, scenery, type Kind, type Motion } from './three/motion';

export type { Look };

interface Props {
  looks: [Look, Look];
  anim: [string, string];
  ko: [boolean, boolean];
  speed: number;
  anchors: [HTMLDivElement | null, HTMLDivElement | null];
  fxQueue: { current: FxReq[] };
  onFail: () => void;
  /** 천마강림 중인 쪽: 몸이 커지고 검붉은 마기가 흘러넘친다 */
  aura?: [boolean, boolean];
}
const LEGEND_ID = new Map(LEGENDS.map((l) => [l.name, l.id]));

const POS = [new THREE.Vector3(-1.7, 0, 1.5), new THREE.Vector3(1.6, 0, -1.7)];

export default function Stage3D({ looks, anim, ko, speed, anchors, fxQueue, onFail, aura = [false, false] }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef({ anim, ko, speed, anchors, aura });
  live.current = { anim, ko, speed, anchors, aura };

  useEffect(() => {
    const el = host.current!;
    let stage: Stage;
    try { stage = createStage(el, { fov: 36, shadow: 7, groundR: 50, fog: [10, 36] }); } catch { onFail(); return; }
    const { scene, cam } = stage;
    scenery(scene);
    const rigs = looks.map((lk, i) => {
      const plat = platform(1.25, 1.4);
      plat.position.copy(POS[i]).setY(0.0);
      scene.add(plat);
      const r = createBody(lk);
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
      stage.resize(w, h);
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
    let ghostT = 0;
    const motions: (Motion | null)[] = [null, null];
    const kinds: Kind[] = ['fist', 'fist'], steps = [0, 0];
    const flavors: Flavor[] = ['wind', 'wind'];
    const mindFlavor = looks.map((l) => (l.mind ? flavorOf(l.mind.art, l.mind.natures) : null));
    let ambT = 0;
    const hash = (x: string) => [...x].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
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
      const { anim, ko, speed, anchors, aura } = live.current;
      const slow = kit.stop > 0 ? 0.05 : 1;
      kit.stop = Math.max(0, kit.stop - rawDt);
      const dt = rawDt * speed * slow;
      bt += dt;
      // 새 공격 → 동작을 고르고 이펙트를 예약한다
      for (const q0 of fxQueue.current.splice(0)) {
        // 천마강림: 하늘에서 마기가 내려온다 (공격 아님)
        if (q0.tier === 'avatar') { playAvatar(kit, rigs[q0.side].root.position.clone()); continue; }
        // 전용기: 자기에게 거는 수(회복·진갑)는 제자리에서, 치는 수는 비기 동작 + 병기별 이펙트
        const sigId = q0.tier === 'signature' ? LEGEND_ID.get(q0.art ?? '') ?? '' : null;
        if (sigId !== null && q0.family === 'mind') { playSignature(kit, sigId, chest(q0.side), chest(1 - q0.side), 0, { self: true }); continue; }
        const q: FxReq = sigId !== null ? { ...q0, tier: 'ultimate' } : q0;
        const big = q.tier === 'ultimate';
        const m = looks[q.side].beast ? null : motionOf(q, looks[q.side].weapon);
        motions[q.side] = m;
        kinds[q.side] = kindOf(q.family, looks[q.side].weapon);
        flavors[q.side] = flavorOf(q.art, q.natures);
        steps[q.side] = q.tier === 'move' ? hash(q.move ?? '') % 2 : 2;
        trails[q.side].color.copy(fxColor(q.natures));
        const A = big ? ATTACK.big : ATTACK.normal;
        const hits = (m?.hits ?? [A.hit]).map((h) => h * A.dur);
        const main = hits.pop()!;
        const from = POS[q.side].clone().setY(looks[q.side].beast ? 0.85 : 1.4).addScaledVector(dirTo(q.side), big ? 2.0 : 1.2);
        kit.play({ ...q, family: effFamily(q.family, looks[q.side].weapon) }, from, chest(1 - q.side), main, hits);
        if (sigId !== null) playSignature(kit, sigId, from, chest(1 - q.side), main, { miss: q.miss });
      }
      kit.tick(dt);
      ghostT -= dt;
      const ghostNow = ghostT <= 0; // 0.06초마다 잔상 하나
      if (ghostNow) ghostT = 0.06;
      ambT -= dt;
      const ambNow = ambT <= 0;
      if (ambNow) ambT = 0.09;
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
        let st: BodyState = { mode: 'idle' };
        let swinging = false;
        if (a.startsWith('lunge')) {
          const m = motions[i] ?? MOTIONS.punch[0];
          if (r.beast) { off = Math.sin(Math.PI * k) * (big ? 2.6 : 1.7); up = Math.sin(Math.PI * k) * 0.5; }
          else { const s = sample(m, k); off = s.f; up = s.up; spin = s.spin; swinging = k > 0.1 && k < 0.8; }
          st = { mode: 'attack', k, motion: m, kind: kinds[i], step: steps[i], big };
          if (big) pull = Math.max(pull, Math.sin(Math.PI * k));
        } else if (a.startsWith('hurt')) {
          off = -arc * (a.includes('big') ? 0.7 : 0.35);
          st = { mode: 'hurt', k: Math.min(1, t / 0.5), big: a.includes('big') };
          glow = t < 0.2 ? 1 : 0;
        } else if (a === 'dodge') { off = -arc * 0.8; st = { mode: 'dash', k: Math.min(1, t / 0.42) }; }
        else if (a === 'guard') st = { mode: 'block' };
        else if (a === 'ready') up = Math.sin(Math.PI * Math.min(1, t / 0.5)) * 0.3;
        else if (a === 'glow') glow = 0.6 * Math.sin(Math.PI * Math.min(1, t / 0.7));
        else if (a === 'charge') { glow = 0.5 + 0.3 * Math.sin(now * 20); st = { mode: 'charge' }; }
        if (ko[i]) st = { mode: 'ko' };
        r.root.position.set(base.x + dir.x * off, up, base.z + dir.z * off);
        r.root.rotation.y = faceY[i] + spin;
        if (a === 'charge') r.root.position.x += Math.sin(now * 60) * 0.015;
        r.set(st, dt, now);
        // 천마강림: 한층 커진 몸 + 흘러넘치는 마기
        const av = aura[i] && !ko[i];
        r.root.scale.setScalar(THREE.MathUtils.lerp(r.root.scale.x, av ? 1.1 : 1, Math.min(1, rawDt * 4)));
        if (av && ambNow) avatarAura(kit, r.root.position);
        // 비기 돌진·회피 때 잔상 (도형 인물만)
        if (r.ghostable && (a === 'lunge big' || a === 'dodge') && ghostNow) kit.ghost(r.root, trails[i].color.clone().lerp(new THREE.Color('#ffffff'), 0.3));
        // 궤적
        r.root.updateMatrixWorld(true);
        trails[i].update(r.tip.getWorldPosition(v), r.base.getWorldPosition(v2), swinging);
        // 무공의 기운: 휘두르는 동안 병기 끝에서, 평소엔 심법의 기운이 몸 주위에서 흩날린다
        if (ambNow) {
          if (swinging) kit.ambient(flavors[i], v.clone(), 2);
          else if (mindFlavor[i] && !ko[i] && !r.beast) kit.ambient(mindFlavor[i]!, r.root.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.4 + Math.random() * 1.2, (Math.random() - 0.5) * 0.7)), a === 'charge' ? 3 : 1);
        }

        const red = a.startsWith('hurt') && glow > 0;
        r.tint(red ? '#c0281c' : glow > 0 ? '#e0b040' : av ? '#5a0010' : null, red ? 0.7 : glow > 0 ? glow : av ? 0.35 : 0);
        (r.aura.material as THREE.MeshBasicMaterial).opacity = a === 'charge' || a === 'glow' || (big && k < 0.6) ? 0.85 : av ? 0.45 : 0;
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
      stage.render();
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      kit.clear();
      trails.forEach((t) => t.dispose());
      ro.disconnect();
      stage.dispose();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={host} className="stage3d" aria-hidden="true" />;
}


// 확인용 화면 (?lab): 인물 한 명을 원하는 병기·동작·진행도로 세워 본다. window.lab 값을 바꾸면 바로 반영된다
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { WeaponKind } from '../data/weapons';
import { createBody, type BodyState } from './three/avatar';
import { COMBOS, kindOf } from './three/motion';
import { createStage } from './three/render';

export default function Lab() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current!;
    const q = new URLSearchParams(location.search);
    const weapon = (q.get('w') || null) as WeaponKind | null;
    const lab = { mode: q.get('mode') ?? 'idle', k: Number(q.get('k') ?? 0), step: Number(q.get('step') ?? 0), family: q.get('f') ?? 'fist', yaw: Number(q.get('yaw') ?? 0.6), play: q.get('play') === '1', dist: Number(q.get('d') ?? 5) };
    (window as unknown as { lab: typeof lab }).lab = lab;
    const stage = createStage(el, { fov: 36, shadow: 6, groundR: 40, fog: [20, 60] });
    const body = createBody({ gender: q.get('g') === 'f' ? 'f' : 'm', robe: q.get('robe') ?? '#2f5d8a', weapon, beast: false, hat: q.get('hat') === '1', mind: q.get('mind') ? { art: q.get('mind')!, natures: [] } : undefined });
    stage.scene.add(body.root);
    (window as unknown as { body: unknown }).body = body;
    const clock = new THREE.Clock();
    let raf = 0, t = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const dt = clock.getDelta(); t += dt;
      stage.resize(el.clientWidth, el.clientHeight);
      const kind = kindOf(lab.family as never, weapon);
      const k = lab.play ? (t * 0.8) % 1 : lab.k;
      const st: BodyState = lab.mode === 'attack' ? { mode: 'attack', k, kind, step: lab.step, motion: COMBOS[kind][lab.step] } : { mode: lab.mode as BodyState['mode'], k, kind };
      body.root.rotation.y = lab.yaw;
      body.set(st, dt, t);
      stage.cam.position.set(0, 1.5, lab.dist);
      stage.cam.lookAt(0, 1.15, 0);
      stage.render();
    };
    loop();
    return () => { cancelAnimationFrame(raf); stage.dispose(); };
  }, []);
  return <div ref={host} style={{ position: 'fixed', inset: 0 }} />;
}

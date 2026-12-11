import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BODY, separate, type P2 } from './bodies';
import { FoeMind, type FoeView, type Temper } from './mind';
import { Rng } from '../../core/rng';

const rngFrom = (seed: number) => { const r = new Rng(seed); return () => r.next(); };

const gap = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.z - b.z);

describe('몸 겹침', () => {
  it('예전 식은 가까이 붙은 두 몸을 오히려 끌어당겼다 (버그 재현)', () => {
    const a = new THREE.Vector3(0, 0, 0), b = new THREE.Vector3(0.5, 0, 0);
    for (let f = 0; f < 10; f++) {
      const sep = b.clone().sub(a).setY(0);
      if (sep.length() < 0.9) { const push = sep.normalize().multiplyScalar((0.9 - sep.length() || 0.05) / 2); b.add(push); a.sub(push); }
    }
    expect(gap(a, b)).toBeLessThan(0.5); // 떨어지지 않고 더 붙거나 엇갈린다
  });
  it('가까이 붙으면 최소 거리로 떼어 놓는다', () => {
    const a = { x: 0, z: 0 }, b = { x: 0.3, z: 0.1 };
    separate(a, b, 21.5);
    expect(gap(a, b)).toBeCloseTo(BODY, 5);
  });
  it('완전히 겹쳐도(거리 0) 바라보는 쪽으로 떼어 놓는다', () => {
    const a = { x: 2, z: 2 }, b = { x: 2, z: 2 };
    separate(a, b, 21.5, { x: 1, z: 0 });
    expect(gap(a, b)).toBeCloseTo(BODY, 5);
    expect(b.x).toBeGreaterThan(a.x);
  });
  it('벽에 몰린 쪽은 밀려나지 않고, 상대가 비켜난다', () => {
    const a = { x: 21.5, z: 0 }, b = { x: 21.0, z: 0 };
    separate(a, b, 21.5);
    expect(gap(a, b)).toBeGreaterThan(BODY - 1e-4);
    expect(Math.hypot(a.x, a.z)).toBeLessThanOrEqual(21.5 + 1e-9);
    expect(Math.hypot(b.x, b.z)).toBeLessThanOrEqual(21.5 + 1e-9);
  });
  it('멀리 있으면 건드리지 않는다', () => {
    const a = { x: 0, z: 0 }, b = { x: 3, z: 0 };
    separate(a, b, 21.5);
    expect(b).toEqual({ x: 3, z: 0 });
  });
});

/** 화면 없이 적 AI를 돌려 본다: 플레이어는 다가가서 일정 간격으로 친다 */
function duel(tm: Temper, seed: number, secs = 60) {
  const rng = rngFrom(seed);
  const mind = new FoeMind(tm, rng);
  const me = { x: 3, z: -3 }, you = { x: -3, z: 3 };
  let act: { id: number; t: number; dur: number; hitAt: number } | null = null, id = 0, nextAtk = 1, dash = 0;
  let myAct = 0, blockedHits = 0, hitsTaken = 0, dodged = 0;
  let dashDir: P2 = { x: 0, z: 0 };
  const dt = 1 / 60;
  const kinds = new Set<string>();
  for (let t = 0; t < secs; t += dt) {
    // 플레이어: 붙어서 친다
    const dx = me.x - you.x, dz = me.z - you.z, d = Math.hypot(dx, dz);
    if (!act && d > 2) { you.x += dx / d * 5 * dt; you.z += dz / d * 5 * dt; }
    nextAtk -= dt;
    if (!act && nextAtk <= 0 && d < 3.5) { act = { id: ++id, t: 0, dur: 0.4, hitAt: 0.16 }; nextAtk = 0.8 + rng() * 0.6; }
    let block = false;
    const view: FoeView = {
      self: me, foe: you, arena: 21.5, myReach: 2.3, foeReach: 2.3, hp: 0.8, foeHp: 0.8,
      busy: myAct > 0, hurt: false, comboStep: myAct > 0 ? 0 : -1, actProg: myAct > 0 ? 1 - myAct / 0.4 : 0,
      foeAct: act ? { id: act.id, untilHit: act.hitAt - act.t, spent: act.t > act.hitAt, big: false } : null,
      foeDown: false, foeBlocking: false, foeDodging: false, blocked: false, dashReady: dash <= -1,
    };
    const c = mind.update(view, dt);
    for (const v of [c.move.x, c.move.z]) expect(Number.isFinite(v)).toBe(true);
    block = c.block;
    if (c.dash) { dash = 0.25; dashDir = c.dash; }
    if (c.attack) myAct = 0.4;
    myAct = Math.max(0, myAct - dt);
    const sp = dash > 0 ? 14 : 4.6 * (block ? 0.4 : 1);
    const mv = dash > 0 ? dashDir : c.move;
    me.x += mv.x * sp * dt; me.z += mv.z * sp * dt;
    dash -= dt;
    separate(you, me, 21.5);
    if (act) {
      const before = act.t; act.t += dt;
      if (before < act.hitAt && act.t >= act.hitAt) {
        const dd = Math.hypot(me.x - you.x, me.z - you.z);
        if (dash > 0 || dd > 2.6) dodged++; else if (block) blockedHits++; else hitsTaken++;
      }
      if (act.t >= act.dur) act = null;
    }
    expect(Math.hypot(me.x, me.z)).toBeLessThanOrEqual(21.5 + 1e-6);
    expect(gap(me, you)).toBeGreaterThan(BODY - 1e-3);
  }
  for (const l of mind.log) kinds.add(l.replace(/-\d+$/, ''));
  return { kinds, blockedHits, hitsTaken, dodged };
}

describe('적 AI', () => {
  it('한 가지 행동만 반복하지 않는다', () => {
    const r = duel({ skill: 0.7, agility: 0.5, aggression: 0.6 }, 7);
    const seen = [...r.kinds];
    for (const k of ['circle', 'press', 'retreat']) expect(seen).toContain(k);
    expect(seen.some((k) => k.startsWith('react-'))).toBe(true);
    expect(seen.some((k) => k.startsWith('strike-'))).toBe(true);
    expect(seen.length).toBeGreaterThanOrEqual(7);
  });
  it('고수일수록 공격을 더 잘 막거나 피한다', () => {
    let lo = 0, hi = 0;
    for (let s = 1; s <= 6; s++) {
      const a = duel({ skill: 0.05, agility: 0.3, aggression: 0.5 }, s, 40);
      const b = duel({ skill: 0.95, agility: 0.3, aggression: 0.5 }, s, 40);
      lo += a.hitsTaken / Math.max(1, a.hitsTaken + a.blockedHits + a.dodged);
      hi += b.hitsTaken / Math.max(1, b.hitsTaken + b.blockedHits + b.dodged);
    }
    expect(hi).toBeLessThan(lo);
  });
});

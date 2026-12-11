// 액션 전투 (데스크톱 전용): 내 인물을 직접 조종한다. 피해 계산은 턴제와 같은 Battle 객체를 쓴다.
// 조작: 마우스 시점, 왼클릭 공격, 오른클릭 방어, Shift 대시, Space 점프, WASD 이동, 1~4 스킬 장전 → 왼클릭으로 발동
// 장착한 경공에 따라 Shift·Space가 달라진다 (qinggong.ts: 연속 대시·배후 이동·다단 도약·활강·천마군림보)
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Battle, BattleEvent } from '../core/combat';
import type { MoveInfo } from '../core/moves';
import type { Bark, BarkDirector } from '../core/barks';
import { sfx } from './sfx';
import { FxKit, Trail, flavorOf, fxColor, type FxReq } from './three/fx';
import type { Look } from './three/figure';
import { createBody, type Body, type BodyState } from './three/avatar';
import { createStage, type Stage } from './three/render';
import { COMBOS, MOTIONS, effFamily, kindOf, motionOf, sample, scenery, type Kind, type Motion } from './three/motion';
import { GLIDE_FALL, MARCH, StepCtl, behind, foeStepFor, qinggongOf } from './qinggong';
import { BODY, clampArena, separate } from './action/bodies';
import { FoeMind, type DashKind, type FoeView } from './action/mind';

interface Skill { slot: 0 | 1; move: MoveInfo; family: FxReq['family']; natures: FxReq['natures']; art: string }
interface Act { id: number; kind: 'attack'; motion: Motion; dur: number; t: number; hitIdx: number; skill: Skill; big: boolean; step: number } // step: 연속기 몇 타째(0~2), 스킬은 -1
interface Actor {
  pos: THREE.Vector3; vy: number; yaw: number; act: Act | null;
  dash: number; dashCd: number; hurt: number; dodge: number; block: boolean; walk: number; moving: number;
  next: number; comboWin: number; queued: boolean; // 연속기: 다음 타, 이어 칠 수 있는 남은 시간, 미리 누른 입력
  down: number; blockHit: number; // 넘어짐(초), 막고 밀림(초)
  cd: Record<string, number>; // 절초 쿨타임(초)
}

const ARENA = 22;
const GRAV = 16;

/** 공격 사거리: 계열·병기에 따라 */
function reachOf(family: FxReq['family'], big: boolean) {
  const base = family === 'spear' ? 2.7 : family === 'sword' || family === 'blade' ? 2.3 : family === 'hidden' || family === 'item' || family === 'poison' ? 7 : family === 'palm' ? 2.6 : 1.9;
  return base + (big ? 1.2 : 0);
}

export default function ActionBattle({ b, looks, names, barks, lines, onEnd, onTurnMode }: {
  b: Battle; looks: [Look, Look]; names: [string, string]; onEnd: () => void; onTurnMode: () => void;
  barks?: BarkDirector; lines?: { open: string; reply: string; foeLose: string; foeWin: string; speaker: string };
}) {
  const host = useRef<HTMLDivElement>(null);
  const [locked, setLocked] = useState(false);
  const startRef = useRef<() => void>(() => {});
  const [hud, setHud] = useState({ hp: [b.S[0].hp, b.S[1].hp], loaded: -1, cds: [0, 0, 0, 0], dashCd: 0, charges: 1, march: 0, banner: '' as string });
  // 내 경공: 대시·점프 방식
  const [qgInfo] = useState(() => qinggongOf(b.S[0].d.move?.art ?? null, b.S[0].d.move?.mastery ?? 0));
  const [says, setSays] = useState<[{ id: number; text: string } | null, { id: number; text: string } | null]>([null, null]);
  const [pops, setPops] = useState<{ id: number; x: number; y: number; text: string; kind: string }[]>([]);
  // 스킬 1~4: 절초·비기 (없으면 두 번째 무공의 초식)
  const [skills] = useState<Skill[]>(() => {
    const opts = b.options(0);
    const all = opts.flatMap((o) => o.moves.map((m) => ({ slot: o.slot, move: m as MoveInfo, family: o.art.family as FxReq['family'], natures: o.art.natures, art: o.art.name })));
    const special = all.filter((s) => s.move.tier !== 'move');
    const extra = all.filter((s) => s.move.tier === 'move' && s.slot === 1);
    return [...special, ...extra].slice(0, 4);
  });
  const basics = (() => {
    const o = b.options(0)[0];
    return o ? o.moves.filter((m) => m.tier === 'move').map((m) => ({ slot: o.slot, move: m as MoveInfo, family: o.art.family as FxReq['family'], natures: o.art.natures, art: o.art.name })) : [];
  })();

  useEffect(() => {
    const el = host.current!;
    let stage: Stage;
    try { stage = createStage(el, { fov: 55, shadow: 14, groundR: 110, fog: [24, 85] }); } catch { onTurnMode(); return; }
    const { scene, cam, sun } = stage;
    const canvas = stage.renderer.domElement;
    const ring = new THREE.Mesh(new THREE.RingGeometry(ARENA - 0.12, ARENA, 160), new THREE.MeshBasicMaterial({ color: '#8a7a5a', transparent: true, opacity: 0.6 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02;
    scene.add(ring);
    scenery(scene, 6);
    // 경기장 가장자리의 바위와 깃발: 넓은 땅에서 거리감을 준다
    const edgeM = new THREE.MeshStandardMaterial({ color: '#8b8475', roughness: 0.85, flatShading: true }), poleM = new THREE.MeshStandardMaterial({ color: '#4a3a2a', roughness: 0.8 }), flagM = new THREE.MeshPhysicalMaterial({ color: '#a8322a', side: THREE.DoubleSide, roughness: 0.8, sheen: 0.6 });
    for (let k = 0; k < 16; k++) {
      const t = (k / 16) * Math.PI * 2, rr = ARENA + 1.2 + (k % 3) * 0.6;
      if (k % 4 === 0) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 6), poleM); pole.position.set(Math.cos(t) * rr, 1.6, Math.sin(t) * rr); pole.castShadow = true; scene.add(pole);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), flagM); flag.position.set(Math.cos(t) * rr + 0.45, 2.85, Math.sin(t) * rr); scene.add(flag);
      } else {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5 + (k % 3) * 0.3, 0), edgeM); rock.position.set(Math.cos(t) * rr, 0.25, Math.sin(t) * rr); rock.rotation.set(k, k * 2, 0); rock.castShadow = rock.receiveShadow = true; scene.add(rock);
      }
    }
    const rigs: Body[] = looks.map((lk) => { const r = createBody(lk); scene.add(r.root); return r; });
    const kit = new FxKit(scene, cam);
    const trails = rigs.map(() => new Trail(scene));
    let frameDt = 0, ghostT = 0, ghostNow = false;
    const mindFlavor = looks.map((l) => (l.mind ? flavorOf(l.mind.art, l.mind.natures) : null));
    const A: [Actor, Actor] = [0, 1].map((i) => ({
      pos: new THREE.Vector3(i ? 3 : -3, 0, i ? -3 : 3), vy: 0, yaw: 0, act: null, dash: 0, dashCd: 0, hurt: 0, dodge: 0, block: false, walk: 0, moving: 0, cd: {}, next: 0, comboWin: 0, queued: false, down: 0, blockHit: 0,
    })) as [Actor, Actor];
    A.forEach((a, i) => { const d = A[1 - i].pos.clone().sub(a.pos); a.yaw = Math.atan2(d.x, d.z); });

    // 능력치 → 움직임: 속도가 빠를수록 빨리 걷고, 경지가 높을수록 반응이 빠르고 자주 친다
    const spd = (i: 0 | 1) => Math.min(1.5, Math.max(0.75, b.S[i].d.speed / Math.max(1, b.S[0].d.speed)));
    const foeStage = b.S[1].f.stage;
    const foeSkill = Math.min(1, foeStage / 18 + spd(1) * 0.15); // 0~1
    // 경공: 양쪽 모두 장착한 경공대로 움직인다 (적은 FoeMind가 고른 대시를 foeStepFor로 경공 동작으로 바꾼다)
    const foeQ = qinggongOf(b.S[1].d.move?.art ?? null, b.S[1].d.move?.mastery ?? 0);
    foeQ.dashCd *= (1 - foeSkill * 0.45) / 1.1; // 적은 경지가 높을수록 대시를 자주 쓴다 (FoeMind 조정값 유지)
    const qgs = [new StepCtl(qgInfo), new StepCtl(foeQ)] as const;
    const qg = qgs[0];
    const dashDir: (THREE.Vector3 | null)[] = [null, null]; // 정해진 대시 방향 (없으면 입력·바라보는 쪽)
    let gliding = false;
    // 적 AI: 간보기·허초·압박·반격·막기·피하기·물러서기 (src/ui/action/mind.ts)
    const mind = new FoeMind({ skill: foeSkill, agility: Math.min(1, b.S[1].d.evade / 30), aggression: 0.35 + Math.random() * 0.4 });
    let actSeq = 0, autoBlock = 0; // autoBlock: 자동 판단이 '방어'를 골랐을 때 막는 시간

    // 입력
    const keys = new Set<string>();
    // 카메라는 내 인물 뒤에서 적을 바라보게 시작한다
    let yaw = Math.atan2(A[0].pos.x - A[1].pos.x, A[0].pos.z - A[1].pos.z), pitch = 0.25, clickQ = false, blocking = false, loaded = -1, paused = true, free = false; // free: 포인터 잠금이 안 되는 환경에서 잠금 없이 조작
    const onKey = (e: KeyboardEvent, down: boolean) => {
      if (e.code === 'Escape') { if (free) { paused = true; setLocked(false); keys.clear(); } return; }
      if (down) keys.add(e.code); else keys.delete(e.code);
      if (!down || paused) return;
      const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (n >= 0 && skills[n]) { loaded = loaded === n ? -1 : n; sfx.focus(1); }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (A[0].pos.y <= 0.001) A[0].vy = qg.q.jumpV;
        else if (qg.airJump()) { A[0].vy = qg.q.jumpV * 0.85; kit.ring(A[0].pos.clone(), new THREE.Color('#d8ecff'), 0.7); sfx.miss(); } // 허공을 한 번 더 딛는다
      }
      if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) stepPress(0);
    };
    const kd = (e: KeyboardEvent) => onKey(e, true), ku = (e: KeyboardEvent) => onKey(e, false);
    const mm = (e: MouseEvent) => { if (paused) return; yaw -= e.movementX * 0.0032; pitch = Math.max(-0.2, Math.min(0.9, pitch + e.movementY * 0.0026)); };
    const md = (e: MouseEvent) => {
      if (paused) { canvas.requestPointerLock(); return; }
      if (e.button === 0) clickQ = true;
      if (e.button === 2) blocking = true;
    };
    const mu = (e: MouseEvent) => { if (e.button === 2) blocking = false; };
    const lockCh = () => { paused = document.pointerLockElement !== canvas; setLocked(!paused); if (paused) { keys.clear(); blocking = false; } };
    const lockErr = () => { free = true; paused = false; setLocked(true); };
    startRef.current = () => { if (free) { paused = false; setLocked(true); } else canvas.requestPointerLock(); };
    const ctx = (e: Event) => e.preventDefault();
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    document.addEventListener('mousemove', mm); canvas.addEventListener('mousedown', md); window.addEventListener('mouseup', mu);
    document.addEventListener('pointerlockchange', lockCh); document.addEventListener('pointerlockerror', lockErr); canvas.addEventListener('contextmenu', ctx);

    const resize = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; stage.resize(w, h); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    let popId = 0;
    // 외침: 체력 막대 밑에 말풍선으로 띄운다
    const speak = (side: 0 | 1, text: string, delay = 0) => {
      const id = ++popId;
      const set = (v: { id: number; text: string } | null) => setSays((x) => { if (!v && x[side]?.id !== id) return x; const n: typeof x = [x[0], x[1]]; n[side] = v; return n; });
      setTimeout(() => set({ id, text }), delay);
      setTimeout(() => set(null), delay + 1600 + text.length * 45);
    };
    const voice = (bs: Bark[], delay = 0) => bs.forEach((x) => speak(x.side, x.text, x.sit === 'foeUlt' ? delay + 250 : delay));
    let opened = false;
    const pop = (at: THREE.Vector3, text: string, kind: string) => {
      const v = at.clone().setY(at.y + 2.2).project(cam);
      const id = ++popId;
      setPops((ps) => [...ps, { id, x: (v.x + 1) / 2 * el.clientWidth, y: (1 - v.y) / 2 * el.clientHeight, text, kind }]);
      setTimeout(() => setPops((ps) => ps.filter((p) => p.id !== id)), 1000);
    };
    const facing = (i: 0 | 1) => new THREE.Vector3(Math.sin(A[i].yaw), 0, Math.cos(A[i].yaw));
    const toFoe = (i: 0 | 1) => A[1 - i].pos.clone().sub(A[i].pos).setY(0);

    /** Shift: 장착한 경공대로 대시·배후 이동·군림보. 적은 AI가 dir(대시 방향)을 정해 부른다 */
    const stepPress = (i: 0 | 1, dir?: THREE.Vector3, want?: 'dash' | 'blink' | 'march') => {
      const me = A[i], foe = A[1 - i], c = qgs[i];
      const r = c.press(toFoe(i).length(), want);
      if (r === 'dash') { me.dash = c.q.dashTime; me.dodge = c.q.dodge; dashDir[i] = dir ?? null; kit.dust(me.pos.clone(), 0.8); sfx.miss(); }
      else if (r === 'blink') {
        // 그림자처럼 사라져 상대의 등 뒤에 나타난다
        kit.ghost(rigs[i].root, trails[i].color.clone().lerp(new THREE.Color('#ffffff'), 0.3), 0.5);
        kit.dust(me.pos.clone(), 0.7);
        const p = behind(foe.pos, foe.yaw);
        const rr = Math.hypot(p.x, p.z), lim = ARENA - 0.5;
        me.pos.set(rr > lim ? p.x * lim / rr : p.x, me.pos.y, rr > lim ? p.z * lim / rr : p.z);
        const d = toFoe(i); me.yaw = Math.atan2(d.x, d.z);
        if (i === 0) yaw = Math.atan2(me.pos.x - foe.pos.x, me.pos.z - foe.pos.z); // 카메라도 내 뒤로
        me.dodge = Math.max(me.dodge, 0.35); me.act = null;
        kit.dust(me.pos.clone(), 0.7); sfx.miss();
      } else if (r === 'march') {
        sfx.gong(); kit.pillar(me.pos.clone(), new THREE.Color('#b0201c'), 0.8);
        setHud((h) => ({ ...h, banner: `${names[i]} · ${c.q.name}` })); setTimeout(() => setHud((h) => ({ ...h, banner: '' })), 1100);
      }
      return r;
    };

    /** 천마군림보 발걸음: 주변을 짓눌러 경공의 힘으로 피해를 준다 */
    const stomp = (i: 0 | 1) => {
      const me = A[i], foe = A[1 - i];
      const c = new THREE.Color('#b0201c');
      kit.ring(me.pos.clone().setY(0.05), c, MARCH.radius / 2.2, 0, 0.45); kit.dust(me.pos.clone(), 1.1); kit.shake = Math.max(kit.shake, 0.35);
      if (toFoe(i).length() > MARCH.radius || Math.abs(foe.pos.y - me.pos.y) > 1.2) return;
      const n0 = b.events.length;
      b.stepHit(i, MARCH.power);
      for (const e of b.events.slice(n0) as BattleEvent[]) {
        if (e.miss) { pop(foe.pos, '회피', 'miss'); continue; }
        if (e.dmg <= 0) continue;
        pop(foe.pos, `${e.crit ? '치명 ' : ''}${e.dmg}`, e.crit ? 'crit' : 'dmg'); sfx.hit(true);
        foe.hurt = Math.max(foe.hurt, 0.3);
        if (foe.act && !foe.act.big) foe.act = null;
        foe.pos.addScaledVector(toFoe(i).normalize(), 0.7);
      }
      setHud((h) => ({ ...h, hp: [b.S[0].hp, b.S[1].hp] }));
    };

    /** 연속기 한 타: 무공 계열·병기마다 다른 1·2·3타 */
    const kinds = [0, 1].map((i) => kindOf((i === 0 ? basics[0]?.family : (b.options(1)[0]?.art.family as FxReq['family'])) ?? 'fist', looks[i].weapon)) as [Kind, Kind];
    const foeBasics = () => { const o = b.options(1)[0]; return o ? o.moves.filter((m) => m.tier === 'move').map((m) => ({ slot: o.slot, move: m as MoveInfo, family: o.art.family as FxReq['family'], natures: o.art.natures, art: o.art.name })) : []; };
    const startCombo = (i: 0 | 1) => {
      const a = A[i];
      const list = i === 0 ? basics : foeBasics();
      if (!list.length) return;
      const step = a.comboWin > 0 ? a.next : 0;
      const skill = list[step % list.length];
      const motion = looks[i].beast ? MOTIONS.punch[0] : COMBOS[kinds[i]][step];
      const dur = [0.36, 0.4, 0.58][step] / spd(i) * (kinds[i] === 'blade' || kinds[i] === 'staff' ? 1.15 : 1);
      a.act = { id: ++actSeq, kind: 'attack', motion, dur, t: 0, hitIdx: 0, skill, big: false, step };
      a.next = (step + 1) % 3;
      a.queued = false;
      trails[i].color.copy(fxColor(skill.natures));
      if (step === 2) kit.dust(a.pos.clone(), 0.9);
    };

    /** 공격 시작 */
    const startAttack = (i: 0 | 1, skill: Skill) => {
      const big = skill.move.tier === 'ultimate';
      const q: FxReq = { side: i, family: skill.family, natures: skill.natures, tier: skill.move.tier, move: skill.move.name };
      const motion = looks[i].beast ? MOTIONS.punch[0] : motionOf(q, looks[i].weapon);
      const base = big ? 0.8 : 0.42;
      const dur = base / (big ? 1 : spd(i) * (i === 0 ? 1.05 : 1));
      A[i].act = { id: ++actSeq, kind: 'attack', motion, dur, t: 0, hitIdx: 0, skill, big, step: -1 };
      A[i].comboWin = 0;
      trails[i].color.copy(fxColor(skill.natures));
      if (big) { sfx.gong(); setHud((h) => ({ ...h, banner: `${names[i]} · ${skill.move.name}` })); setTimeout(() => setHud((h) => ({ ...h, banner: '' })), 1100); kit.pillar(A[i].pos.clone(), fxColor(skill.natures), 1); kit.stop = 0.12; }
      if (skill.move.tier === 'finisher') A[i].cd[skill.move.name] = 4.5;
      if (barks && skill.move.tier !== 'move') voice(barks.shout(i, skill.move.tier, skill.move.name, skill.art));
    };

    /** 타격 판정: 사거리·방향이 맞으면 Battle.act로 실제 피해를 계산한다 */
    const resolve = (i: 0 | 1, act: Act, main: boolean) => {
      const j = (1 - i) as 0 | 1;
      const d = toFoe(i);
      const dist = d.length();
      const reach = reachOf(effFamily(act.skill.family, looks[i].weapon), act.big);
      const ang = facing(i).angleTo(d.clone().normalize());
      const inRange = dist <= reach && ang < (act.big ? 1.2 : 0.9) && Math.abs(A[i].pos.y - A[j].pos.y) < 1.6;
      const from = A[i].pos.clone().setY(1.4), to = A[j].pos.clone().setY(1.4);
      if (!inRange) { if (main) kit.slash(from.clone().addScaledVector(facing(i), 1.4), fxColor(act.skill.natures), 0.7); return; }
      if (A[j].dodge > 0) { if (main) { pop(A[j].pos, '회피', 'miss'); sfx.miss(); const x = barks?.cue(j, 'evade'); if (x) speak(x.side, x.text); } return; }
      const q: FxReq = { side: i, family: effFamily(act.skill.family, looks[i].weapon), natures: act.skill.natures, tier: act.skill.move.tier, move: act.skill.move.name, art: act.skill.art };
      const heavy = act.big || act.step === 2;
      if (heavy) q.tier = act.big ? 'ultimate' : 'finisher';
      if (!main) { kit.play({ ...q, tier: 'move' }, from, to, 0); A[j].hurt = Math.max(A[j].hurt, 0.12); sfx.hit(false); return; }
      if (A[j].block) b.S[j].stance = 'defend';
      const n0 = b.events.length;
      b.act(i, { type: 'attack', slot: act.skill.slot, move: act.skill.move, focus: act.step === 2 ? 2 : i === 0 ? 1 : 0 });
      b.S[i].cooldown = {}; // 쿨타임은 액션 쪽에서 시간으로 잰다
      const evs = b.events.slice(n0) as BattleEvent[];
      if (barks) for (const e of evs) voice(barks.react(e, true));
      for (const e of evs) {
        const tgt = e.side === i ? A[j] : A[i];
        if (e.miss) { pop(tgt.pos, '빗나감', 'miss'); sfx.miss(); kit.play({ ...q, miss: true }, from, to, 0); continue; }
        if (e.dmg <= 0) continue;
        kit.play({ ...q, crit: e.crit }, from, to, 0);
        pop(tgt.pos, `${e.crit ? '치명 ' : ''}${e.dmg}`, act.big ? 'ult' : e.crit ? 'crit' : act.skill.move.tier === 'finisher' ? 'fin' : 'dmg');
        const away = d.clone().normalize().multiplyScalar(e.side === i ? 1 : -1);
        if (e.note === '막아냄') {
          // 막았다: 병기 끝에서 불꽃이 튀고 몸이 밀린다
          sfx.block(); pop(tgt.pos, '막아냄', 'info');
          const ti = (e.side === i ? j : i) as 0 | 1;
          rigs[ti].tip.getWorldPosition(v);
          kit.sparks(v.clone(), new THREE.Color('#ffd27a'), 26, 1.1);
          tgt.blockHit = 0.25;
          tgt.pos.addScaledVector(away, heavy ? 0.8 : 0.35);
          continue;
        }
        if (e.crit) sfx.crit(); else sfx.hit(heavy);
        if (qgs[tgt === A[0] ? 0 : 1].march > 0) { tgt.pos.addScaledVector(away, 0.15); continue; } // 군림보 중에는 흔들리지 않는다
        tgt.hurt = Math.max(tgt.hurt, heavy || e.crit ? 0.45 : 0.28);
        if (tgt.act && !tgt.act.big) tgt.act = null; // 비기 중에는 끊기지 않는다
        tgt.pos.addScaledVector(away, act.big ? 1.6 : act.step === 2 ? 1.1 : 0.4);
        if (act.big || (act.step === 2 && e.crit)) { tgt.down = 1.1; tgt.hurt = 1.1; kit.dust(tgt.pos.clone(), 1.2); } // 넘어뜨린다
      }
      b.S[j].stance = null;
      setHud((h) => ({ ...h, hp: [b.S[0].hp, b.S[1].hp] }));
    };

    /** 적의 이동기: AI가 뜻(kind)과 방향만 정하고, 실제 움직임은 여기서 한다. 경공별 이동기는 이 함수에서 갈라진다 */
    /** 적의 대시: FoeMind가 고른 종류를 그 적의 경공 동작(대시·배후 이동·군림보)으로 실행한다 (qinggong.ts foeStepFor) */
    const foeDash = (dir: { x: number; z: number }, kind: DashKind) => {
      const want = foeStepFor(qgs[1], kind, toFoe(1).length());
      return want ? stepPress(1, want === 'dash' ? new THREE.Vector3(dir.x, 0, dir.z).normalize() : undefined, want) : null;
    };

    /** 적의 생각: 상황을 FoeMind에 넘기고, 돌려받은 명령(이동·막기·대시·공격)을 실행한다 */
    const think = (dt: number) => {
      const me = A[1], you = A[0];
      const ya = you.act;
      const view: FoeView = {
        self: me.pos, foe: you.pos, arena: ARENA - 0.5,
        myReach: reachOf(effFamily(basicsFoe()[0]?.family ?? 'fist', looks[1].weapon), false),
        foeReach: reachOf(effFamily(basics[0]?.family ?? 'fist', looks[0].weapon), false),
        hp: b.S[1].hp / b.maxHp[1], foeHp: b.S[0].hp / b.maxHp[0],
        busy: !!me.act || me.hurt > 0 || me.down > 0, hurt: me.hurt > 0,
        comboStep: me.act ? me.act.step : -1, actProg: me.act ? me.act.t / me.act.dur : 0,
        foeAct: ya ? { id: ya.id, untilHit: (ya.motion.hits[0] ?? 0.5) * ya.dur - ya.t, spent: ya.hitIdx >= ya.motion.hits.length, big: ya.big } : null,
        foeDown: you.down > 0, foeBlocking: you.block, foeDodging: you.dodge > 0,
        blocked: me.blockHit > 0, dashReady: qgs[1].ready && me.dash <= 0,
      };
      const c = mind.update(view, dt);
      autoBlock -= dt;
      me.block = (c.block || autoBlock > 0) && !me.act;
      if (c.queue && me.act) me.queued = true;
      if (c.breakout && view.dashReady && !me.act?.big) { me.hurt = 0; me.down = 0; me.act = null; pop(me.pos, '몸을 빼냄', 'info'); }
      if (c.dash && c.dashKind && view.dashReady && !me.act && me.hurt <= 0) foeDash(c.dash, c.dashKind);
      if (c.attack && !view.busy) {
        if (c.attack === 'combo') { if (foeBasics().length) startCombo(1); }
        else {
          const { action } = b.auto(1);
          if (action.type === 'attack') {
            const o = b.options(1).find((x) => x.slot === action.slot) ?? b.options(1)[0];
            if (action.move.tier === 'move') startCombo(1);
            else startAttack(1, { slot: action.slot, move: action.move, family: (o?.art.family ?? 'fist') as FxReq['family'], natures: o?.art.natures ?? [], art: o?.art.name ?? '' });
          } else if (action.type === 'defend') autoBlock = 0.8;
          else { const n0 = b.events.length; b.act(1, action); const e = b.events[n0]; if (e && e.dmg < 0) { pop(me.pos, `+${-e.dmg}`, 'heal'); sfx.heal(); } if (barks) for (const x of b.events.slice(n0)) voice(barks.react(x)); }
        }
        if (me.act) { const d = toFoe(1); me.yaw = Math.atan2(d.x, d.z); }
      }
      return { move: new THREE.Vector3(c.move.x, 0, c.move.z) };
    };
    const basicsFoe = () => (b.options(1)[0]?.moves ?? []).map(() => ({ family: (b.options(1)[0]?.art.family ?? 'fist') as FxReq['family'] }));

    const clock = new THREE.Clock();
    let raf = 0, now = 0, endT = -1;
    const v = new THREE.Vector3(), v2 = new THREE.Vector3();
    let hudT = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const raw = Math.min(0.05, clock.getDelta());
      const slow = kit.stop > 0 ? 0.08 : 1;
      kit.stop = Math.max(0, kit.stop - raw);
      const dt = (paused && endT < 0 ? 0 : raw) * slow;
      now += dt;
      kit.tick(dt);
      frameDt = dt; ghostT -= dt;
      ghostNow = ghostT <= 0; // 0.05초마다 잔상 하나
      if (ghostNow) ghostT = 0.09;
      if (!b.done && !paused) {
        if (!opened && lines) { opened = true; speak(1, lines.open); if (lines.speaker !== 'beast') speak(0, lines.reply, 1400); }
        // ── 내 인물
        const me = A[0];
        const camF = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        const camR = new THREE.Vector3(-camF.z, 0, camF.x);
        const wish = new THREE.Vector3();
        if (keys.has('KeyW')) wish.add(camF); if (keys.has('KeyS')) wish.sub(camF);
        if (keys.has('KeyD')) wish.add(camR); if (keys.has('KeyA')) wish.sub(camR);
        me.block = blocking && !me.act;
        if (clickQ && !me.act && me.hurt <= 0) {
          clickQ = false;
          let sk: Skill | undefined;
          if (loaded >= 0) {
            const s = skills[loaded];
            const ready = s.move.tier === 'ultimate' ? !b.S[0].ultUsed[s.slot] : !(me.cd[s.move.name] > 0);
            if (ready) { sk = s; loaded = -1; } else { pop(me.pos, '아직 못 쓴다', 'info'); loaded = -1; }
          }
          const d = toFoe(0);
          me.yaw = d.length() < 8 && camF.angleTo(d.clone().normalize()) < 1.3 ? Math.atan2(d.x, d.z) : Math.atan2(camF.x, camF.z);
          if (sk) startAttack(0, sk); else startCombo(0);
        } else if (clickQ && me.act) {
          // 연속기 중에 누르면 다음 타를 예약한다
          if (me.act.step >= 0 && me.act.step < 2 && me.act.t / me.act.dur > 0.3) me.queued = true;
          clickQ = false;
        }
        if (qg.tick(dt, me.pos.y <= 0.001).stomp) stomp(0);
        stepActor(0, wish.lengthSq() ? wish.normalize() : wish, dt, 5.2 * spd(0) * qg.q.runMult * (qg.march > 0 ? MARCH.speed : gliding ? 1.5 : 1));
        // ── 적
        const { move } = think(dt);
        if (qgs[1].tick(dt, A[1].pos.y <= 0.001).stomp) stomp(1);
        stepActor(1, move, dt, 4.6 * spd(1) * (0.8 + foeSkill * 0.3) * qgs[1].q.runMult * (qgs[1].march > 0 ? MARCH.speed : 1));
        // 둘이 겹치지 않게 (예전 식은 normalize 뒤 길이를 재서 오히려 서로 끌어당겼다)
        separate(A[0].pos, A[1].pos, ARENA - 0.5, facing(0));
        if (b.done) { endT = now; if (lines) speak(1, b.winner === 0 ? lines.foeLose : lines.foeWin, 200); }
      }
      if (endT >= 0 && now - endT > 1.4) { endT = -2; onEnd(); }
      // ── 그리기
      rigs.forEach((r, i) => drawActor(r, i as 0 | 1));
      sun.position.set(A[0].pos.x - 5, 10, A[0].pos.z + 6); sun.target.position.copy(A[0].pos);
      // 카메라: 내 인물 뒤
      const me = A[0];
      const dist = 5.2;
      const camPos = me.pos.clone().add(new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch) * dist, 1.6 + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist));
      if (cam.position.lengthSq() === 0) cam.position.copy(camPos);
      cam.position.lerp(camPos, 0.35);
      if (kit.shake > 0) { cam.position.x += (Math.random() - 0.5) * 0.15 * kit.shake; cam.position.y += (Math.random() - 0.5) * 0.15 * kit.shake; }
      cam.lookAt(me.pos.x, me.pos.y + 1.5, me.pos.z);
      stage.render();
      hudT -= raw;
      if (hudT <= 0) {
        hudT = 0.1;
        setHud((h) => ({ ...h, hp: [b.S[0].hp, b.S[1].hp], loaded, dashCd: qg.march > 0 ? 0 : qg.cooldown, charges: qg.charges, march: qg.march, cds: skills.map((s) => s.move.tier === 'ultimate' ? (b.S[0].ultUsed[s.slot] ? -1 : 0) : A[0].cd[s.move.name] ?? 0) }));
      }
    };

    /** 한 인물의 이동·점프·대시·공격 진행 */
    function stepActor(i: 0 | 1, wish: THREE.Vector3, dt: number, speed: number) {
      const a = A[i];
      a.dashCd = Math.max(0, a.dashCd - dt); a.dodge = Math.max(0, a.dodge - dt); a.hurt = Math.max(0, a.hurt - dt);
      a.comboWin = Math.max(0, a.comboWin - dt); a.down = Math.max(0, a.down - dt); a.blockHit = Math.max(0, a.blockHit - dt);
      for (const k of Object.keys(a.cd)) a.cd[k] = Math.max(0, a.cd[k] - dt);
      // 공격 진행: 키프레임의 앞으로 나감(f)을 실제 이동으로 쓴다
      if (a.act) {
        const act = a.act;
        const k0 = Math.min(1, act.t / act.dur);
        act.t += dt;
        const k1 = Math.min(1, act.t / act.dur);
        const df = sample(act.motion, k1).f - sample(act.motion, k0).f;
        const fwd = facing(i);
        const d = toFoe(i);
        const room = Math.max(0, d.length() - BODY - 0.05);
        a.pos.addScaledVector(fwd, Math.max(-1, Math.min(room, df * 0.75)));
        const hits = act.motion.hits;
        while (act.hitIdx < hits.length && k1 >= hits[act.hitIdx]) { resolve(i, act, act.hitIdx === hits.length - 1); act.hitIdx++; }
        if (k1 >= 1) {
          const wasStep = act.step;
          a.act = null;
          if (wasStep >= 0 && wasStep < 2) {
            a.comboWin = 0.45;
            if (a.queued) {
              const d = toFoe(i); if (d.length() < 6) a.yaw = Math.atan2(d.x, d.z);
              startCombo(i);
            }
          } else a.comboWin = 0;
        }
        wish = new THREE.Vector3();
      }
      if (a.hurt > 0) wish = new THREE.Vector3();
      const sp = speed * (a.block ? 0.4 : 1);
      if (a.dash > 0) {
        a.dash -= dt;
        const dir = dashDir[i] ?? (wish.lengthSq() ? wish : facing(i));
        a.pos.addScaledVector(dir, qgs[i].q.dashSpeed * dt);
        if (a.dash <= 0) dashDir[i] = null;
      } else a.pos.addScaledVector(wish, sp * dt);
      a.moving = wish.lengthSq() > 0 ? Math.min(1, a.moving + dt * 6) : Math.max(0, a.moving - dt * 6);
      if (a.moving > 0) a.walk += dt * sp * 2.2;
      if (wish.lengthSq() && !a.act) {
        const target = i === 0 && !a.block ? Math.atan2(wish.x, wish.z) : Math.atan2(toFoe(i).x, toFoe(i).z);
        let dy = target - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        a.yaw += dy * Math.min(1, dt * 12);
      } else if (!a.act && i === 1) a.yaw = Math.atan2(toFoe(1).x, toFoe(1).z);
      // 중력·땅
      a.vy -= GRAV * dt;
      if (i === 0) { gliding = qg.q.glide && keys.has('Space') && a.vy < GLIDE_FALL && a.pos.y > 0.4; if (gliding) a.vy = GLIDE_FALL; } // 활강: 천천히 내려앉는다
      a.pos.y = Math.max(0, a.pos.y + a.vy * dt); if (a.pos.y <= 0) a.vy = 0;
      // 경기장 밖으로 못 나간다
      clampArena(a.pos, ARENA - 0.5);
    }

    function drawActor(r: Body, i: 0 | 1) {
      const a = A[i];
      let up = 0, spin = 0, swinging = false;
      let st: BodyState = { mode: 'idle' };
      if (a.act) {
        const k = Math.min(1, a.act.t / a.act.dur);
        const s = sample(a.act.motion, k);
        up = s.up; spin = s.spin; swinging = k > 0.1 && k < 0.8;
        st = { mode: 'attack', k, motion: a.act.motion, kind: kinds[i], step: Math.max(0, a.act.step), big: a.act.big };
      } else if (a.down > 0) st = { mode: 'ko' }; // 넘어졌다가 일어난다
      else if (a.hurt > 0) st = { mode: 'hurt', k: Math.max(0, 1 - a.hurt / 0.45), big: a.hurt > 0.3 };
      else if (a.dash > 0) st = { mode: 'dash', k: 1 - a.dash / qgs[i].q.dashTime };
      else if (a.block) st = { mode: 'block' };
      else if (a.pos.y > 0.05) st = { mode: 'jump' };
      else if (a.moving > 0.2) st = { mode: 'run', speed: 1 };
      if (b.done) st = b.winner !== i ? { mode: 'ko' } : { mode: 'idle' };
      r.root.position.set(a.pos.x, a.pos.y + up, a.pos.z);
      r.root.rotation.y = a.yaw + spin;
      r.set(st, frameDt, now);
      if (r.ghostable && (a.dash > 0 || (i === 0 && gliding) || (a.act?.big && a.act.t / a.act.dur < 0.7)) && ghostNow) kit.ghost(r.root, trails[i].color.clone().lerp(new THREE.Color('#ffffff'), 0.3));
      r.root.updateMatrixWorld(true);
      trails[i].update(r.tip.getWorldPosition(v), r.base.getWorldPosition(v2), swinging);
      if (ghostNow) { // 무공의 기운이 흩날린다
        if (swinging && a.act) kit.ambient(flavorOf(a.act.skill.art, a.act.skill.natures), v.clone(), 2);
        else if (mindFlavor[i] && !r.beast && !(b.done && b.winner !== i)) kit.ambient(mindFlavor[i]!, a.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.4 + Math.random() * 1.2, (Math.random() - 0.5) * 0.7)), 1);
      }
      const red = a.hurt > 0.15;
      const glow = a.act?.big ? 0.5 : a.dodge > 0 ? 0.3 : 0;
      r.tint(red ? '#c0281c' : glow ? '#e0b040' : null, red ? 0.6 : glow);
      (r.aura.material as THREE.MeshBasicMaterial).opacity = a.act?.big ? 0.85 : 0;
      r.aura.scale.setScalar(1 + ((now * 1.5) % 1) * 0.6);
    }

    loop();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku);
      document.removeEventListener('mousemove', mm); canvas.removeEventListener('mousedown', md); window.removeEventListener('mouseup', mu);
      document.removeEventListener('pointerlockchange', lockCh); document.removeEventListener('pointerlockerror', lockErr);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      kit.clear(); trails.forEach((t) => t.dispose()); ro.disconnect();
      stage.dispose();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const hpPct = (i: 0 | 1) => `${Math.max(0, hud.hp[i] / b.maxHp[i]) * 100}%`;
  return (
    <div className="action">
      <div ref={host} className="action-canvas" />
      <div className="ahud top">
        {([0, 1] as const).map((i) => (
          <div key={i} className={`ahp ${i ? 'foe' : 'me'}`}>
            <b>{names[i]}</b>
            <div className="ahp-bar"><i style={{ width: hpPct(i) }} /></div>
            <span className="small">{Math.max(0, Math.round(hud.hp[i]))} / {Math.round(b.maxHp[i])}</span>
          </div>
        ))}
      </div>
      {hud.banner && <div className="abanner">{hud.banner}</div>}
      {([0, 1] as const).map((i) => says[i] && <div key={says[i]!.id} className={`asay ${i ? 'foe' : 'me'}`}><b>{names[i]}</b> “{says[i]!.text}”</div>)}
      <div className="crosshair" />
      {pops.map((p) => <span key={p.id} className={`apop pop ${p.kind}`} style={{ left: p.x, top: p.y }}>{p.text}</span>)}
      <div className="ahud bottom">
        {skills.map((s, n) => {
          const cd = hud.cds[n] ?? 0;
          return (
            <div key={n} className={`askill ${s.move.tier} ${hud.loaded === n ? 'loaded' : ''} ${cd !== 0 ? 'cool' : ''}`}>
              <kbd>{n + 1}</kbd>
              <span className="move-name">{s.move.name}</span>
              <span className="small">{cd < 0 ? '사용함' : cd > 0 ? `${cd.toFixed(1)}초` : s.move.tier === 'ultimate' ? '비기' : s.move.tier === 'finisher' ? '절초' : b.S[0].d.arts[s.slot]?.art.name ?? ''}</span>
            </div>
          );
        })}
        <div className={`askill dash ${hud.dashCd > 0 ? 'cool' : ''}`} title={qgInfo.label}>
          <kbd>Shift</kbd>
          <span className="move-name">{qgInfo.march ? (hud.march > 0 ? '군림 중' : '군림보') : qgInfo.blink ? '배후 이동' : '대시'}</span>
          <span className="small">{hud.march > 0 ? `${hud.march.toFixed(1)}초 남음` : hud.dashCd > 0 ? `${hud.dashCd.toFixed(1)}초` : qgInfo.charges > 1 ? `${hud.charges}/${qgInfo.charges}` : '준비'}</span>
        </div>
      </div>
      {!locked && (
        <div className="apause">
          <div className="apause-card">
            <h2>액션 전투</h2>
            <p className="small">화면을 클릭하면 시작 · Esc로 멈춤</p>
            <table className="keys small"><tbody>
              <tr><td>마우스</td><td>시점</td><td>WASD</td><td>이동</td></tr>
              <tr><td>왼클릭</td><td>공격</td><td>오른클릭</td><td>방어 (누르는 동안)</td></tr>
              <tr><td>Shift</td><td>대시 (무적)</td><td>Space</td><td>점프</td></tr>
              <tr><td>1~4</td><td colSpan={3}>절초·비기 장전 → 왼클릭으로 발동</td></tr>
              <tr><td>경공</td><td colSpan={3}>{qgInfo.name ? `${qgInfo.name}: ` : ''}{qgInfo.label}</td></tr>
            </tbody></table>
            <div className="row" style={{ justifyContent: 'center', marginTop: 10 }}>
              <button className="btn seal" onClick={() => startRef.current()}>시작</button>
              <button className="btn ghost" onClick={onTurnMode}>턴제로 싸운다</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

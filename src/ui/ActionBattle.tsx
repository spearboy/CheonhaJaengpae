// 액션 전투 (데스크톱 전용): 내 인물을 직접 조종한다. 피해 계산은 턴제와 같은 Battle 객체를 쓴다.
// 조작: 마우스 시점, 왼클릭 공격, 오른클릭 방어, Shift 대시, Space 점프, WASD 이동, 1~4 스킬 장전 → 왼클릭으로 발동, Tab 목표 바꾸기(다대일)
// 다대일(Melee): 인물 0번이 나, 1~N번이 적. 적 k번은 fights[k-1](1:1 Battle, 내 쪽은 공유)로 피해를 계산한다.
// 적은 한꺼번에 둘까지만 덤비고(공격 순번), 나머지는 둘레를 돌며 틈을 본다. 내 큰 동작은 곁의 적도 휩쓴다.
// 장착한 경공에 따라 Shift·Space가 달라진다 (qinggong.ts: 연속 대시·배후 이동·다단 도약·활강·천마군림보)
// 적의 공격에는 짧은 예비 동작(몸이 붉게 번쩍임)이 붙어 사람이 보고 막거나 피할 수 있다 (action/tuning.ts, 측정은 action/difficulty.test.ts)
// 저스트 회피: 적의 타격이 닿기 직전에 Shift로 피하면 적의 시간이 잠깐 느려지고, 그사이 1~4로 쓴 기술은 적 앞으로 파고들어 반드시 맞는다
// Q 전설 병기 전용기, R 천마강림: 한 전투에 한 번씩 (core/signature.ts, 연출 three/fxSpecial.ts)
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Battle, BattleEvent } from '../core/combat';
import { fightsOf, type Fightable } from '../core/melee';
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
import { AVATAR, SIGNATURES, avatarText, type Signature } from '../core/signature';
import { avatarAura, playAvatar, playSignature } from './three/fxSpecial';
import { JUST, TUNING } from './action/tuning';

interface Skill { slot: 0 | 1; move: MoveInfo; family: FxReq['family']; natures: FxReq['natures']; art: string; sig?: string } // sig: 전설 병기 전용기 (전설 id)
interface Act { id: number; kind: 'attack'; motion: Motion; dur: number; t: number; hitIdx: number; skill: Skill; big: boolean; step: number; sure?: boolean } // step: 연속기 몇 타째(0~2), 스킬은 -1. t가 음수면 예비 동작 중. sure: 저스트 회피 반격(반드시 맞음)
interface Actor { k: number; // 0: 나, 1~N: 적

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

/** 한꺼번에 덤비는 적 수 (공격 순번) */
const TOKENS = 2;
/** 휩쓸기: 큰 동작(3타·절초·비기)이 곁의 적에게 주는 위력 배율, 최대 몇 명 (추정치) */
const SWEEP = { mult: 0.6, max: 2 };

export default function ActionBattle({ b, looks, names, barks, lines, onEnd, onTurnMode }: {
  b: Fightable; looks: Look[]; names: string[]; onEnd: () => void; onTurnMode: () => void;
  barks?: BarkDirector; lines?: { open: string; reply: string; foeLose: string; foeWin: string; speaker: string };
}) {
  const host = useRef<HTMLDivElement>(null);
  const [locked, setLocked] = useState(false);
  const startRef = useRef<() => void>(() => {});
  const [F] = useState<Battle[]>(() => fightsOf(b));
  const N = F.length;
  /** 인물 i의 전투 쪽: 0번은 공유하는 내 쪽, 적 k는 fights[k-1]의 1번 */
  const sideOf = (i: number) => (i === 0 ? F[0].S[0] : F[i - 1].S[1]);
  const maxOf = (i: number) => (i === 0 ? F[0].maxHp[0] : F[i - 1].maxHp[1]);
  const hps = () => F.map((_, k) => sideOf(k + 1).hp);
  const [hud, setHud] = useState({ hp: hps(), me: sideOf(0).hp, tgt: 1, loaded: -1, cds: [0, 0, 0, 0], dashCd: 0, charges: 1, march: 0, banner: '' as string, just: false, flash: 0, sigUsed: false, avT: 0, avUsed: false });
  // 한 전투에 한 번: 전설 병기 전용기(Q), 천마강림(R)
  const [mySig] = useState<{ id: string; legend: string; s: Signature } | null>(() => { const l = sideOf(0).d.legend; return l && SIGNATURES[l.id] ? { id: l.id, legend: l.name, s: SIGNATURES[l.id] } : null; });
  const [myAvatar] = useState(() => sideOf(0).d.avatar);
  // 내 경공: 대시·점프 방식
  const [qgInfo] = useState(() => qinggongOf(sideOf(0).d.move?.art ?? null, sideOf(0).d.move?.mastery ?? 0));
  const [says, setSays] = useState<[{ id: number; text: string; who: string } | null, { id: number; text: string; who: string } | null]>([null, null]);
  const [pops, setPops] = useState<{ id: number; x: number; y: number; text: string; kind: string }[]>([]);
  // 스킬 1~4: 절초·비기 (없으면 두 번째 무공의 초식)
  const [skills] = useState<Skill[]>(() => {
    const opts = F[0].options(0);
    const all = opts.flatMap((o) => o.moves.map((m) => ({ slot: o.slot, move: m as MoveInfo, family: o.art.family as FxReq['family'], natures: o.art.natures, art: o.art.name })));
    const special = all.filter((s) => s.move.tier !== 'move');
    const extra = all.filter((s) => s.move.tier === 'move' && s.slot === 1);
    return [...special, ...extra].slice(0, 4);
  });
  const basics = (() => {
    const o = F[0].options(0)[0];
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
    const rigs: Body[] = looks.slice(0, N + 1).map((lk) => { const r = createBody(lk); scene.add(r.root); return r; });
    const kit = new FxKit(scene, cam);
    const trails = rigs.map(() => new Trail(scene));
    let frameDt = 0, ghostT = 0, ghostNow = false;
    const mindFlavor = looks.map((l) => (l.mind ? flavorOf(l.mind.art, l.mind.natures) : null));
    // 적이 여럿이면 내 앞쪽에 부채꼴로 늘어선다
    const startPos = (i: number) => {
      if (i === 0) return new THREE.Vector3(-3, 0, 3);
      if (N === 1) return new THREE.Vector3(3, 0, -3);
      const base = Math.atan2(6, -6), t = base + (i - 1 - (N - 1) / 2) * 0.45, r = i === 1 ? 7 : 8.5;
      return new THREE.Vector3(-3 + Math.sin(t) * r, 0, 3 + Math.cos(t) * r);
    };
    const A: Actor[] = Array.from({ length: N + 1 }, (_, i) => ({
      k: i, pos: startPos(i), vy: 0, yaw: 0, act: null, dash: 0, dashCd: 0, hurt: 0, dodge: 0, block: false, walk: 0, moving: 0, cd: {}, next: 0, comboWin: 0, queued: false, down: 0, blockHit: 0,
    }));
    const alive = (i: number) => sideOf(i).hp > 0;
    /** 내가 노리는 적 (1~N). Tab으로 고정하면 lock */
    let tgt = 1, lock = 0;
    const pickTarget = (camF: THREE.Vector3) => {
      if (lock && alive(lock)) { tgt = lock; return; }
      lock = 0;
      let best = -1, score = Infinity;
      for (let i = 1; i <= N; i++) {
        if (!alive(i)) continue;
        const d = A[i].pos.clone().sub(A[0].pos).setY(0);
        const sc = d.length() + camF.angleTo(d.normalize()) * 4; // 가깝고 내가 보는 쪽
        if (sc < score) { score = sc; best = i; }
      }
      if (best > 0) tgt = best;
    };
    A.forEach((a, i) => { const d = (i === 0 ? A[1] : A[0]).pos.clone().sub(a.pos); a.yaw = Math.atan2(d.x, d.z); });
    // 다대일: 노리는 적 발밑 표식
    const mark = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 40), new THREE.MeshBasicMaterial({ color: '#d0a040', transparent: true, opacity: 0.75 }));
    mark.rotation.x = -Math.PI / 2; mark.visible = N > 1; scene.add(mark);

    // 능력치 → 움직임: 속도가 빠를수록 빨리 걷고, 경지가 높을수록 반응이 빠르고 자주 친다
    // 다대일 보정으로 빨라진 내 속도는 걷는 속도에도 그대로 보인다 (적은 내 '보정 전' 속도에 견준다)
    const baseSpd = F[0].S[0].d.speed;
    const spd = (i: number) => Math.min(1.5, Math.max(0.75, sideOf(i).d.speed / Math.max(1, baseSpd)));
    const foeSkill = A.map((_, i) => (i === 0 ? 0 : Math.min(1, sideOf(i).f.stage / 18 + spd(i) * 0.15))); // 0~1
    // 경공: 모두 장착한 경공대로 움직인다 (적은 FoeMind가 고른 대시를 foeStepFor로 경공 동작으로 바꾼다)
    const qgs = A.map((_, i) => {
      if (i === 0) return new StepCtl(qgInfo);
      const q = qinggongOf(sideOf(i).d.move?.art ?? null, sideOf(i).d.move?.mastery ?? 0);
      q.dashCd *= (1 - foeSkill[i] * 0.45) / 1.1; // 적은 경지가 높을수록 대시를 자주 쓴다 (FoeMind 조정값 유지)
      return new StepCtl(q);
    });
    const qg = qgs[0];
    const dashDir: (THREE.Vector3 | null)[] = A.map(() => null); // 정해진 대시 방향 (없으면 입력·바라보는 쪽)
    let gliding = false;
    // 적 AI: 간보기·허초·압박·반격·막기·피하기·물러서기 (src/ui/action/mind.ts). 졸개일수록 덜 몰아붙인다
    const minds = A.map((_, i) => (i === 0 ? null : new FoeMind({ skill: foeSkill[i], agility: Math.min(1, sideOf(i).d.evade / 30), aggression: (0.35 + Math.random() * 0.4) * (i === 1 ? 1 : 0.8) })));
    let actSeq = 0;
    const autoBlock = A.map(() => 0); // 자동 판단이 '방어'를 골랐을 때 막는 시간

    /** 기술을 지금 쓸 수 있나. 저스트 회피 중(justOn)에는 절초 재사용 대기를 무시한다 (비기는 한 판에 한 번) */
    const usable = (n: number, justOn = false) => {
      const s = skills[n];
      return s.move.tier === 'ultimate' ? !sideOf(0).ultUsed[s.slot] : justOn || !(A[0].cd[s.move.name] > 0);
    };
    // 입력
    const keys = new Set<string>();
    // 카메라는 내 인물 뒤에서 적을 바라보게 시작한다
    let yaw = Math.atan2(A[0].pos.x - A[1].pos.x, A[0].pos.z - A[1].pos.z), pitch = 0.25, clickQ = false, blocking = false, loaded = -1, paused = true, free = false; // free: 포인터 잠금이 안 되는 환경에서 잠금 없이 조작
    const onKey = (e: KeyboardEvent, down: boolean) => {
      if (e.code === 'Escape') { if (free) { paused = true; setLocked(false); keys.clear(); } return; }
      if (down) keys.add(e.code); else keys.delete(e.code);
      if (!down || paused) return;
      if (e.code === 'Tab') {
        e.preventDefault();
        if (N > 1) { const live = A.filter((a) => a.k > 0 && alive(a.k)).map((a) => a.k); const at = live.indexOf(lock || tgt); lock = live[(at + 1) % live.length] ?? 0; if (lock) tgt = lock; sfx.focus(1); }
        return;
      }
      const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (n >= 0 && skills[n] && just > 0 && usable(n, true)) counterQ = n; // 저스트 회피 중에는 누르자마자 반격
      else if (n >= 0 && skills[n]) { loaded = loaded === n ? -1 : n; sfx.focus(1); }
      if (e.code === 'KeyQ' && !e.repeat) castSignature(0);
      if (e.code === 'KeyR' && !e.repeat) castAvatar(0);
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (A[0].pos.y <= 0.001) A[0].vy = qg.q.jumpV;
        else if (qg.airJump()) { A[0].vy = qg.q.jumpV * 0.85; kit.ring(A[0].pos.clone(), new THREE.Color('#d8ecff'), 0.7); sfx.miss(); } // 허공을 한 번 더 딛는다
      }
      if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
        const j = justFrom();
        const r = stepPress(0);
        if (j && (r === 'dash' || r === 'blink')) startJust(j);
      }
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
    const speak = (side: 0 | 1, text: string, delay = 0, who = names[side === 0 ? 0 : 1]) => {
      const id = ++popId;
      const set = (v: { id: number; text: string; who: string } | null) => setSays((x) => { if (!v && x[side]?.id !== id) return x; const n: typeof x = [x[0], x[1]]; n[side] = v; return n; });
      setTimeout(() => set({ id, text, who }), delay);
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
    const facing = (i: number) => new THREE.Vector3(Math.sin(A[i].yaw), 0, Math.cos(A[i].yaw));
    /** 상대: 나에게는 노리는 적, 적에게는 나 */
    const foeOf = (i: number) => (i === 0 ? A[tgt] : A[0]);
    const toFoe = (i: number) => foeOf(i).pos.clone().sub(A[i].pos).setY(0);
    const toA = (i: number, j: number) => A[j].pos.clone().sub(A[i].pos).setY(0);

    /** Shift: 장착한 경공대로 대시·배후 이동·군림보. 적은 AI가 dir(대시 방향)을 정해 부른다 */
    const stepPress = (i: number, dir?: THREE.Vector3, want?: 'dash' | 'blink' | 'march') => {
      const me = A[i], foe = foeOf(i), c = qgs[i];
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
        setHud((h) => ({ ...h, banner: `${names[i] ?? ''} · ${c.q.name}` })); setTimeout(() => setHud((h) => ({ ...h, banner: '' })), 1100);
      }
      return r;
    };

    /** 이 인물의 전투(내 쪽은 공유하므로 아무 Battle이나): 나는 노리는 적의 Battle, 적 k는 자기 Battle */
    const fbOf = (i: number) => F[(i === 0 ? tgt : i) - 1];
    const sideIdx = (i: number): 0 | 1 => (i === 0 ? 0 : 1);
    const avatarT = A.map(() => 0); // 천마강림 남은 초
    const showBanner = (text: string, ms = 1300) => { setHud((h) => ({ ...h, banner: text })); setTimeout(() => setHud((h) => ({ ...h, banner: '' })), ms); };
    /** 전설 병기 전용기 (Q): 치는 수는 비기처럼 큰 동작으로, 회복·진갑은 그 자리에서 */
    const castSignature = (i: number) => {
      const fb = fbOf(i), si = sideIdx(i), me = A[i];
      const sig = fb.signatureOf(si), l = sideOf(i).d.legend;
      if (!sig || !l) { if (i === 0) pop(me.pos, mySig ? '이미 썼다' : '전설 병기가 없다', 'info'); return; }
      if (me.act?.big || me.down > 0) return;
      if (!sig.power) {
        const n0 = fb.events.length;
        fb.act(si, { type: 'signature' });
        const e = fb.events[n0];
        playSignature(kit, l.id, me.pos.clone().setY(1.4), foeOf(i).pos.clone().setY(1.4), 0, { self: true, close: i === 0 });
        sfx.gong(); sfx.heal(); kit.stop = 0.12;
        if (e && e.dmg < 0) pop(me.pos, `+${-e.dmg}`, 'heal');
        showBanner(`${names[i] ?? ''} · ${sig.name}`);
        if (barks && talks(i)) voice(barks.shout(si, 'ultimate', sig.name));
        syncHud();
        return;
      }
      const o = fb.options(si)[0];
      const skill: Skill = { slot: 0, move: { name: sig.name, tier: 'ultimate', power: sig.power, acc: sig.acc }, family: (o?.art.family ?? 'fist') as FxReq['family'], natures: o?.art.natures ?? [], art: l.name, sig: l.id };
      me.act = null; me.hurt = 0;
      const d = toFoe(i); if (d.length() < 9) me.yaw = Math.atan2(d.x, d.z);
      startAttack(i, skill);
    };
    /** 천마강림 (R): 마기가 내려와 몸이 커지고, AVATAR.secs초 동안 공격·속도·호신이 오른다 */
    const castAvatar = (i: number) => {
      const fb = fbOf(i), si = sideIdx(i);
      if (!fb.canAvatar(si)) { if (i === 0) pop(A[i].pos, myAvatar ? (avatarT[0] > 0 ? '강림 중' : '이미 썼다') : '천마강림을 모른다', 'info'); return; }
      fb.act(si, { type: 'avatar' });
      avatarT[i] = AVATAR.secs;
      playAvatar(kit, A[i].pos.clone(), i === 0);
      sfx.gong(); kit.stop = 0.25; kit.shake = Math.max(kit.shake, 1.2);
      showBanner(`${names[i] ?? ''} · 천마강림`, 1600);
      if (talks(i)) speak(si, i === 0 ? '하늘의 마(魔)가 이 몸에 강림한다!' : '천마께서 내려오신다. 엎드려라!');
      syncHud();
    };

    /** 천마군림보 발걸음: 주변을 짓눌러 경공의 힘으로 피해를 준다 */
    const stomp = (i: number) => {
      const me = A[i];
      const c = new THREE.Color('#b0201c');
      kit.ring(me.pos.clone().setY(0.05), c, MARCH.radius / 2.2, 0, 0.45); kit.dust(me.pos.clone(), 1.1); kit.shake = Math.max(kit.shake, 0.35);
      // 나는 둘레의 적 모두를, 적은 나를 짓누른다
      const victims = i === 0 ? A.filter((a) => a.k > 0 && alive(a.k)) : [A[0]];
      for (const foe of victims) {
        if (toA(i, foe.k).length() > MARCH.radius || Math.abs(foe.pos.y - me.pos.y) > 1.2) continue;
        const fb = F[(i === 0 ? foe.k : i) - 1];
        const n0 = fb.events.length;
        fb.stepHit(i === 0 ? 0 : 1, MARCH.power);
        for (const e of fb.events.slice(n0) as BattleEvent[]) {
          if (e.miss) { pop(foe.pos, '회피', 'miss'); continue; }
          if (e.dmg <= 0) continue;
          pop(foe.pos, `${e.crit ? '치명 ' : ''}${e.dmg}`, e.crit ? 'crit' : 'dmg'); sfx.hit(true);
          foe.hurt = Math.max(foe.hurt, 0.3);
          if (foe.act && !foe.act.big) foe.act = null;
          foe.pos.addScaledVector(toA(i, foe.k).normalize(), 0.7);
        }
      }
      syncHud();
    };
    const syncHud = () => setHud((h) => ({ ...h, hp: hps(), me: sideOf(0).hp, tgt }));

    /** 연속기 한 타: 무공 계열·병기마다 다른 1·2·3타 */
    const foeOpts = A.map((_, i) => (i === 0 ? null : F[i - 1].options(1)[0] ?? null)); // 적 주 무공 (초식 목록은 바뀌지 않는다)
    const kinds: Kind[] = A.map((_, i) => kindOf((i === 0 ? basics[0]?.family : (foeOpts[i]?.art.family as FxReq['family'])) ?? 'fist', looks[i].weapon));
    const foeBasics = (i: number) => { const o = foeOpts[i]; return o ? o.moves.filter((m) => m.tier === 'move').map((m) => ({ slot: o.slot, move: m as MoveInfo, family: o.art.family as FxReq['family'], natures: o.art.natures, art: o.art.name })) : []; };
    /** 이 인물의 외침을 낼까: 나와 우두머리(1번)만 말한다 */
    const talks = (i: number) => i <= 1;
    /** 적이 기를 모은다: 발밑에 붉은 고리 (몸은 drawActor에서 붉게 번쩍인다) */
    const tell = (i: number) => kit.ring(A[i].pos.clone().setY(0.05), new THREE.Color('#e0502a'), 0.55, 0, 0.3);

    // ── 저스트 회피
    let just = 0, justCd = 0, justFoe = 0, counterFoe = 0, counterHold = false, cine = 0, counterQ = -1;
    /** 지금 피하면 저스트인 적: 타격이 JUST.window초 안에 닿고, 그 공격 사거리 안에 있다 */
    const justFrom = () => {
      if (just > 0 || justCd > 0 || counterHold) return 0;
      for (let j = 1; j <= N; j++) {
        const a = A[j].act;
        if (!alive(j) || !a || a.hitIdx >= a.motion.hits.length) continue;
        const u = a.motion.hits[a.hitIdx] * a.dur - a.t;
        const reach = reachOf(effFamily(a.skill.family, looks[j].weapon), a.big) + JUST.reachPad;
        if (u > 0 && u <= JUST.window && toA(j, 0).length() <= reach) return j;
      }
      return 0;
    };
    const startJust = (j: number) => {
      just = JUST.time; justCd = JUST.cooldown; justFoe = j;
      kit.stop = Math.max(kit.stop, 0.07);
      const c = new THREE.Color('#8fc8ff');
      kit.ghost(rigs[0].root, c, 0.7);
      kit.ring(A[0].pos.clone().setY(0.05), c, 1.6, 0, 0.7);
      pop(A[0].pos, '간발', 'just');
      sfx.miss(); sfx.focus(2);
      setHud((h) => ({ ...h, just: true }));
    };
    /** 반격: 느려진 적 앞으로 파고들어 장전한 기술을 반드시 맞힌다 */
    const counter = (n: number) => {
      const s = skills[n], me = A[0];
      const j = alive(justFoe) ? justFoe : tgt, foe = A[j];
      const back = toA(j, 0).setY(0); if (back.lengthSq() < 1e-6) back.set(0, 0, 1); back.normalize();
      kit.ghost(rigs[0].root, new THREE.Color('#8fc8ff'), 0.5); kit.dust(me.pos.clone(), 0.8);
      me.pos.set(foe.pos.x + back.x * 1.3, 0, foe.pos.z + back.z * 1.3); me.vy = 0;
      me.yaw = Math.atan2(-back.x, -back.z);
      yaw = Math.atan2(back.x, back.z) + 1.15; // 카메라는 옆으로 크게 비껴 둘을 함께 담는다
      me.act = null; me.hurt = 0; me.down = 0; me.dash = 0;
      startAttack(0, s);
      const act = A[0].act as Act | null;
      if (act) act.sure = true;
      counterFoe = j; counterHold = true; just = 0; cine = 1.1;
      kit.stop = 0.28; kit.shake = Math.max(kit.shake, 0.5);
      kit.ring(foe.pos.clone().setY(0.05), new THREE.Color('#ffffff'), 2.2, 0, 0.6); kit.sparks(foe.pos.clone().setY(1.2), new THREE.Color('#bfe0ff'), 30, 1.2);
      sfx.gong();
      setHud((h) => ({ ...h, just: false, flash: h.flash + 1, banner: `반격 · ${s.move.name}` })); setTimeout(() => setHud((h) => ({ ...h, banner: '' })), 1100);
    };

    const startCombo = (i: number) => {
      const a = A[i];
      const list = i === 0 ? basics : foeBasics(i);
      if (!list.length) return;
      const step = a.comboWin > 0 ? a.next : 0;
      const skill = list[step % list.length];
      const motion = looks[i].beast ? MOTIONS.punch[0] : COMBOS[kinds[i]][step];
      const dur = [0.36, 0.4, 0.58][step] / spd(i) * (kinds[i] === 'blade' || kinds[i] === 'staff' ? 1.15 : 1);
      const windup = i === 0 ? 0 : step === 0 ? TUNING.foeWindup[0] : TUNING.foeChainWindup;
      a.act = { id: ++actSeq, kind: 'attack', motion, dur, t: -windup, hitIdx: 0, skill, big: false, step };
      if (windup >= 0.1) tell(i);
      a.next = (step + 1) % 3;
      a.queued = false;
      trails[i].color.copy(fxColor(skill.natures));
      if (step === 2) kit.dust(a.pos.clone(), 0.9);
    };

    /** 공격 시작 */
    const startAttack = (i: number, skill: Skill) => {
      const big = skill.move.tier === 'ultimate';
      const q: FxReq = { side: i === 0 ? 0 : 1, family: skill.family, natures: skill.natures, tier: skill.move.tier, move: skill.move.name };
      const motion = looks[i].beast ? MOTIONS.punch[0] : motionOf(q, looks[i].weapon);
      const base = big ? 0.8 : 0.42;
      const dur = base / (big ? 1 : spd(i) * (i === 0 ? 1.05 : 1));
      const windup = i === 0 ? 0 : TUNING.foeWindup[big ? 2 : 1];
      A[i].act = { id: ++actSeq, kind: 'attack', motion, dur, t: -windup, hitIdx: 0, skill, big, step: -1 };
      if (windup > 0) tell(i);
      A[i].comboWin = 0;
      trails[i].color.copy(fxColor(skill.natures));
      if (skill.sig) { kit.ring(A[i].pos.clone().setY(0.05), new THREE.Color('#ffd870'), 1.2, 0, 0.7); kit.qi(A[i].pos.clone().setY(1.2), new THREE.Color('#ffd870'), 30, 1.2); }
      if (big) { sfx.gong(); setHud((h) => ({ ...h, banner: `${names[i] ?? ''} · ${skill.move.name}${skill.sig ? ' (전용기)' : ''}` })); setTimeout(() => setHud((h) => ({ ...h, banner: '' })), 1100); kit.pillar(A[i].pos.clone(), fxColor(skill.natures), 1); kit.stop = 0.12; }
      if (skill.move.tier === 'finisher') A[i].cd[skill.move.name] = 4.5;
      if (barks && talks(i) && skill.move.tier !== 'move') voice(barks.shout(i === 0 ? 0 : 1, skill.move.tier, skill.move.name, skill.art));
    };

    /** 타격 판정: 사거리·방향이 맞으면 Battle.act로 실제 피해를 계산한다. 나는 노리는 적(없으면 가장 가까운 적)을 치고, 큰 동작은 곁의 적도 휩쓴다 */
    const resolve = (i: number, act: Act, main: boolean) => {
      const reach = reachOf(effFamily(act.skill.family, looks[i].weapon), act.big);
      const inRange = (j: number) => {
        const d = toA(i, j);
        return alive(j) && d.length() <= reach && facing(i).angleTo(d.clone().normalize()) < (act.big ? 1.2 : 0.9) && Math.abs(A[i].pos.y - A[j].pos.y) < 1.6;
      };
      const from = A[i].pos.clone().setY(1.4);
      if (main && act.skill.sig) { // 전용기는 헛쳐도 쓴 것으로 친다
        const hitAny = i > 0 ? inRange(0) : A.some((a) => a.k > 0 && inRange(a.k));
        if (!hitAny) { sideOf(i).sigUsed = true; pop(A[i].pos, '전용기가 빗나갔다', 'miss'); }
      }
      if (i > 0) {
        if (!inRange(0)) { if (main) kit.slash(from.clone().addScaledVector(facing(i), 1.4), fxColor(act.skill.natures), 0.7); return; }
        strikeOn(i, 0, act, main, false);
        return;
      }
      if (act.sure && alive(counterFoe)) { strikeOn(0, counterFoe, act, main, false); if (main) counterHold = false; return; } // 반격은 거리·방향과 상관없이 노린 적에게 닿는다
      if (act.sure) counterHold = false;
      const hit = A.filter((a) => a.k > 0 && inRange(a.k)).sort((x, y) => (x.k === tgt ? -1 : y.k === tgt ? 1 : toA(0, x.k).length() - toA(0, y.k).length()));
      if (!hit.length) { if (main) kit.slash(from.clone().addScaledVector(facing(0), 1.4), fxColor(act.skill.natures), 0.7); return; }
      strikeOn(0, hit[0].k, act, main, false);
      const heavy = act.big || act.step === 2 || act.skill.move.tier === 'finisher';
      if (main && heavy) for (const o of hit.slice(1, 1 + SWEEP.max)) strikeOn(0, o.k, act, true, true);
    };

    /** att가 vic을 친다. sweep: 휩쓸기 (초식 순서·쿨다운은 건드리지 않고 위력만 깎아서) */
    const strikeOn = (att: number, vic: number, act: Act, main: boolean, sweep: boolean) => {
      const fb = F[(att === 0 ? vic : att) - 1];
      const aSide: 0 | 1 = att === 0 ? 0 : 1, vSide: 0 | 1 = att === 0 ? 1 : 0;
      const d = toA(att, vic);
      const from = A[att].pos.clone().setY(1.4), to = A[vic].pos.clone().setY(1.4);
      if (A[vic].dodge > 0 && !act.sure) { if (main) { pop(A[vic].pos, '회피', 'miss'); sfx.miss(); const x = talks(vic) ? barks?.cue(vSide, 'evade') : null; if (x) speak(x.side, x.text); } return; }
      const q: FxReq = { side: aSide, family: effFamily(act.skill.family, looks[att].weapon), natures: act.skill.natures, tier: act.skill.move.tier, move: act.skill.move.name, art: act.skill.art };
      const heavy = act.big || act.step === 2;
      if (heavy) q.tier = act.big ? 'ultimate' : 'finisher';
      if (!main) { kit.play({ ...q, tier: 'move' }, from, to, 0); A[vic].hurt = Math.max(A[vic].hurt, 0.12); sfx.hit(false); return; }
      if (A[vic].block && !act.sure) fb.S[vSide].stance = 'defend';
      if (act.sure) { fb.S[vSide].stance = null; fb.S[aSide].sureHit = true; }
      const n0 = fb.events.length;
      if (sweep) fb.strike(aSide, act.skill.slot, act.skill.move, SWEEP.mult);
      else if (act.skill.sig) fb.act(aSide, { type: 'signature' });
      else {
        fb.act(aSide, { type: 'attack', slot: act.skill.slot, move: act.skill.move, focus: act.step === 2 ? 2 : att === 0 ? 1 : 0 }, false, act.sure ? JUST.power : 1);
        fb.S[aSide].cooldown = {}; // 쿨타임은 액션 쪽에서 시간으로 잰다
      }
      const evs = fb.events.slice(n0) as BattleEvent[];
      if (barks && talks(att === 0 ? vic : att)) for (const e of evs) voice(barks.react(e, true));
      for (const e of evs) {
        const tIdx = e.side === aSide ? vic : att; // 맞은 인물 (반격이면 거꾸로)
        const tgtA = A[tIdx];
        if (e.miss) { pop(tgtA.pos, '빗나감', 'miss'); sfx.miss(); kit.play({ ...q, miss: true }, from, to, 0); if (act.skill.sig && e.tier === 'signature') playSignature(kit, act.skill.sig, from, to, 0, { miss: true, close: true }); continue; }
        if (e.dmg <= 0) continue;
        kit.play({ ...q, crit: e.crit }, from, to, 0);
        if (act.skill.sig && e.tier === 'signature') playSignature(kit, act.skill.sig, from, to, 0, { close: true });
        pop(tgtA.pos, `${act.sure ? '반격 ' : e.crit ? '치명 ' : ''}${e.dmg}`, act.big || act.sure ? 'ult' : e.crit ? 'crit' : act.skill.move.tier === 'finisher' ? 'fin' : 'dmg');
        const away = d.clone().normalize().multiplyScalar(e.side === aSide ? 1 : -1);
        if (e.note === '막아냄') {
          // 막았다: 병기 끝에서 불꽃이 튀고 몸이 밀린다
          sfx.block(); pop(tgtA.pos, '막아냄', 'info');
          rigs[tIdx].tip.getWorldPosition(v);
          kit.sparks(v.clone(), new THREE.Color('#ffd27a'), 26, 1.1);
          tgtA.blockHit = 0.25;
          tgtA.pos.addScaledVector(away, heavy ? 0.8 : 0.35);
          continue;
        }
        if (e.crit) sfx.crit(); else sfx.hit(heavy);
        if (qgs[tIdx].march > 0) { tgtA.pos.addScaledVector(away, 0.15); continue; } // 군림보 중에는 흔들리지 않는다
        tgtA.hurt = Math.max(tgtA.hurt, heavy || e.crit ? 0.45 : 0.28);
        if (tgtA.act && (!tgtA.act.big || act.sure)) tgtA.act = null; // 비기 중에는 끊기지 않는다 (반격은 끊는다)
        tgtA.pos.addScaledVector(away, act.big || act.sure ? 1.6 : act.step === 2 ? 1.1 : 0.4);
        if (act.big || act.sure || (act.step === 2 && e.crit)) { tgtA.down = 1.1; tgtA.hurt = 1.1; kit.dust(tgtA.pos.clone(), 1.2); } // 넘어뜨린다
      }
      fb.S[vSide].stance = null;
      if (vic > 0 && !alive(vic)) { pop(A[vic].pos, '쓰러짐', 'info'); A[vic].down = 99; A[vic].act = null; }
      syncHud();
    };

    /** 적의 대시: FoeMind가 고른 종류를 그 적의 경공 동작(대시·배후 이동·군림보)으로 실행한다 (qinggong.ts foeStepFor) */
    const foeDash = (i: number, dir: { x: number; z: number }, kind: DashKind) => {
      const want = foeStepFor(qgs[i], kind, toFoe(i).length());
      return want ? stepPress(i, want === 'dash' ? new THREE.Vector3(dir.x, 0, dir.z).normalize() : undefined, want) : null;
    };

    /** 적의 생각: 상황을 FoeMind에 넘기고, 돌려받은 명령(이동·막기·대시·공격)을 실행한다.
     *  다대일이면 공격 순번(TOKENS)이 없을 때는 덤비지 않고 둘레를 돌며 기다린다 */
    const think = (i: number, dt: number) => {
      const me = A[i], you = A[0], fb = F[i - 1], mind = minds[i]!;
      const ya = you.act;
      const dist = toFoe(i).length();
      const watched = N === 1 || tgt === i || dist < 3; // 내 공격이 자기를 향할 때만 피하고 막는다
      const view: FoeView = {
        self: me.pos, foe: you.pos, arena: ARENA - 0.5,
        myReach: reachOf(effFamily((foeOpts[i]?.art.family ?? 'fist') as FxReq['family'], looks[i].weapon), false),
        foeReach: reachOf(effFamily(basics[0]?.family ?? 'fist', looks[0].weapon), false),
        hp: sideOf(i).hp / maxOf(i), foeHp: sideOf(0).hp / maxOf(0),
        busy: !!me.act || me.hurt > 0 || me.down > 0, hurt: me.hurt > 0,
        comboStep: me.act ? me.act.step : -1, actProg: me.act ? Math.max(0, me.act.t) / me.act.dur : 0,
        foeAct: ya && watched ? { id: ya.id, untilHit: (ya.motion.hits[0] ?? 0.5) * ya.dur - ya.t, spent: ya.hitIdx >= ya.motion.hits.length, big: ya.big } : null,
        foeDown: you.down > 0, foeBlocking: you.block, foeDodging: you.dodge > 0,
        blocked: me.blockHit > 0, dashReady: qgs[i].ready && me.dash <= 0,
      };
      const c = mind.update(view, dt);
      // 공격 순번: 이미 덤비는 적이 TOKENS명이면 기다린다
      const busyOthers = A.filter((a) => a.k > 0 && a.k !== i && alive(a.k) && a.act).length;
      const waiting = N > 1 && !me.act && busyOthers >= TOKENS;
      autoBlock[i] -= dt;
      me.block = (c.block || autoBlock[i] > 0) && !me.act;
      if (c.queue && me.act) me.queued = true;
      if (c.breakout && view.dashReady && !me.act?.big) { me.hurt = 0; me.down = 0; me.act = null; pop(me.pos, '몸을 빼냄', 'info'); }
      if (c.dash && c.dashKind && view.dashReady && !me.act && me.hurt <= 0 && !(waiting && c.dashKind === 'close')) foeDash(i, c.dash, c.dashKind);
      if (c.attack && !view.busy && !waiting) {
        if (c.attack === 'combo') { if (foeBasics(i).length) startCombo(i); }
        else {
          const { action } = fb.auto(1);
          if (action.type === 'avatar') castAvatar(i);
          else if (action.type === 'signature') castSignature(i);
          else if (action.type === 'attack') {
            const o = fb.options(1).find((x) => x.slot === action.slot) ?? fb.options(1)[0];
            if (action.move.tier === 'move') startCombo(i);
            else startAttack(i, { slot: action.slot, move: action.move, family: (o?.art.family ?? 'fist') as FxReq['family'], natures: o?.art.natures ?? [], art: o?.art.name ?? '' });
          } else if (action.type === 'defend') autoBlock[i] = 0.8;
          else { const n0 = fb.events.length; fb.act(1, action); const e = fb.events[n0]; if (e && e.dmg < 0) { pop(me.pos, `+${-e.dmg}`, 'heal'); sfx.heal(); } if (barks && talks(i)) for (const x of fb.events.slice(n0)) voice(barks.react(x)); syncHud(); }
        }
        if (me.act) { const d = toFoe(i); me.yaw = Math.atan2(d.x, d.z); }
      }
      let move = new THREE.Vector3(c.move.x, 0, c.move.z);
      if (waiting) {
        // 둘레를 돈다: 너무 가까우면 물러서고, 멀면 다가선다 (4~6m)
        const d = toFoe(i).normalize();
        const side = new THREE.Vector3(-d.z, 0, d.x).multiplyScalar(i % 2 ? 0.55 : -0.55);
        const radial = dist < 4 ? -0.8 : dist > 6 ? 0.6 : 0;
        move = d.multiplyScalar(radial).add(side);
      }
      return { move };
    };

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
      // 저스트 회피·반격 중에는 적의 시간만 느리게 흐른다
      if (counterHold && !A[0].act?.sure) counterHold = false; // 반격이 끊겼으면 느려진 시간도 끝난다
      const slowFoes = (just > 0 || counterHold) && !b.done;
      const fdt = slowFoes ? dt * JUST.foeSlow : dt;
      if (!paused) { justCd = Math.max(0, justCd - dt); cine = Math.max(0, cine - raw); if (just > 0) { just -= dt; if (just <= 0) setHud((h) => ({ ...h, just: false })); } }
      if (!b.done && !paused) {
        if (!opened && lines) { opened = true; speak(1, lines.open); if (lines.speaker !== 'beast') speak(0, lines.reply, 1400); }
        // ── 내 인물
        const me = A[0];
        const camF = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        const camR = new THREE.Vector3(-camF.z, 0, camF.x);
        pickTarget(camF);
        const wish = new THREE.Vector3();
        if (keys.has('KeyW')) wish.add(camF); if (keys.has('KeyS')) wish.sub(camF);
        if (keys.has('KeyD')) wish.add(camR); if (keys.has('KeyA')) wish.sub(camR);
        me.block = blocking && !me.act;
        if (clickQ && just > 0 && loaded >= 0 && usable(loaded, true)) { counterQ = loaded; loaded = -1; clickQ = false; } // 장전해 둔 기술 + 클릭도 반격
        if (counterQ >= 0) { const n = counterQ; counterQ = -1; if (just > 0 && usable(n, true)) counter(n); }
        if (clickQ && !me.act && me.hurt <= 0) {
          clickQ = false;
          let sk: Skill | undefined;
          if (loaded >= 0) {
            const s = skills[loaded];
            if (usable(loaded)) { sk = s; loaded = -1; } else { pop(me.pos, '아직 못 쓴다', 'info'); loaded = -1; }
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
        // 천마강림 시간: 다 되면 강림 전 능력으로 돌아간다
        for (let i = 0; i <= N; i++) if (avatarT[i] > 0 && (avatarT[i] -= dt) <= 0) { fbOf(i).endAvatar(sideIdx(i)); pop(A[i].pos, '강림이 걷혔다', 'info'); kit.inkPuff(A[i].pos.clone().setY(1.2), 1.2, 0, '#2a0008'); }
        stepActor(0, wish.lengthSq() ? wish.normalize() : wish, dt, 5.2 * spd(0) * qg.q.runMult * (qg.march > 0 ? MARCH.speed : gliding ? 1.5 : 1));
        // ── 적 (쓰러진 적은 누워 있다)
        for (let i = 1; i <= N && !b.done; i++) {
          if (!alive(i)) { A[i].act = null; A[i].down = 99; A[i].hurt = 0; A[i].block = false; continue; }
          const { move } = think(i, fdt);
          if (qgs[i].tick(fdt, A[i].pos.y <= 0.001).stomp) stomp(i);
          stepActor(i, move, fdt, 4.6 * spd(i) * (0.8 + foeSkill[i] * 0.3) * qgs[i].q.runMult * (qgs[i].march > 0 ? MARCH.speed : 1));
        }
        // 서로 겹치지 않게 (예전 식은 normalize 뒤 길이를 재서 오히려 서로 끌어당겼다). 쓰러진 몸은 밟고 지나간다
        const live = A.filter((a) => a.k === 0 || alive(a.k));
        for (let x = 0; x < live.length; x++) for (let y = x + 1; y < live.length; y++) separate(live[x].pos, live[y].pos, ARENA - 0.5, facing(live[x].k));
        if (b.done) { endT = now; if (lines) speak(1, b.winner === 0 ? lines.foeLose : lines.foeWin, 200); }
      }
      if (endT >= 0 && now - endT > 1.4) { endT = -2; onEnd(); }
      // ── 그리기
      rigs.forEach((r, i) => drawActor(r, i, i > 0 && slowFoes ? JUST.foeSlow : 1));
      if (mark.visible) { mark.position.set(A[tgt].pos.x, 0.04, A[tgt].pos.z); (mark.material as THREE.MeshBasicMaterial).color.set(lock ? '#e0503a' : '#d0a040'); mark.visible = N > 1 && alive(tgt) && !b.done; }
      sun.position.set(A[0].pos.x - 5, 10, A[0].pos.z + 6); sun.target.position.copy(A[0].pos);
      // 카메라: 내 인물 뒤
      const me = A[0];
      // 반격 연출: 둘 사이를 옆에서 낮게 잡는다
      const focus = cine > 0 && alive(counterFoe) ? me.pos.clone().lerp(A[counterFoe].pos, 0.5) : me.pos;
      const dist = cine > 0 ? 4.6 : 5.2;
      const pt = cine > 0 ? 0.12 : pitch;
      const camPos = focus.clone().add(new THREE.Vector3(Math.sin(yaw) * Math.cos(pt) * dist, 1.6 + Math.sin(pt) * dist, Math.cos(yaw) * Math.cos(pt) * dist));
      if (cam.position.lengthSq() === 0) cam.position.copy(camPos);
      cam.position.lerp(camPos, cine > 0 ? 0.25 : 0.35);
      if (kit.shake > 0) { cam.position.x += (Math.random() - 0.5) * 0.15 * kit.shake; cam.position.y += (Math.random() - 0.5) * 0.15 * kit.shake; }
      cam.lookAt(focus.x, me.pos.y + (cine > 0 ? 1.2 : 1.5), focus.z);
      stage.render();
      hudT -= raw;
      if (hudT <= 0) {
        hudT = 0.1;
        setHud((h) => ({ ...h, sigUsed: sideOf(0).sigUsed, avT: avatarT[0], avUsed: sideOf(0).avatarUsed, hp: hps(), me: sideOf(0).hp, tgt, loaded, dashCd: qg.march > 0 ? 0 : qg.cooldown, charges: qg.charges, march: qg.march, cds: skills.map((s) => s.move.tier === 'ultimate' ? (sideOf(0).ultUsed[s.slot] ? -1 : 0) : A[0].cd[s.move.name] ?? 0) }));
      }
    };

    /** 한 인물의 이동·점프·대시·공격 진행 */
    function stepActor(i: number, wish: THREE.Vector3, dt: number, speed: number) {
      const a = A[i];
      a.dashCd = Math.max(0, a.dashCd - dt); a.dodge = Math.max(0, a.dodge - dt); a.hurt = Math.max(0, a.hurt - dt);
      a.comboWin = Math.max(0, a.comboWin - dt); a.down = Math.max(0, a.down - dt); a.blockHit = Math.max(0, a.blockHit - dt);
      for (const k of Object.keys(a.cd)) a.cd[k] = Math.max(0, a.cd[k] - dt);
      // 공격 진행: 키프레임의 앞으로 나감(f)을 실제 이동으로 쓴다
      if (a.act) {
        const act = a.act;
        const k0 = Math.min(1, Math.max(0, act.t) / act.dur);
        act.t += dt;
        const k1 = Math.min(1, Math.max(0, act.t) / act.dur);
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
      } else if (!a.act && i > 0) a.yaw = Math.atan2(toFoe(i).x, toFoe(i).z);
      // 중력·땅
      a.vy -= GRAV * dt;
      if (i === 0) { gliding = qg.q.glide && keys.has('Space') && a.vy < GLIDE_FALL && a.pos.y > 0.4; if (gliding) a.vy = GLIDE_FALL; } // 활강: 천천히 내려앉는다
      a.pos.y = Math.max(0, a.pos.y + a.vy * dt); if (a.pos.y <= 0) a.vy = 0;
      // 경기장 밖으로 못 나간다
      clampArena(a.pos, ARENA - 0.5);
    }

    function drawActor(r: Body, i: number, tscale = 1) {
      const a = A[i];
      let up = 0, spin = 0, swinging = false;
      let st: BodyState = { mode: 'idle' };
      if (a.act) {
        const k = Math.min(1, Math.max(0, a.act.t) / a.act.dur);
        const s = sample(a.act.motion, k);
        up = s.up; spin = s.spin; swinging = k > 0.1 && k < 0.8;
        st = { mode: 'attack', k, motion: a.act.motion, kind: kinds[i], step: Math.max(0, a.act.step), big: a.act.big };
      } else if (a.down > 0) st = { mode: 'ko' }; // 넘어졌다가 일어난다
      else if (a.hurt > 0) st = { mode: 'hurt', k: Math.max(0, 1 - a.hurt / 0.45), big: a.hurt > 0.3 };
      else if (a.dash > 0) st = { mode: 'dash', k: 1 - a.dash / qgs[i].q.dashTime };
      else if (a.block) st = { mode: 'block' };
      else if (a.pos.y > 0.05) st = { mode: 'jump' };
      else if (a.moving > 0.2) st = { mode: 'run', speed: 1 };
      const down = i === 0 ? b.done && b.winner !== 0 : !alive(i) || (b.done && b.winner === 0);
      if (down) st = { mode: 'ko' }; else if (b.done) st = { mode: 'idle' };
      r.root.position.set(a.pos.x, a.pos.y + up, a.pos.z);
      r.root.rotation.y = a.yaw + spin;
      r.set(st, frameDt * tscale, now);
      // 천마강림: 한층 커진 몸 + 흘러넘치는 마기
      const av = sideOf(i).avatar > 0 && !down;
      r.root.scale.setScalar(THREE.MathUtils.lerp(r.root.scale.x, av ? 1.12 : 1, Math.min(1, frameDt * 4)));
      if (av && ghostNow) avatarAura(kit, a.pos);
      if (r.ghostable && (a.dash > 0 || (i === 0 && gliding) || (a.act?.big && a.act.t / a.act.dur < 0.7)) && ghostNow) kit.ghost(r.root, trails[i].color.clone().lerp(new THREE.Color('#ffffff'), 0.3));
      r.root.updateMatrixWorld(true);
      trails[i].update(r.tip.getWorldPosition(v), r.base.getWorldPosition(v2), swinging);
      if (ghostNow) { // 무공의 기운이 흩날린다
        if (swinging && a.act) kit.ambient(flavorOf(a.act.skill.art, a.act.skill.natures), v.clone(), 2);
        else if (mindFlavor[i] && !r.beast && !down) kit.ambient(mindFlavor[i]!, a.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.4 + Math.random() * 1.2, (Math.random() - 0.5) * 0.7)), 1);
      }
      const red = a.hurt > 0.15;
      const winding = i > 0 && !!a.act && a.act.t < 0; // 적의 예비 동작: 붉게 번쩍인다
      const glow = a.act?.big ? 0.5 : a.dodge > 0 ? 0.3 : 0;
      const av2 = sideOf(i).avatar > 0 && !down;
      if (winding) r.tint('#ff4a1c', 0.45 + 0.3 * Math.sin(now * 40));
      else if (i === 0 && (just > 0 || counterHold)) r.tint('#8fc8ff', 0.4);
      else r.tint(red ? '#c0281c' : glow ? '#e0b040' : av2 ? '#5a0010' : null, red ? 0.6 : glow || (av2 ? 0.35 : 0));
      (r.aura.material as THREE.MeshBasicMaterial).opacity = a.act?.big ? 0.85 : av2 ? 0.45 : 0;
      r.aura.scale.setScalar(1 + ((now * 1.5) % 1) * 0.6);
    }

    // 개발 서버에서만: 브라우저 자동 확인용으로 저스트 회피 상태를 들여다본다
    if (import.meta.env.DEV) (window as unknown as { __action?: unknown }).__action = { A, justFrom, state: () => ({ just, counterHold, cine, justCd }) };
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

  const pct = (hp: number, max: number) => `${Math.max(0, hp / max) * 100}%`;
  const meMax = F[0].maxHp[0];
  return (
    <div className={`action ${hud.avT > 0 ? 'demon-on' : ''}`}>
      <div ref={host} className="action-canvas" />
      <div className="ahud top">
        <div className="ahp me">
          <b>{names[0]}</b>{N > 1 && <span className="small ahp-tag">다대일 보정</span>}
          <div className="ahp-bar"><i style={{ width: pct(hud.me, meMax) }} /></div>
          <span className="small">{Math.max(0, Math.round(hud.me))} / {Math.round(meMax)}</span>
        </div>
        <div className="ahp-foes">
          {F.map((fb, k) => (
            <div key={k} className={`ahp foe ${k > 0 ? 'mini' : ''} ${N > 1 && hud.tgt === k + 1 ? 'tgt' : ''} ${hud.hp[k] <= 0 ? 'out' : ''}`}>
              <b>{names[k + 1]}</b>
              <div className="ahp-bar"><i style={{ width: pct(hud.hp[k], fb.maxHp[1]) }} /></div>
              {k === 0 && <span className="small">{Math.max(0, Math.round(hud.hp[k]))} / {Math.round(fb.maxHp[1])}</span>}
            </div>
          ))}
        </div>
      </div>
      {hud.just && <div className="ajust"><span>간발의 차 · <kbd>1</kbd>~<kbd>4</kbd> 기술로 반격</span></div>}
      {hud.flash > 0 && <div key={hud.flash} className="aflash" />}
      {hud.banner && <div className={`abanner ${hud.banner.startsWith('반격') ? 'counter' : ''}`}>{hud.banner}</div>}
      {([0, 1] as const).map((i) => says[i] && <div key={says[i]!.id} className={`asay ${i ? 'foe' : 'me'} ${i && N > 1 ? 'low' : ''}`}><b>{says[i]!.who}</b> “{says[i]!.text}”</div>)}
      <div className="crosshair" />
      {pops.map((p) => <span key={p.id} className={`apop pop ${p.kind}`} style={{ left: p.x, top: p.y }}>{p.text}</span>)}
      <div className="ahud bottom">
        {skills.map((s, n) => {
          const cd = hud.cds[n] ?? 0;
          return (
            <div key={n} className={`askill ${s.move.tier} ${hud.loaded === n ? 'loaded' : ''} ${hud.just && cd >= 0 ? 'ready-counter' : cd !== 0 ? 'cool' : ''}`}>
              <kbd>{n + 1}</kbd>
              <span className="move-name">{s.move.name}</span>
              <span className="small">{cd < 0 ? '사용함' : cd > 0 ? `${cd.toFixed(1)}초` : s.move.tier === 'ultimate' ? '비기' : s.move.tier === 'finisher' ? '절초' : sideOf(0).d.arts[s.slot]?.art.name ?? ''}</span>
            </div>
          );
        })}
        {mySig && (
          <div className={`askill sig ${hud.sigUsed ? 'cool' : ''}`} title={`${mySig.legend} 전용기 · 한 전투에 한 번. ${mySig.s.desc}`}>
            <kbd>Q</kbd>
            <span className="move-name">{mySig.s.name}</span>
            <span className="small">{hud.sigUsed ? '사용함' : '전용기'}</span>
          </div>
        )}
        {myAvatar && (
          <div className={`askill demon ${hud.avT > 0 ? 'on' : hud.avUsed ? 'cool' : ''}`} title={`천마강림 · 한 전투에 한 번. ${avatarText(myAvatar.mastery)}`}>
            <kbd>R</kbd>
            <span className="move-name">천마강림</span>
            <span className="small">{hud.avT > 0 ? `${hud.avT.toFixed(1)}초` : hud.avUsed ? '사용함' : '변신'}</span>
          </div>
        )}
        <div className={`askill dash ${hud.dashCd > 0 ? 'cool' : ''}`} title={qgInfo.label}>
          <kbd>Shift</kbd>
          <span className="move-name">{qgInfo.march ? (hud.march > 0 ? '군림 중' : '군림보') : qgInfo.blink ? '배후 이동' : '대시'}</span>
          <span className="small">{hud.march > 0 ? `${hud.march.toFixed(1)}초 남음` : hud.dashCd > 0 ? `${hud.dashCd.toFixed(1)}초` : qgInfo.charges > 1 ? `${hud.charges}/${qgInfo.charges}` : '준비'}</span>
        </div>
      </div>
      {!locked && (
        <div className="apause">
          <div className="apause-card">
            <h2>{N > 1 ? `다대일 액션 전투 · 1 대 ${N}` : '액션 전투'}</h2>
            {N > 1 && <p className="small">적은 한꺼번에 둘까지 덤비고 나머지는 둘레를 돈다. 3타·절초·비기는 곁의 적까지 휩쓴다. 혼자서 여럿을 상대하는 만큼 생명력·공격력·속도를 보정받는다.</p>}
            <p className="small">화면을 클릭하면 시작 · Esc로 멈춤</p>
            <table className="keys small"><tbody>
              <tr><td>마우스</td><td>시점</td><td>WASD</td><td>이동</td></tr>
              <tr><td>왼클릭</td><td>공격</td><td>오른클릭</td><td>방어 (누르는 동안)</td></tr>
              <tr><td>Shift</td><td>대시 (무적)</td><td>Space</td><td>점프</td></tr>
              <tr><td>1~4</td><td colSpan={3}>절초·비기 장전 → 왼클릭으로 발동</td></tr>
              <tr><td>간발</td><td colSpan={3}>적이 붉게 번쩍이면 공격이 온다. 닿기 직전에 Shift로 피하면 적이 느려지고, 그사이 1~4를 누르면 파고들어 반드시 맞힌다</td></tr>
              {mySig && <tr><td>Q</td><td colSpan={3}>전용기 「{mySig.s.name}」 (한 전투에 한 번)</td></tr>}
              {myAvatar && <tr><td>R</td><td colSpan={3}>천마강림: {AVATAR.secs}초 동안 변신 (한 전투에 한 번)</td></tr>}
              {N > 1 && <tr><td>Tab</td><td colSpan={3}>노릴 적 고정·바꾸기 (안 누르면 보는 쪽의 가까운 적)</td></tr>}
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

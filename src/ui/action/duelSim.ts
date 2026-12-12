// 화면 없는 액션 1:1 측정기: 실제 적 AI(FoeMind)와 실제 피해 계산(Battle)을 쓰고, 플레이어는 사람을 흉내 낸 봇이 조종한다.
// ActionBattle.tsx의 움직임·타격 판정을 단순하게 옮긴 모형이라 숫자는 "경향"을 보는 데 쓴다 (정확한 승률이 아니다).
// 플레이어 봇: 적 공격을 보고 반응하는 데 reaction초(사람 0.22~0.34초)가 걸리고, 본 뒤에는 skill 확률로 막거나 피한다.
import { Battle, npcItems } from '../../core/combat';
import type { MoveInfo } from '../../core/moves';
import { Rng } from '../../core/rng';
import type { Fighter } from '../../core/types';
import { separate, type P2 } from './bodies';
import { FoeMind, type FoeView } from './mind';
import { JUST, TUNING, type ActionTuning } from './tuning';

export interface Bot {
  /** 반응 시간(초) [최소, 최대] */
  reaction: [number, number];
  /** 적 공격을 본 뒤 제대로 막거나 피할 확률 */
  defend: number;
  /** 막기 대신 대시로 피하는 비율 (대시가 준비됐을 때) */
  dashPref: number;
  /** 저스트 회피 뒤 기술을 제때 쓰는 확률 */
  counter: number;
}

export const HUMAN: Bot = { reaction: [0.22, 0.34], defend: 0.8, dashPref: 0.5, counter: 0.8 };

export interface SimOpts { tuning?: ActionTuning; bot?: Bot; just?: boolean; secs?: number; foeSkill?: number }

export interface SimResult { win: boolean; time: number; hpLeft: number; foeHpLeft: number; hitsDealt: number; hitsTaken: number; foeReacted: number; myAttacks: number; justs: number }

interface Act { id: number; t: number; dur: number; hits: number[]; hitIdx: number; step: number; big: boolean; move: MoveInfo; slot: 0 | 1; sure: boolean }
interface Actor { pos: P2; act: Act | null; dash: number; dodge: number; hurt: number; down: number; block: boolean; blockHit: number; next: number; comboWin: number; queued: boolean; cd: Record<string, number>; charges: number; refill: number }

const REACH = 2.3; // 검 기준 (ActionBattle reachOf)
const COMBO_DUR = [0.36, 0.4, 0.58];
const COMBO_HIT = [0.45, 0.45, 0.5]; // 검 연속기 타격 시점
const DASH = { time: 0.28, speed: 14, dodge: 0.3, cd: 1.1 };

export function simDuel(me: Fighter, foe: Fighter, seed: number, o: SimOpts = {}): SimResult {
  const k = o.tuning ?? TUNING, bot = o.bot ?? HUMAN, secs = o.secs ?? 180;
  const rng = new Rng(seed), r = () => rng.next();
  const b = new Battle(me, foe, rng, { foeItems: npcItems(foe) });
  const spd = Math.min(1.5, Math.max(0.75, b.S[1].d.speed / Math.max(1, b.S[0].d.speed)));
  const skill = o.foeSkill ?? Math.min(1, foe.stage / 18 + spd * 0.15);
  const mind = new FoeMind({ skill, agility: Math.min(1, b.S[1].d.evade / 30), aggression: 0.35 + r() * 0.4 }, r, k);
  const mk = (x: number, z: number): Actor => ({ pos: { x, z }, act: null, dash: 0, dodge: 0, hurt: 0, down: 0, block: false, blockHit: 0, next: 0, comboWin: 0, queued: false, cd: {}, charges: 1, refill: 0 });
  const A = [mk(-3, 3), mk(3, -3)];
  const res: SimResult = { win: false, time: 0, hpLeft: 0, foeHpLeft: 0, hitsDealt: 0, hitsTaken: 0, foeReacted: 0, myAttacks: 0, justs: 0 };
  let seq = 0, autoBlock = 0, foeDashDir: P2 | null = null;
  let perceive: { at: number; id: number; ok: boolean; dash: boolean } | null = null, holdBlock = 0, seenFoe = -1;
  let just = 0, justCd = 0, counterAt = -1;
  const dist = () => Math.hypot(A[0].pos.x - A[1].pos.x, A[0].pos.z - A[1].pos.z);
  const dir = (i: number): P2 => { const j = 1 - i, d = dist() || 1; return { x: (A[j].pos.x - A[i].pos.x) / d, z: (A[j].pos.z - A[i].pos.z) / d }; };
  const moves = (i: 0 | 1) => b.options(i)[0]?.moves ?? [];
  const startCombo = (i: 0 | 1, windup = 0) => {
    const a = A[i], list = moves(i).filter((m) => m.tier === 'move');
    if (!list.length) return;
    const step = a.comboWin > 0 ? a.next : 0;
    const sp = i === 0 ? 1 : spd;
    a.act = { id: ++seq, t: -windup, dur: COMBO_DUR[step] / sp, hits: [COMBO_HIT[step]], hitIdx: 0, step, big: false, move: list[step % list.length] as MoveInfo, slot: 0, sure: false };
    a.next = (step + 1) % 3; a.queued = false;
  };
  const startSkill = (i: 0 | 1, m: MoveInfo, slot: 0 | 1, windup = 0, sure = false) => {
    const big = m.tier === 'ultimate', sp = i === 0 ? 1.05 : spd;
    A[i].act = { id: ++seq, t: -windup, dur: big ? 0.8 : 0.42 / sp, hits: [big ? 0.62 : 0.43], hitIdx: 0, step: -1, big, move: m, slot, sure };
    A[i].comboWin = 0;
    if (m.tier === 'finisher') A[i].cd[m.name] = 4.5;
  };
  const strike = (att: 0 | 1, act: Act) => {
    const vic = (1 - att) as 0 | 1, V = A[vic];
    const reach = REACH + (act.big ? 1.2 : 0);
    if (!act.sure && dist() > reach) return;
    if (!act.sure && V.dodge > 0) return;
    if (V.block && !act.sure) b.S[vic].stance = 'defend';
    if (act.sure) { b.S[vic].stance = null; b.S[att].sureHit = true; }
    const n0 = b.events.length;
    b.act(att, { type: 'attack', slot: act.slot, move: act.move, focus: act.step === 2 ? 2 : att === 0 ? 1 : 0 }, false, act.sure ? JUST.power : 1);
    b.S[att].cooldown = {};
    for (const e of b.events.slice(n0)) {
      const t = e.side === att ? vic : att, T = A[t];
      if (e.miss || e.dmg <= 0) continue;
      if (t === 1) res.hitsDealt++; else res.hitsTaken++;
      if (e.note === '막아냄') { T.blockHit = 0.25; continue; }
      const heavy = act.big || act.step === 2;
      T.hurt = Math.max(T.hurt, heavy || e.crit ? 0.45 : 0.28);
      if (T.act && !T.act.big) T.act = null;
      const d = dir(t);
      const kb = act.big ? 1.6 : act.step === 2 ? 1.1 : 0.4;
      T.pos.x -= d.x * kb; T.pos.z -= d.z * kb;
      if (act.big || (act.step === 2 && e.crit)) { T.down = 1.1; T.hurt = 1.1; }
    }
    b.S[vic].stance = null;
  };
  const tickAct = (i: 0 | 1, dt: number) => {
    const a = A[i];
    if (!a.act) return;
    const act = a.act;
    act.t += dt;
    const kk = act.t / act.dur;
    while (act.hitIdx < act.hits.length && kk >= act.hits[act.hitIdx]) { strike(i, act); act.hitIdx++; if (!a.act) return; }
    if (kk >= 1) {
      const st = act.step; a.act = null;
      if (st >= 0 && st < 2) { a.comboWin = 0.45; if (a.queued) startCombo(i, i === 1 ? k.foeChainWindup : 0); } else a.comboWin = 0;
    }
  };
  const tickBody = (a: Actor, dt: number) => {
    a.dodge = Math.max(0, a.dodge - dt); a.hurt = Math.max(0, a.hurt - dt); a.down = Math.max(0, a.down - dt);
    a.comboWin = Math.max(0, a.comboWin - dt); a.blockHit = Math.max(0, a.blockHit - dt);
    for (const c of Object.keys(a.cd)) a.cd[c] = Math.max(0, a.cd[c] - dt);
    if (a.charges < 1) { a.refill -= dt; if (a.refill <= 0) a.charges = 1; }
  };
  const dash = (i: 0 | 1, d: P2) => { const a = A[i]; if (a.charges < 1) return false; a.charges = 0; a.refill = DASH.cd; a.dash = DASH.time; a.dodge = DASH.dodge; if (i === 1) foeDashDir = d; else myDash = d; return true; };
  let myDash: P2 = { x: 0, z: 0 };
  const untilHit = (a: Actor) => a.act ? a.act.hits[a.act.hitIdx] !== undefined ? a.act.hits[a.act.hitIdx] * a.act.dur - a.act.t : -1 : -1;

  const dt = 1 / 60;
  let t = 0;
  for (; t < secs && !b.done; t += dt) {
    const me0 = A[0], fo = A[1];
    justCd -= dt;
    if (just > 0) just -= dt;
    const fdt = just > 0 ? dt * JUST.foeSlow : dt;
    tickBody(me0, dt); tickBody(fo, fdt);
    // ── 플레이어 봇
    if (fo.act && fo.act.id !== seenFoe) {
      seenFoe = fo.act.id;
      const rt = bot.reaction[0] + r() * (bot.reaction[1] - bot.reaction[0]);
      perceive = { at: t + rt, id: fo.act.id, ok: r() < bot.defend, dash: me0.charges >= 1 && r() < bot.dashPref };
    }
    if (perceive && t >= perceive.at) {
      const p = perceive; perceive = null;
      const u = untilHit(fo);
      if (fo.act && fo.act.id === p.id && u > 0 && p.ok && dist() < REACH + (fo.act.big ? 1.2 : 0) + 0.6 && me0.hurt <= 0) {
        if ((p.dash || me0.act) && me0.charges >= 1) { // 공격 중에는 막을 수 없어 대시로 끊는다 (화면도 같다)
          const d = dir(0); dash(0, { x: -d.z, z: d.x });
          if (o.just && u <= JUST.window && justCd <= 0) { just = JUST.time; justCd = JUST.cooldown; res.justs++; counterAt = r() < bot.counter ? t + 0.25 + r() * 0.3 : -1; }
        } else if (!me0.act) holdBlock = u + 0.15;
      }
    }
    holdBlock -= dt;
    me0.block = holdBlock > 0 && !me0.act;
    if (counterAt > 0 && t >= counterAt && just > 0 && !me0.act && me0.hurt <= 0) {
      counterAt = -1;
      const sk = b.options(0).flatMap((op) => op.moves.map((m) => ({ m: m as MoveInfo, slot: op.slot }))).find((x) => x.m.tier === 'finisher' || (x.m.tier === 'ultimate' && !b.S[0].ultUsed[x.slot]));
      if (sk) { // 반격: 적 앞으로 파고들어 반드시 맞힌다
        const d = dir(1); me0.pos.x = fo.pos.x + d.x * 1.2; me0.pos.z = fo.pos.z + d.z * 1.2;
        startSkill(0, sk.m, sk.slot, 0, true); just = 0; res.myAttacks++;
      }
    }
    const incoming = fo.act && untilHit(fo) > 0 && t >= (perceive?.at ?? 0) && perceive === null;
    if (!me0.act && me0.hurt <= 0 && me0.down <= 0 && !me0.block && me0.dash <= 0) {
      if (dist() <= REACH * 0.95 && !(incoming && holdBlock > 0)) {
        const opts = b.options(0).flatMap((op) => op.moves.map((m) => ({ m: m as MoveInfo, slot: op.slot })));
        const ready = opts.filter((x) => (x.m.tier === 'finisher' && !(me0.cd[x.m.name] > 0)) || (x.m.tier === 'ultimate' && !b.S[0].ultUsed[x.slot] && b.S[1].hp / b.maxHp[1] < 0.6));
        if (ready.length && r() < 0.35) startSkill(0, ready[0].m, ready[0].slot); else startCombo(0);
        res.myAttacks++;
      } else if (dist() > REACH * 0.9) { const d = dir(0); me0.pos.x += d.x * 5.2 * dt; me0.pos.z += d.z * 5.2 * dt; }
    }
    if (me0.act && me0.act.step >= 0 && me0.act.step < 2 && me0.act.t / me0.act.dur > 0.3) me0.queued = true; // 사람은 연타한다
    if (me0.dash > 0) { me0.dash -= dt; me0.pos.x += myDash.x * DASH.speed * dt; me0.pos.z += myDash.z * DASH.speed * dt; }
    tickAct(0, dt);
    // ── 적
    {
      const ya = me0.act;
      const view: FoeView = {
        self: fo.pos, foe: me0.pos, arena: 21.5, myReach: REACH, foeReach: REACH,
        hp: b.S[1].hp / b.maxHp[1], foeHp: b.S[0].hp / b.maxHp[0],
        busy: !!fo.act || fo.hurt > 0 || fo.down > 0, hurt: fo.hurt > 0,
        comboStep: fo.act ? fo.act.step : -1, actProg: fo.act ? Math.max(0, fo.act.t) / fo.act.dur : 0,
        foeAct: ya ? { id: ya.id, untilHit: (ya.hits[0] ?? 0.5) * ya.dur - ya.t, spent: ya.hitIdx >= ya.hits.length, big: ya.big } : null,
        foeDown: me0.down > 0, foeBlocking: me0.block, foeDodging: me0.dodge > 0, blocked: fo.blockHit > 0, dashReady: fo.charges >= 1 && fo.dash <= 0,
      };
      const logN = mind.log.length;
      const c = mind.update(view, fdt);
      if (mind.log.slice(logN).some((l) => l.startsWith('react-'))) res.foeReacted++;
      autoBlock -= fdt;
      fo.block = (c.block || autoBlock > 0) && !fo.act;
      if (c.queue && fo.act) fo.queued = true;
      if (c.breakout && view.dashReady && !fo.act?.big) { fo.hurt = 0; fo.down = 0; fo.act = null; }
      if (c.dash && view.dashReady && !fo.act && fo.hurt <= 0) dash(1, c.dash);
      if (c.attack && !view.busy) {
        if (c.attack === 'combo') startCombo(1, k.foeWindup[0]);
        else {
          const { action } = b.auto(1);
          if (action.type === 'attack') {
            if (action.move.tier === 'move') startCombo(1, k.foeWindup[0]);
            else startSkill(1, action.move, action.slot, k.foeWindup[action.move.tier === 'ultimate' ? 2 : 1]);
          } else if (action.type === 'defend') autoBlock = 0.8;
          else b.act(1, action);
        }
      }
      if (fo.dash > 0) { fo.dash -= fdt; const d = foeDashDir ?? c.move; fo.pos.x += d.x * DASH.speed * fdt; fo.pos.z += d.z * DASH.speed * fdt; }
      else if (!fo.act && fo.hurt <= 0) { const sp = 4.6 * spd * (0.8 + skill * 0.3) * (fo.block ? 0.4 : 1); fo.pos.x += c.move.x * sp * fdt; fo.pos.z += c.move.z * sp * fdt; }
      tickAct(1, fdt);
    }
    separate(A[0].pos, A[1].pos, 21.5);
  }
  res.win = b.winner === 0 || (!b.done && b.S[1].hp / b.maxHp[1] < b.S[0].hp / b.maxHp[0]);
  res.time = t; res.hpLeft = Math.max(0, b.S[0].hp / b.maxHp[0]); res.foeHpLeft = Math.max(0, b.S[1].hp / b.maxHp[1]);
  return res;
}

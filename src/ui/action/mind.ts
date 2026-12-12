// 액션 전투의 적 AI: 간보기(거리 재기)·허초·압박·반격·막기·피하기·물러서기.
// 화면·three.js와 떨어진 순수 로직이다. 매 프레임 상황(FoeView)을 받아 할 일(Command)을 돌려준다.
import type { P2 } from './bodies';
import { TUNING, type ActionTuning } from './tuning';

/** dodge: 옆으로 피함, back: 뒤로 빠짐, close: 거리를 좁힘, side: 간보며 옆걸음, breakout: 맞다가 몸을 빼냄 */
export type DashKind = 'dodge' | 'back' | 'close' | 'side' | 'breakout';

export type Mode = 'approach' | 'circle' | 'feint' | 'press' | 'retreat' | 'guard';

/** 상대(플레이어)의 공격 한 번 */
export interface SeenAct {
  id: number; // 공격마다 바뀌는 번호
  untilHit: number; // 첫 타격까지 남은 초(지났으면 음수)
  spent: boolean; // 타격이 모두 끝나 빈틈만 남았다
  big: boolean; // 비기
}

/** AI가 보는 한 프레임의 상황 */
export interface FoeView {
  self: P2; foe: P2;
  arena: number; // 경기장 반지름
  myReach: number; foeReach: number;
  hp: number; foeHp: number; // 0~1
  busy: boolean; // 공격·경직·넘어짐 중
  hurt: boolean;
  comboStep: number; // 내 연속기 몇 타째(-1: 연속기 아님/쉬는 중)
  actProg: number; // 내 공격 진행 0~1
  foeAct: SeenAct | null;
  foeDown: boolean; foeBlocking: boolean; foeDodging: boolean;
  blocked: boolean; // 방금 내가 막아냈다(밀리는 중)
  dashReady: boolean;
}

export interface Command {
  move: P2; // 크기 0~1
  block: boolean;
  dash: P2 | null; // 이번 프레임에 대시를 시작한다(방향)
  dashKind: DashKind | null; // 대시의 뜻: 경공(이동기)마다 다르게 풀 수 있게
  attack: 'auto' | 'combo' | null; // auto: 절초·비기까지 고른다, combo: 평타 연속기
  chain: number; // 이어 칠 연속기 타수(attack일 때)
  queue: boolean; // 지금 연속기 다음 타를 예약한다
  breakout: boolean; // 맞고 있는 중에 몸을 빼낸다(경직을 끊고 대시)
}

export interface Temper {
  skill: number; // 0~1: 경지. 반응 속도·판단의 질
  agility: number; // 0~1: 회피(신법) 쪽으로 기운다
  aggression: number; // 0~1: 얼마나 몰아붙이나
}

const len = (p: P2) => Math.hypot(p.x, p.z);
const norm = (p: P2): P2 => { const l = len(p) || 1; return { x: p.x / l, z: p.z / l }; };
const add = (a: P2, b: P2, k = 1): P2 => ({ x: a.x + b.x * k, z: a.z + b.z * k });
const scale = (a: P2, k: number): P2 => ({ x: a.x * k, z: a.z * k });
const ZERO: P2 = { x: 0, z: 0 };

type Reaction = 'dodge' | 'back' | 'block' | 'cut';

export class FoeMind {
  mode: Mode = 'approach';
  /** 최근에 한 일(시험·디버그용) */
  log: string[] = [];
  private t = 0;
  private modeT = 0; // 지금 모드 남은 시간
  private strafe: 1 | -1 = 1;
  private strafeT = 0;
  private atkCd = 1;
  private chain = 0;
  private queuedFor = -1; // 이미 예약한 연속기 단계
  private seenId = -1;
  private pending: { at: number; id: number; kind: Reaction } | null = null;
  private blockUntil = 0;
  private dashDir: P2 | null = null;
  private dashT = 0;
  private riposte = 0; // 막아낸 뒤 받아칠 시각
  private wasBlocked = false;
  private feintPhase = 0;
  private pressure = 0; // 상대가 최근에 얼마나 몰아쳤나
  private hitsT: number[] = []; // 최근에 맞은 시각
  private wasHurt = false;
  private breakCd = 0;

  private tm: Temper;
  private rng: () => number;
  private k: ActionTuning;
  constructor(tm: Temper, rng: () => number = Math.random, k: ActionTuning = TUNING) {
    this.tm = tm; this.rng = rng; this.k = k;
    this.strafe = rng() < 0.5 ? 1 : -1;
  }

  private note(s: string) { this.log.push(s); if (this.log.length > 60) this.log.shift(); }
  private set(m: Mode, dur: number) { this.mode = m; this.modeT = dur; this.feintPhase = 0; this.note(m); }
  private chance(p: number) { return this.rng() < p; }
  private range(a: number, b: number) { return a + this.rng() * (b - a); }

  update(v: FoeView, dt: number): Command {
    this.t += dt; this.modeT -= dt; this.atkCd -= dt; this.strafeT -= dt; this.dashT -= dt;
    this.pressure = Math.max(0, this.pressure - dt * 0.35); this.breakCd -= dt;
    const { skill, agility } = this.tm;
    const out: Command = { move: ZERO, block: false, dash: null, dashKind: null, attack: null, chain: 0, queue: false, breakout: false };
    const toFoe = norm({ x: v.foe.x - v.self.x, z: v.foe.z - v.self.z });
    const side: P2 = scale({ x: toFoe.z, z: -toFoe.x }, this.strafe);
    const dist = len({ x: v.foe.x - v.self.x, z: v.foe.z - v.self.z });
    // 체력이 앞서면 더 몰아붙이고, 밀리면 신중해진다
    const aggr = Math.min(1, Math.max(0, this.tm.aggression + (v.hp - v.foeHp) * 0.4));

    // 대시 중에는 정한 방향을 유지한다
    if (this.dashT > 0 && this.dashDir) return { ...out, move: this.dashDir };

    // ── 연달아 맞으면 몸을 빼낸다: 평타만 눌러서는 고수를 계속 묶어 둘 수 없다
    if (v.hurt && !this.wasHurt) this.hitsT.push(this.t);
    this.wasHurt = v.hurt;
    this.hitsT = this.hitsT.filter((x) => this.t - x < 1.6);
    if (v.hurt && v.dashReady && this.breakCd <= 0 && this.hitsT.length >= this.k.breakoutHits[skill > 0.6 ? 1 : 0] && this.chance(this.k.breakoutBase + skill * this.k.breakoutSkill)) {
      this.hitsT = []; this.breakCd = 4 - skill * 1.5;
      const away = norm(add(scale(toFoe, -1), side, 0.8));
      this.set(this.chance(aggr) ? 'press' : 'retreat', this.range(0.5, 0.9));
      return { ...this.dash(out, away, 0.25, 'breakout', 'breakout'), breakout: true };
    }

    // ── 내 연속기: 상대가 막고 있으면 끊고 빠지기도 한다
    if (v.comboStep >= 0 && v.comboStep < 2 && this.chain > 0 && v.actProg > 0.4 && this.queuedFor !== v.comboStep) {
      this.queuedFor = v.comboStep;
      if (v.foeBlocking && this.chance(0.3 + skill * 0.4)) { this.chain = 0; this.set('retreat', this.range(0.4, 0.8)); this.note('break-chain'); }
      else { this.chain--; out.queue = true; }
    }
    if (v.comboStep < 0) this.queuedFor = -1;

    // ── 상대 공격을 보고 반응을 정한다(경지가 높을수록 빨리, 자주)
    if (v.foeAct && v.foeAct.id !== this.seenId) {
      this.seenId = v.foeAct.id;
      if (dist < v.foeReach + 1.6) this.pressure += 1; // 닿지도 않는 헛손질은 압박이 아니다
      if (dist < v.foeReach + 1.6 && this.chance(this.k.reactBase + skill * this.k.reactSkill)) {
        // 평타 첫 타는 휘두른 뒤 0.15초쯤에 닿는다: 하수는 크게 휘두르는 셋째 타·비기만, 고수는 잽까지 받아낸다
        const delay = this.k.reactDelayBase - skill * this.k.reactDelaySkill + this.rng() * this.k.reactDelayJitter;
        this.pending = { at: this.t + delay, id: v.foeAct.id, kind: this.pickReaction(v, dist) };
      }
    }
    if (this.pending && this.t >= this.pending.at) {
      const p = this.pending; this.pending = null;
      const fa = v.foeAct;
      // 이미 맞았거나 공격이 끝났으면 늦었다
      if (fa && fa.id === p.id && fa.untilHit > -0.02 && !v.busy) {
        const r = this.react(p.kind, v, toFoe, side, fa);
        if (r) return r;
      }
    }
    if (this.t < this.blockUntil) out.block = true;

    // ── 막아낸 직후 받아친다
    if (v.blocked && !this.wasBlocked && this.chance(this.k.riposteBase + skill * this.k.riposteSkill)) { this.riposte = this.t + 0.12; this.note('riposte-ready'); }
    this.wasBlocked = v.blocked;

    if (v.busy) return out;

    if (this.riposte > 0 && this.t >= this.riposte) {
      this.riposte = 0; this.blockUntil = 0;
      if (dist < v.myReach + 0.6) { this.note('riposte'); return this.strike(out, 'combo', 1 + (this.chance(skill) ? 1 : 0)); }
    }

    // ── 빈틈 노리기: 상대가 헛치고 굳었거나 넘어졌다
    const opening = (v.foeAct && v.foeAct.spent) || v.foeDown;
    if (opening && dist < v.myReach + 1.4 && this.atkCd < 0.6 && this.chance(0.2 + skill * 0.7)) {
      this.note('punish');
      if (dist > v.myReach * 0.9) return { ...out, move: toFoe, block: false };
      return this.strike(out, this.chance(0.3) ? 'auto' : 'combo', 1 + (this.chance(0.4 + skill * 0.5) ? 1 : 0));
    }

    // 상대가 계속 몰아치면 막으며 버틴다
    if (this.pressure > 2.2 && this.mode !== 'guard' && this.mode !== 'retreat' && this.chance(0.5)) this.set('guard', this.range(0.6, 1.2));

    if (this.strafeT <= 0) { this.strafeT = this.range(0.7, 2); if (this.chance(0.55)) this.strafe = this.strafe === 1 ? -1 : 1; }
    // 벽 쪽으로는 돌지 않는다
    const edge = len(v.self) / v.arena;
    if (edge > 0.82) {
      const inward = norm(scale(v.self, -1));
      if (side.x * inward.x + side.z * inward.z < 0) this.strafe = this.strafe === 1 ? -1 : 1;
    }
    const spacing = Math.max(v.myReach * 0.95, v.foeReach + 0.55);

    // 간보기·막기 중에도 사거리 안에서 상대가 비면 먼저 친다
    const threatened = v.foeAct && !v.foeAct.spent && v.foeAct.untilHit > 0;
    if ((this.mode === 'circle' || this.mode === 'guard') && dist < v.myReach * 0.9 && this.atkCd <= 0 && !threatened && this.chance(dt * (1 + aggr * 3 + skill * 2))) {
      this.note('opportunist');
      return this.strike(out, this.chance(0.5) ? 'auto' : 'combo', this.chance(0.3 + skill * 0.5) ? 1 : 0);
    }

    switch (this.mode) {
      case 'approach': {
        if (dist <= spacing + 0.3) { this.set('circle', this.range(0.6, 1.6) * (1.3 - aggr)); break; }
        // 멀면 경공으로 단숨에 거리를 좁힌다
        if (dist > 4.5 && v.dashReady && this.chance(dt * (1 + skill * 2))) return this.dash(out, norm(add(toFoe, side, 0.3)), 0.3, 'close-in', 'close');
        return { ...out, move: norm(add(toFoe, side, 0.35)) };
      }
      case 'circle': {
        // 간보기: 상대 사거리 바로 밖에서 돌며 거리를 잰다
        const radial = dist > spacing + 0.4 ? 0.7 : dist < spacing - 0.4 ? -0.7 : Math.sin(this.t * 2.3) * 0.25;
        if (this.modeT <= 0) this.nextAfterCircle(aggr);
        // 보법: 간을 보다가 순간 옆으로 미끄러지며 각을 바꾼다
        if (v.dashReady && edge < 0.8 && this.chance(dt * (0.3 + skill * 0.6 + agility * 0.6))) {
          this.strafe = this.strafe === 1 ? -1 : 1;
          return this.dash(out, norm(add(scale(side, -1), toFoe, radial * 0.5)), 0.2, 'side-step', 'side');
        }
        return { ...out, move: scale(norm(add(side, toFoe, radial)), 0.65) };
      }
      case 'feint': {
        // 허초: 한 발 쑥 들어갔다가(상대가 헛치게) 빠지고, 이어서 진짜로 들어간다
        if (this.feintPhase === 0) {
          if (dist < v.myReach + 0.2 || this.modeT < 0.35) { this.feintPhase = 1; this.modeT = 0.35; this.note('feint-out'); if (v.dashReady && this.chance(0.4 + agility * 0.4)) return this.dash(out, norm(add(scale(toFoe, -1), side, 0.6)), 0.2, 'feint-back', 'back'); }
          if (dist > v.myReach + 1.5 && v.dashReady && this.chance(0.5)) return this.dash(out, toFoe, 0.2, 'feint-in', 'close');
          return { ...out, move: toFoe };
        }
        if (this.modeT <= 0) { this.set(this.chance(0.5 + aggr * 0.4) ? 'press' : 'circle', this.range(0.8, 1.4)); break; }
        return { ...out, move: norm(add(scale(toFoe, -1), side, 0.5)) };
      }
      case 'press': {
        if (dist > v.myReach * 0.85) {
          if (dist > 3.5 && v.dashReady && this.chance(0.3 + skill * 0.4)) return this.dash(out, toFoe, 0.22, 'lunge', 'close');
          return { ...out, move: toFoe };
        }
        if (this.atkCd <= 0) {
          const chain = this.chance(0.35 + skill * 0.55) ? (this.chance(skill) ? 2 : 1) : 0;
          this.after(aggr);
          return this.strike(out, 'auto', chain);
        }
        return { ...out, move: scale(side, 0.4) };
      }
      case 'retreat': {
        if (this.modeT <= 0) { this.set('circle', this.range(0.6, 1.4)); break; }
        const away = norm(add(scale(toFoe, -1), side, edge > 0.8 ? 1.4 : 0.4));
        if (v.dashReady && dist < spacing && this.chance(0.35 + agility * 0.4) && edge < 0.8) return this.dash(out, away, 0.22, 'backstep', 'back');
        return { ...out, move: away };
      }
      case 'guard': {
        if (this.modeT <= 0) { this.pressure *= 0.4; this.set(this.chance(0.5) ? 'retreat' : 'circle', this.range(0.4, 0.9)); break; }
        return { ...out, block: true, move: scale(norm(add(side, toFoe, dist > spacing ? 0.5 : -0.2)), 0.5) };
      }
    }
    return out;
  }

  /** 반응 고르기: 신법이 좋으면 피하고, 아니면 막거나 물러선다. 고수는 먼저 쳐서 끊는다 */
  private pickReaction(v: FoeView, dist: number): Reaction {
    const { skill, agility, aggression } = this.tm;
    if (v.foeAct?.big) return this.chance(0.5 + agility * 0.4) ? 'dodge' : this.chance(0.5) ? 'back' : 'block';
    const w: [Reaction, number][] = [
      ['dodge', 0.15 + agility * 1.2],
      ['back', 0.3 + (1 - aggression) * 0.4],
      ['block', 0.5 + (1 - agility) * 0.6 + (v.hp < 0.35 ? 0.4 : 0)],
      ['cut', dist < v.myReach && (v.foeAct?.untilHit ?? 0) > 0.22 ? skill * aggression * 1.4 : 0],
    ];
    let r = this.rng() * w.reduce((s, [, x]) => s + x, 0);
    for (const [k, x] of w) { if ((r -= x) <= 0) return k; }
    return 'block';
  }

  private react(kind: Reaction, v: FoeView, toFoe: P2, side: P2, fa: SeenAct): Command | null {
    const out: Command = { move: ZERO, block: false, dash: null, dashKind: null, attack: null, chain: 0, queue: false, breakout: false };
    this.note(`react-${kind}`);
    if ((kind === 'dodge' || kind === 'back') && !v.dashReady) kind = 'block';
    switch (kind) {
      case 'dodge': return this.dash(out, norm(add(side, toFoe, -0.3)), 0.25, 'sidestep', 'dodge');
      case 'back': this.set('retreat', this.range(0.3, 0.6)); return this.dash(out, norm(add(scale(toFoe, -1), side, 0.3)), 0.22, 'backstep', 'back');
      case 'block': this.blockUntil = this.t + Math.max(0.25, fa.untilHit + 0.25); return { ...out, block: true };
      case 'cut': return this.strike(out, 'combo', 0);
    }
  }

  private dash(out: Command, dir: P2, dur: number, why: string, kind: DashKind): Command {
    this.dashDir = dir; this.dashT = dur; this.note(why);
    return { ...out, move: dir, dash: dir, dashKind: kind };
  }

  private strike(out: Command, kind: 'auto' | 'combo', chain: number): Command {
    this.chain = chain; this.queuedFor = -1;
    this.atkCd = (1.5 - this.tm.skill * 0.9) * (1.1 - this.tm.aggression * 0.4) + this.rng() * 0.4;
    this.note(`strike-${kind}-${chain}`);
    return { ...out, attack: kind, chain };
  }

  /** 공격 뒤: 빠지거나, 다시 간을 본다 */
  private after(aggr: number) {
    this.set(this.chance(0.45 - aggr * 0.25 + this.tm.agility * 0.2) ? 'retreat' : 'circle', this.range(0.4, 1));
  }

  private nextAfterCircle(aggr: number) {
    const { skill } = this.tm;
    const r = this.rng();
    if (r < 0.15 + skill * 0.25) this.set('feint', 0.7);
    else if (r < 0.55 + aggr * 0.35) this.set('press', 1.5);
    else this.set('circle', this.range(0.6, 1.4));
  }
}

// 다대일 전투: 플레이어 한 명이 적 여럿을 상대한다.
// 적마다 1:1 Battle을 하나씩 만들고, 플레이어 쪽(Side)은 모두 같은 객체를 쓴다. 피해 계산·초식·자세는 Battle 그대로다.
// 턴제 화면(BattleView)은 Battle과 같은 모양(next·auto·act·options·S·maxHp·intent)으로 Melee를 쓴다: 1번 쪽 = 지금 마주한 적.
// 액션 전투(ActionBattle)는 fights를 직접 쓴다.
import { Battle, type Action, type BattleEvent, type BattleResult, type Intent, type Side } from './combat';
import type { MoveInfo } from './moves';
import type { Rng } from './rng';
import type { ArtData, Fighter } from './types';

/**
 * 다대일 보정 (추정치, melee.test.ts에서 승률로 맞춤). 적 수(2~5)별로 생명력·공격력·속도 배율과 받는 피해 감소.
 * 여럿이 번갈아 치는 만큼 버티고, 혼자서 여럿을 상대하는 기세로 더 빨리·세게 친다.
 * 같은 경지 우두머리 + 졸개 기준 측정 승률(자동 전투): 둘 ~50%, 셋~다섯 ~35% (1:1 같은 경지는 40~50%). 무작위에 민감해 다시 잴 때는 무리를 많이 뽑아 볼 것
 */
const BONUS: Record<number, { hp: number; atk: number; speed: number; guard: number }> = {
  1: { hp: 1, atk: 1, speed: 1, guard: 0 },
  2: { hp: 1.7, atk: 1.15, speed: 1.08, guard: 0.04 },
  3: { hp: 2.3, atk: 1.25, speed: 1.14, guard: 0.08 },
  4: { hp: 2.9, atk: 1.38, speed: 1.21, guard: 0.12 },
  5: { hp: 3.6, atk: 1.5, speed: 1.28, guard: 0.16 },
};
export function meleeBonus(foes: number) {
  return { ...BONUS[Math.max(1, Math.min(5, Math.round(foes)))] };
}

export interface MeleeResult extends BattleResult {
  /** 적마다 남은 체력·최대 체력 */
  foes: { hpLeft: number; maxHp: number }[];
}

/** 이벤트에 '몇 번째 적과의 일인가'를 붙인다 */
export type MeleeEvent = BattleEvent & { foe: number };

export class Melee {
  fights: Battle[];
  /** 모든 Battle이 함께 쓰는 플레이어 쪽 */
  me: Side;
  events: MeleeEvent[] = [];
  actions = 0;
  maxActions: number;
  /** 플레이어가 노리는 적 */
  target = 0;
  /** 지금 차례인 적 (턴제 화면의 1번 쪽) */
  private actor = 0;
  private seen: number[];
  private rng: Rng;
  private playerMax: number;

  constructor(player: Fighter, foes: Fighter[], rng: Rng, opts: { log?: boolean; maxActions?: number; items?: Record<string, number>; foeItems?: Record<string, number>[]; hp0?: number } = {}) {
    if (!foes.length) throw new Error('적이 없다');
    this.rng = rng;
    this.maxActions = opts.maxActions ?? 200 + foes.length * 120;
    this.fights = foes.map((f, k) => new Battle(player, f, rng, { log: opts.log, maxActions: Infinity, items: opts.items, foeItems: opts.foeItems?.[k] }));
    // 플레이어 쪽은 가장 센 적(첫째, 우두머리)을 기준으로 만든 것 하나를 함께 쓴다
    const me = this.fights[0].S[0];
    const bonus = meleeBonus(foes.length);
    me.d = { ...me.d, hp: me.d.hp * bonus.hp, speed: me.d.speed * bonus.speed, dmgTaken: Math.min(0.45, me.d.dmgTaken + bonus.guard), arts: me.d.arts.map((a) => ({ ...a, atk: a.atk * bonus.atk })) };
    me.hp = me.d.hp;
    this.playerMax = me.d.hp;
    if (opts.hp0 !== undefined) me.hp = Math.max(1, Math.min(me.d.hp, opts.hp0));
    for (const b of this.fights) { b.S[0] = me; b.maxHp[0] = me.d.hp; b.intent[0] = this.fights[0].intent[0]; }
    this.me = me;
    this.seen = this.fights.map(() => 0);
  }

  /** 살아 있는 적 번호 */
  get alive(): number[] { return this.fights.map((b, k) => (b.S[1].hp > 0 ? k : -1)).filter((k) => k >= 0); }
  get done() { return this.me.hp <= 0 || !this.alive.length || this.actions >= this.maxActions; }
  get winner(): 0 | 1 {
    if (!this.alive.length && this.me.hp > 0) return 0;
    if (this.me.hp <= 0) return 1;
    // 시간이 다 됐다: 남은 체력 비율로
    const foeHp = this.fights.reduce((a, b) => a + Math.max(0, b.S[1].hp), 0), foeMax = this.fights.reduce((a, b) => a + b.maxHp[1], 0);
    return this.me.hp / this.playerMax >= foeHp / foeMax ? 0 : 1;
  }

  // ── Battle과 같은 모양 (턴제 화면용). 1번 쪽은 지금 차례인 적, 아니면 노리는 적
  private get front(): Battle { return this.fights[this.actor]; }
  /** 지금 1번 쪽에 선 적의 번호 */
  get frontIdx() { return this.actor; }
  get S(): [Side, Side] { return [this.me, this.front.S[1]]; }
  get maxHp(): [number, number] { return [this.playerMax, this.front.maxHp[1]]; }
  get intent(): [Intent | null, Intent | null] { return this.front.intent; }
  get itemsUsed(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const b of this.fights) for (const [id, n] of Object.entries(b.itemsUsed)) out[id] = (out[id] ?? 0) + n;
    return out;
  }

  /** 노리는 적을 바꾼다 (쓰러진 적은 못 고른다) */
  setTarget(k: number) {
    if (this.fights[k]?.S[1].hp > 0) { this.target = k; this.actor = k; }
  }
  private retarget() {
    if (this.fights[this.target].S[1].hp > 0) return;
    const a = this.alive;
    if (!a.length) return;
    // 가장 약해진 적부터 노린다
    this.target = a.reduce((x, y) => (this.fights[y].S[1].hp < this.fights[x].S[1].hp ? y : x));
  }

  /** 다음에 움직일 쪽: 0이면 플레이어(노리는 적이 1번 쪽), 1이면 적 하나(그 적이 1번 쪽) */
  next(): 0 | 1 | null {
    if (this.done) return null;
    const rng = this.rng;
    const alive = this.alive;
    const sides: { s: Side; k: number }[] = [{ s: this.me, k: -1 }, ...alive.map((k) => ({ s: this.fights[k].S[1], k }))];
    let best = sides[0], bestNeed = Infinity;
    for (const x of sides) {
      const need = (1000 - x.s.gauge) / x.s.d.speed;
      if (need < bestNeed || (need === bestNeed && rng.chance(0.5))) { best = x; bestNeed = need; }
    }
    const t = Math.max(0, bestNeed);
    sides.forEach((x) => (x.s.gauge += x.s.d.speed * t * rng.range(0.9, 1.1)));
    best.s.gauge = 0;
    this.actions++;
    let side: 0 | 1;
    if (best.k < 0) {
      this.retarget();
      this.actor = this.target;
      side = 0;
    } else { this.actor = best.k; side = 1; }
    const ok = this.front.beginTurn(side);
    this.collect();
    if (!ok) { this.retarget(); return this.done ? null : this.next(); }
    return side;
  }

  options(i: 0 | 1) { return this.front.options(i); }
  stanceValue(i: 0 | 1, kind: 'evade' | 'defend') { return this.front.stanceValue(i, kind); }
  auto(i: 0 | 1): { action: Action; allout: boolean } { return this.front.auto(i); }

  act(i: 0 | 1, a: Action, allout = false) {
    const b = this.front;
    b.act(i, a, allout);
    if (i === 0) for (const o of this.fights) if (o !== b) o.intent[0] = b.intent[0];
    this.collect();
    if (i === 0) this.retarget();
  }

  /** 각 Battle에 새로 쌓인 기록을 모은다 */
  collect() {
    this.fights.forEach((b, k) => {
      for (; this.seen[k] < b.events.length; this.seen[k]++) this.events.push({ ...b.events[this.seen[k]], foe: k });
    });
  }

  /** 끝날 때까지 자동으로 */
  runAuto(): MeleeResult {
    while (!this.done) {
      const i = this.next();
      if (i === null) break;
      const { action, allout } = this.auto(i);
      this.act(i, action, allout);
    }
    return this.result();
  }

  result(): MeleeResult {
    this.collect(); // 액션 전투는 fights를 직접 움직이므로 여기서 모은다
    const foes = this.fights.map((b) => ({ hpLeft: Math.max(0, b.S[1].hp), maxHp: b.maxHp[1] }));
    return {
      winner: this.winner, events: this.events, turns: this.actions, itemsUsed: this.itemsUsed,
      maxHp: [this.playerMax, foes.reduce((a, f) => a + f.maxHp, 0)],
      hpLeft: [Math.max(0, this.me.hp), foes.reduce((a, f) => a + f.hpLeft, 0)],
      foes,
    };
  }
}

/** 결과가 다대일 것인가 */
export const isMeleeResult = (r: BattleResult): r is MeleeResult => Array.isArray((r as MeleeResult).foes);

/** 액션 전투가 쓰는 공통 모양 */
export type Fightable = Battle | Melee;
export const fightsOf = (b: Fightable): Battle[] => (b instanceof Melee ? b.fights : [b]);
export type { ArtData, MoveInfo };

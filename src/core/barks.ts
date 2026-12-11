// 전투 중 외침: 전투 기록(BattleEvent)을 보고 누가 무슨 말을 할지 고른다.
// 턴제·액션 전투가 같은 BarkDirector를 쓴다. 대사 자체는 src/data/barks.ts
import { BY_FAMILY, BY_FLAVOR, BY_SPEAKER, GENERIC, type Flavor, type Lines, type Situation } from '../data/barks';
import type { BattleEvent } from './combat';
import { flavorOf, speakerOf, type Speaker } from './dialogue';
import { ART } from './rules';
import type { Family, Person, Player } from './types';

export interface Voice {
  speaker: Speaker | 'player-good' | 'player-evil' | 'player-neutral';
  flavor: Flavor | null;
}
export interface Bark { side: 0 | 1; text: string; sit: Situation }

export function voiceOf(p: Person, top: string[]): Voice {
  const sp = speakerOf(p, top);
  return { speaker: sp, flavor: sp === 'beast' || sp === 'guardian' ? null : flavorOf(p.sectId) };
}
export function playerVoice(p: Player): Voice {
  return { speaker: p.alignment >= 30 ? 'player-good' : p.alignment <= -30 ? 'player-evil' : 'player-neutral', flavor: flavorOf(p.sectId) };
}

/** 받침 있는 글자로 끝나는가 (한글이 아니면 받침 없음으로 본다) */
const hasBatchim = (w: string) => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c <= 11171 && c % 28 !== 0;
};
const rieul = (w: string) => (w.charCodeAt(w.length - 1) - 0xac00) % 28 === 8;
const JOSA: Record<string, [string, string]> = { 을: ['을', '를'], 이: ['이', '가'], 은: ['은', '는'], 이다: ['이다', '다'], 과: ['과', '와'], 으로: ['으로', '로'] };

/** 틀에 초식 이름·상대 이름을 넣는다. 받침에 따라 조사를 맞춘다 */
export function fill(tpl: string, move: string | undefined, foe: string) {
  return tpl
    .replace(/\{m(을|이다|이|은|으로|과)?\}/g, (_, j: string | undefined) => {
      if (!move) return '';
      const w = `「${move}」`;
      if (!j) return w;
      const b = hasBatchim(move);
      if (j === '으로') return w + (b && !rieul(move) ? '으로' : '로');
      return w + JOSA[j][b ? 0 : 1];
    })
    .replace(/\{상대\}/g, foe);
}

const ART_FAMILY = new Map<string, Family>(Object.values(ART).map((a) => [a.name, a.family]));

/** 상황에 맞는 대사 층: 문파 기풍 → 신분 → 무공 계열 → 기본. 구체적인 층일수록 자주 고른다 */
export function linePools(v: Voice, sit: Situation, family?: Family): string[][] {
  const beast = v.speaker === 'beast';
  const layers: (Lines | undefined)[] = beast
    ? [BY_SPEAKER.beast]
    : [v.flavor ? BY_FLAVOR[v.flavor] : undefined, BY_SPEAKER[v.speaker], family ? BY_FAMILY[family] : undefined, GENERIC];
  return layers.map((l) => l?.[sit] ?? []);
}

const WEIGHTS = [4, 3, 2, 2];

/** 작은 난수 (연출용, 전투 결과와 무관) */
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 확률: 상황별로 얼마나 자주 말하는가 */
const CHANCE: Record<Situation, number> = {
  ultimate: 1, lowHp: 1, mind: 0.9, step: 0.9, finisher: 0.6, foeUlt: 0.45, foeLow: 0.6,
  hurt: 0.35, evade: 0.3, blocked: 0.35, whiff: 0.2, heal: 0.4,
};
/** 반드시 말하는 상황은 쉬는 간격을 무시한다 */
const URGENT = new Set<Situation>(['ultimate', 'lowHp', 'mind', 'step']);

export class BarkDirector {
  private rnd: () => number;
  private used = new Set<string>();
  private last: [number, number] = [-9, -9];
  private n = 0;
  private saidLow: [boolean, boolean] = [false, false];
  private saidFoeLow: [boolean, boolean] = [false, false];
  readonly voices: [Voice, Voice];
  readonly names: [string, string];
  readonly maxHp: [number, number];
  /** 쉬는 간격: 같은 사람이 이 기록 수 안에서는 다시 말하지 않는다 (급한 대사는 예외) */
  private gap: number;
  constructor(voices: [Voice, Voice], names: [string, string], maxHp: [number, number], seed: number, gap = 3) {
    this.voices = voices; this.names = names; this.maxHp = maxHp; this.gap = gap;
    this.rnd = mulberry(seed);
  }

  /** 대사 한 줄 고르기. 확률·간격을 보지 않는다 */
  line(side: 0 | 1, sit: Situation, move?: string, family?: Family): string | null {
    const pools = linePools(this.voices[side], sit, family);
    const live = pools.map((p, k) => (p.length ? WEIGHTS[k] : 0));
    const sum = live.reduce((a, b) => a + b, 0);
    if (!sum) return null;
    for (let tries = 0; tries < 4; tries++) {
      let r = this.rnd() * sum, k = 0;
      while (r >= live[k]) r -= live[k++];
      const pool = pools[k];
      const t = pool[Math.floor(this.rnd() * pool.length)];
      // 초식 이름이 없으면 이름이 들어가는 틀은 쓰지 않는다
      if (!move && t.includes('{m')) continue;
      const text = fill(t, move, this.names[1 - side]);
      if (this.used.has(text) && tries < 3) continue;
      this.used.add(text);
      return text;
    }
    return null;
  }

  private say(out: Bark[], side: 0 | 1, sit: Situation, move?: string, family?: Family) {
    if (out.some((b) => b.side === side)) return;
    const urgent = URGENT.has(sit);
    if (!urgent && this.n - this.last[side] < this.gap) return;
    if (this.rnd() >= CHANCE[sit]) return;
    const text = this.line(side, sit, move, family);
    if (!text) return;
    this.last[side] = this.n;
    out.push({ side, text, sit });
  }

  /** 전투 기록 없이 일어난 일(액션 전투의 대시 회피 등)에 대한 한마디. 확률·간격을 따른다 */
  cue(side: 0 | 1, sit: Situation): Bark | null {
    this.n++;
    const out: Bark[] = [];
    this.say(out, side, sit);
    return out[0] ?? null;
  }

  /** 절초·비기를 펼치기 시작할 때 (액션 전투는 휘두르기 전에 부른다) */
  shout(side: 0 | 1, tier: 'finisher' | 'ultimate', move: string, art?: string): Bark[] {
    this.n++;
    const out: Bark[] = [];
    this.say(out, side, tier, move, art ? ART_FAMILY.get(art) : undefined);
    if (tier === 'ultimate') this.say(out, (1 - side) as 0 | 1, 'foeUlt');
    return out;
  }

  /**
   * 기록 하나에 대한 반응. shouted: 절초·비기 외침을 이미 했으면(액션 전투) true
   * e.side는 행동한 쪽, 피해는 반대쪽이 입는다 (회복은 자기 자신)
   */
  react(e: BattleEvent, shouted = false): Bark[] {
    const i = e.side, j = (1 - i) as 0 | 1;
    const out: Bark[] = [];
    if (!shouted && (e.tier === 'ultimate' || e.tier === 'finisher') && e.move) out.push(...this.shout(i, e.tier, e.move, e.art));
    else this.n++;
    const alive = (s: 0 | 1) => e.hp[s] > 0;
    if (e.tier === 'mind' || e.tier === 'step') { this.say(out, i, e.tier, e.move); return out; }
    if (e.tier === 'stance') return out;
    if (e.dmg < 0) { this.say(out, i, 'heal'); return out; }
    if (e.miss) {
      if (e.note?.includes('피함')) this.say(out, j, 'evade');
      else this.say(out, i, 'whiff');
      return out;
    }
    if (e.dmg <= 0) return out;
    // 피해를 입은 쪽: 처음 3할 밑으로 떨어지면 반드시 한마디
    if (alive(j) && !this.saidLow[j] && e.hp[j] / this.maxHp[j] < 0.3) { this.saidLow[j] = true; this.say(out, j, 'lowHp'); return out; }
    if (alive(j) && e.note === '막아냄') this.say(out, j, 'blocked');
    else if (alive(j) && (e.crit || e.tier === 'ultimate')) this.say(out, j, 'hurt');
    if (alive(j) && alive(i) && !this.saidFoeLow[i] && e.hp[j] / this.maxHp[j] < 0.2) {
      const before = out.length;
      this.say(out, i, 'foeLow');
      if (out.length > before) this.saidFoeLow[i] = true;
    }
    return out;
  }
}

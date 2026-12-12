// 기획서 '세부 결정 사항 > 전투 계산', '병기' 탭
import { GRADE_MULT, LEGEND, WEAPON_TYPES, type Legend } from '../data/weapons';
import { Rng } from './rng';
import { moveStats, movesOf, type MoveInfo } from './moves';
import { ART, MIND_LIFE, TRAITS, masteryFactor, realmIndex, statCap, tierOf } from './rules';
import type { ArtData, ArtTrait, Condition, Fighter, KnownArt, Nature } from './types';
import { poisonImmune } from './constitution';
import { AVATAR, SIGNATURES, type Signature } from './signature';
import { CHEONMA_SWORD } from '../data/arts-leader';

/** 피해 배율. 한 단계 위 33%, 한 경지 위 10%, 두 경지 위 1% 미만이 나오도록 combat.test.ts로 맞춤 (빗나감이 있어 전투는 양쪽 합계 약 20수) */
export const DMG_SCALE = 0.55;
const CONFLICTS: [Nature, Nature][] = [['yin', 'yang'], ['righteous', 'demonic'], ['buddhist', 'demonic']];
export const natureConflict = (a: Nature[], b: Nature[]) => CONFLICTS.some(([x, y]) => (a.includes(x) && b.includes(y)) || (a.includes(y) && b.includes(x)));

const BARE: ArtData = { id: 'bare', name: '맨손', sectId: null, grade: 'misc', family: 'fist', natures: [], power: 0.7, main: 'str', sub: 'con', desc: '' };

export interface Derived {
  hp: number;
  speed: number;
  dr: number; // 피해 감소율
  crit: number; // %
  critDmg: number; // %
  evade: number; // %
  dmgTaken: number; // 병기·방패로 받는 피해 감소
  arts: { art: ArtData; atk: number; mastery: number }[]; // 공격 슬롯 1, 2
  mind: { art: ArtData; mastery: number } | null;
  move: { art: ArtData; mastery: number } | null;
  legend: Legend | null; // 봉인되지 않은 전설
  realmIgnore: boolean;
  /** 천마강림처럼 전투 중 한 번 쓰는 변신 무공 (익혔으면) */
  avatar: { art: ArtData; mastery: number } | null;
}

function known(f: Fighter, id: string | null): { art: ArtData; k: KnownArt } | null {
  if (!id) return null;
  const k = f.arts.find((x) => x.artId === id);
  return k && ART[id] ? { art: ART[id], k } : null;
}

export function derive(f: Fighter, foe?: Fighter): Derived {
  const s = f.stats;
  const sp = { ...f.special };
  const mind = known(f, f.loadout.mind);
  const move = known(f, f.loadout.move);
  const lifeBonus = mind ? MIND_LIFE[tierOf(mind.art)] * (mind.k.mastery / 100) : 0;
  const hp = (s.con * 3 + s.qi * 1.5) * (1 + lifeBonus);

  const wt = f.weapon ? WEAPON_TYPES[f.weapon.kind] : null;
  const legendRaw = f.weapon?.legendId ? LEGEND[f.weapon.legendId] : f.shield?.legendId ? LEGEND[f.shield.legendId] : null;
  const legend = legendRaw && f.stage >= legendRaw.reqStage ? legendRaw : null;
  const gradeOf = (w: { grade: number; legendId?: string }) => (w.legendId && !legend ? 3 : w.grade);

  // 위압: 상대 감각·기감 −80
  const foeLegend = foe?.weapon?.legendId ? LEGEND[foe.weapon.legendId] : null;
  if (foe && foeLegend?.effect.type === 'awe' && foe.stage >= foeLegend.reqStage) { sp.sense = Math.max(0, sp.sense - 80); sp.aura = Math.max(0, sp.aura - 80); }

  let crit = 5 + sp.sense / 20 - (foe ? foe.special.alert / 20 : 0);
  let critDmg = 150 + sp.intuition / 10 - (foe ? foe.special.bone / 10 : 0);
  let evade = sp.aura / 20 - (foe ? foe.special.sense / 40 : 0);
  let speed = s.agi;
  let dmgTaken = 0;

  const attackArts = (f.loadout.attack.map((id) => known(f, id)).filter(Boolean) as { art: ArtData; k: KnownArt }[]);
  if (!attackArts.length) attackArts.push({ art: BARE, k: { artId: 'bare', mastery: 100 } });

  const arts = attackArts.map(({ art, k }) => {
    let atk = art.power * masteryFactor(k.mastery) * (s[art.main] * 0.8 + s[art.sub] * 0.2);
    if (mind && mind.art.id !== art.id) {
      if (natureConflict(art.natures, mind.art.natures)) atk *= 0.7; // 초식이 심법과 상반되면 위력 30% 감소
      else if ((art.natures.includes('hard') && mind.art.natures.includes('soft')) || (art.natures.includes('soft') && mind.art.natures.includes('hard'))) atk *= 1.03; // 강유 보완
    }
    const fits = wt && (wt.fits.includes(art.family) || (legend?.effect.type === 'ruyi' && ['sword', 'blade', 'spear'].includes(art.family)));
    if (f.weapon && wt && fits) atk *= wt.atk * GRADE_MULT[gradeOf(f.weapon)];
    if (art.trait) atk *= TRAITS[art.trait].atk;
    // 바탕 심법이 있어야 제 위력이 나오는 무공 (천마검공 ← 천마신공): 그 심법을 두지 않으면 위력 30% 감소
    if (art.requires && mind?.art.id !== art.requires) atk *= 0.7;
    return { art, atk, mastery: k.mastery };
  });

  const fitsPrimary = !!(wt && f.weapon && (wt.fits.includes(arts[0].art.family) || legend?.effect.type === 'ruyi'));
  if (wt && fitsPrimary) {
    crit += wt.crit ?? 0; critDmg += wt.critDmg ?? 0; evade += wt.evade ?? 0; dmgTaken += wt.dmgTaken ?? 0; speed *= wt.speed;
  }
  if (f.shield && !(wt?.twoHanded)) {
    dmgTaken += 0.06 * GRADE_MULT[gradeOf(f.shield)];
    speed *= 0.95;
  }
  if (move) {
    const t = tierOf(move.art);
    const mf = move.k.mastery / 100;
    evade += ({ misc: 2, basic: 3, core: 5, coreUp: 6, secret: 8 }[t]) * (0.5 + 0.5 * mf);
    speed *= 1 + ({ misc: 0.01, basic: 0.02, core: 0.03, coreUp: 0.04, secret: 0.05 }[t]) * mf;
  }

  if (legend) {
    const e = legend.effect;
    if (e.type === 'ruyi') speed *= 1.04;
    if (e.type === 'ignoreDef') critDmg += e.critDmg;
    if (e.type === 'execute') crit += e.crit;
    if (e.type === 'reflect') dmgTaken += e.dmgTaken;
    if (e.type === 'counter') evade += e.evade;
    if (e.type === 'wisdom') { crit += s.int / 20; evade += s.int / 20; arts.forEach((a) => (a.atk *= 1.05)); }
    if (e.type === 'awe') arts.forEach((a) => (a.atk *= 1.04));
    if (e.type === 'ignoreRealm') arts.forEach((a) => (a.atk *= 1 + e.atk));
    if (e.type === 'demonsword') {
      if (mind?.art.natures.includes('demonic')) arts.forEach((a) => (a.atk *= 1.08));
    }
  }

  // 심법·경공 특성 (장착하면 늘)
  let hpMult = 1;
  const mt = mind?.art.trait, vt = move?.art.trait;
  if (mt === 'guard') { dmgTaken += 0.05; speed *= 0.98; }
  if (mt === 'regen' || mt === 'insight') hpMult = 0.95;
  if (mt === 'insight') { crit += 4; evade += 2; }
  if (mt === 'fury') { arts.forEach((a) => (a.atk *= 1.06)); dmgTaken -= 0.04; }
  if (vt === 'chain') speed *= 1.01;
  if (vt === 'blink') crit += 3;
  if (vt === 'leap') evade += 2;
  if (vt === 'glide') evade += 1.5;

  // 체질
  const con = f.constitution;
  if (con === 'ironbone') dmgTaken += 0.08;
  if (con === 'wind') { speed *= 1.04; evade += 2; }
  if (con === 'sword_heart') { arts.forEach((a) => { if (a.art.family === 'sword') a.atk *= 1.12; }); if (arts[0].art.family === 'sword') crit += 8; }
  if (con === 'heavenly_demon' && mind?.art.natures.includes('demonic')) arts.forEach((a) => (a.atk *= 1.15));

  const av = f.arts.find((k) => ART[k.artId]?.form === 'avatar');
  const dr = Math.min(0.75, (s.con * 0.3 + s.qi * 0.7) / (s.con * 0.3 + s.qi * 0.7 + 500));
  return {
    hp: hp * hpMult, speed: Math.max(1, speed), dr,
    crit: Math.min(60, Math.max(5, crit)), critDmg: Math.min(300, Math.max(120, critDmg)), evade: Math.min(40, Math.max(0, evade)),
    dmgTaken: Math.max(-0.1, Math.min(0.3, dmgTaken)), arts, legend, realmIgnore: legend?.effect.type === 'ignoreRealm',
    mind: mind ? { art: mind.art, mastery: mind.k.mastery } : null, move: move ? { art: move.art, mastery: move.k.mastery } : null,
    avatar: av ? { art: ART[av.artId], mastery: av.mastery } : null,
  };
}

export interface BattleEvent {
  side: 0 | 1;
  art: string;
  dmg: number;
  crit?: boolean;
  miss?: boolean;
  note?: string;
  move?: string; // 초식 이름
  /** signature: 전설 병기 전용기, avatar: 천마강림 (note 'start' | 'end') */
  tier?: 'move' | 'finisher' | 'ultimate' | 'mind' | 'step' | 'item' | 'stance' | 'signature' | 'avatar';
  hp: [number, number];
}

export interface BattleResult {
  winner: 0 | 1;
  events: BattleEvent[];
  maxHp: [number, number];
  hpLeft: [number, number];
  turns: number;
  itemsUsed: Record<string, number>; // 0번(플레이어)이 쓴 아이템
}

/** 전투에서 쓰는 아이템 */
export const BATTLE_ITEMS: Record<string, { name: string; desc: string }> = {
  salve: { name: '금창약', desc: '생명력 25% 회복' },
  qipill: { name: '선단', desc: '생명력 15% 회복, 다음 두 번의 피해 25% 감소' },
  dart: { name: '비표', desc: '민첩으로 던지는 암기. 명중 90%' },
  poison: { name: '독분', desc: '상대가 행동할 때마다 생명력 6% 피해 (3회). 독 사용으로 기록된다' },
};

/** NPC가 지니고 나오는 전투 아이템. 인물 id로 정해져서 자동·수동·액션 전투에서 같다 (추정치: 1차 조정) */
export function npcItems(f: Fighter & { role?: string }): Record<string, number> {
  const h = Math.abs([...f.id].reduce((x, c) => (x * 31 + c.charCodeAt(0)) | 0, 17));
  const realm = Math.floor((Math.max(1, f.stage) - 1) / 3);
  if (f.role === 'beast') return {};
  if (f.role === 'leader' || f.role === 'elder' || f.role === 'guardian' || f.role === 'ascended') return { salve: 1 + (h % 2), qipill: 1 };
  const out: Record<string, number> = {};
  if (h % 100 < 25 + realm * 6) out.salve = 1;
  if ((h >> 7) % 100 < realm * 5) out.qipill = 1;
  return out;
}

/** 다음 수 예고: 상대가 보고 회피·방어를 고를 수 있다 */
export interface Intent { slot: 0 | 1; move: MoveInfo }

/** 자세를 취하면 행동 게이지를 이만큼까지 남긴다 (한 차례의 절반만 쓰는 셈) */
export const STANCE_GAUGE = 500;

export type Action =
  | { type: 'attack'; slot: 0 | 1; move: MoveInfo; focus?: 0 | 1 | 2 } // focus: 수동 전투 타이밍 판정 (0 실패, 1 좋음, 2 완벽)
  | { type: 'item'; id: string }
  | { type: 'evade' }
  | { type: 'defend' }
  | { type: 'recover' } // 운기조식 (자동 전투 조건 명령)
  | { type: 'signature' } // 전설 병기 전용기 (한 전투에 한 번)
  | { type: 'avatar' }; // 천마강림 (한 전투에 한 번)

export interface Side {
  f: Fighter;
  d: Derived;
  hp: number;
  gauge: number;
  recovers: number;
  burn: number;
  poison: number;
  bleed: number; // 출혈 특성: 남은 차례 수
  conds: Condition[];
  fired: Set<number>;
  moveIdx: number[];
  ultUsed: boolean[];
  cooldown: Record<string, number>; // 절초 재사용 대기 (내 차례 수)
  mindUlt: boolean;
  stepUlt: boolean;
  shieldHits: number;
  sureEvade: boolean;
  /** 액션 저스트 회피 반격: 이번 행동은 빗나가지 않고 막기·회피 자세를 무시한다 */
  sureHit: boolean;
  stance: 'evade' | 'defend' | null;
  items: Record<string, number>;
  sigUsed: boolean; // 전설 병기 전용기를 썼다
  avatar: number; // 천마강림 남은 차례 (액션 전투는 화면이 시간으로 끝낸다)
  avatarUsed: boolean;
  avatarPrev: Derived | null; // 강림 전 능력 (끝나면 되돌린다)
  ward: { hits: number; cut: number; reflect: number } | null; // 현무진갑·태청귀원
  critNext: number; // 천기누설: 다음 공격 몇 번은 반드시 치명
  sigMod: Signature | null; // 전용기를 치는 동안의 덧효과
}

/** 한 수씩 진행되는 전투. 자동 전투는 battle(), 수동 전투는 화면이 next()/act()를 직접 부른다 */
export class Battle {
  S: [Side, Side];
  events: BattleEvent[] = [];
  actions = 0;
  maxHp: [number, number];
  itemsUsed: Record<string, number> = {};
  private rng: Rng;
  private log: boolean;
  maxActions: number;

  /** 각자 다음에 쓸 공격 초식 (자기 행동이 끝날 때 정한다). 조건 명령·아이템은 그때그때 판단 */
  intent: [Intent | null, Intent | null] = [null, null];

  constructor(a: Fighter, b: Fighter, rng: Rng, opts: { log?: boolean; maxActions?: number; items?: Record<string, number>; foeItems?: Record<string, number>; hp0?: number } = {}) {
    this.rng = rng;
    this.log = opts.log !== false;
    this.maxActions = opts.maxActions ?? 300;
    const mk = (f: Fighter, foe: Fighter, items: Record<string, number>): Side => {
      const d = derive(f, foe);
      return {
        f, d, hp: d.hp, gauge: rng.range(0, 500), recovers: 0, burn: 0, poison: 0, bleed: 0, conds: f.loadout.conds.slice(0, 3), fired: new Set(),
        moveIdx: [0, 0], ultUsed: [false, false], cooldown: {}, mindUlt: false, stepUlt: false, shieldHits: 0, sureEvade: false, sureHit: false, stance: null, items,
        sigUsed: false, avatar: 0, avatarUsed: false, avatarPrev: null, ward: null, critNext: 0, sigMod: null,
      };
    };
    this.S = [mk(a, b, { ...(opts.items ?? {}) }), mk(b, a, { ...(opts.foeItems ?? {}) })];
    this.maxHp = [this.S[0].d.hp, this.S[1].d.hp];
    if (opts.hp0 !== undefined) this.S[0].hp = Math.max(1, Math.min(this.maxHp[0], opts.hp0)); // 연전: 앞 판에서 남은 체력으로 시작
    this.intent = [this.planMove(0, 0), this.planMove(1, 0)];
  }

  get done() { return this.S[0].hp <= 0 || this.S[1].hp <= 0 || this.actions >= this.maxActions; }

  get winner(): 0 | 1 {
    const S = this.S;
    if (S[0].hp <= 0 && S[1].hp <= 0) return S[0].hp >= S[1].hp ? 0 : 1;
    if (S[1].hp <= 0) return 0;
    if (S[0].hp <= 0) return 1;
    return S[0].hp / this.maxHp[0] >= S[1].hp / this.maxHp[1] ? 0 : 1;
  }

  result(): BattleResult {
    return { winner: this.winner, events: this.events, maxHp: this.maxHp, hpLeft: [Math.max(0, this.S[0].hp), Math.max(0, this.S[1].hp)], turns: this.actions, itemsUsed: this.itemsUsed };
  }

  private push(e: Omit<BattleEvent, 'hp'>) {
    if (this.log) this.events.push({ ...e, hp: [Math.max(0, this.S[0].hp), Math.max(0, this.S[1].hp)] });
  }

  /** 다음에 움직일 쪽을 정한다 (행동 게이지). 화상·독 피해와 위기 시 심법·경공 비기도 여기서 처리 */
  next(): 0 | 1 | null {
    if (this.done) return null;
    const S = this.S, rng = this.rng;
    const need = S.map((s) => (1000 - s.gauge) / s.d.speed);
    const i = (need[0] === need[1] ? (rng.chance(0.5) ? 0 : 1) : need[0] < need[1] ? 0 : 1) as 0 | 1;
    const t = Math.max(0, need[i]);
    S.forEach((s) => (s.gauge += s.d.speed * t * rng.range(0.9, 1.1)));
    S[i].gauge = 0;
    return this.beginTurn(i) ? i : null;
  }

  /** 차례 시작: 쿨다운·화상·독, 위기 시 심법·경공 비기. 다대일(Melee)도 이 함수로 차례를 연다. 쓰러졌으면 false */
  beginTurn(i: 0 | 1): boolean {
    const S = this.S;
    this.actions++;
    const me = S[i], foe = S[(1 - i) as 0 | 1];
    for (const k of Object.keys(me.cooldown)) if (me.cooldown[k] > 0) me.cooldown[k]--;
    if (me.avatar > 0 && --me.avatar <= 0) this.endAvatar(i);
    if (me.burn > 0) {
      const dmg = Math.round(foe.d.arts[0].atk * 0.06 * me.burn * DMG_SCALE * 2);
      me.hp -= dmg;
      this.push({ side: (1 - i) as 0 | 1, art: '주작의 불꽃', dmg });
    }
    if (me.bleed > 0) {
      me.bleed--;
      const dmg = Math.round(me.d.hp * 0.025);
      me.hp -= dmg;
      this.push({ side: (1 - i) as 0 | 1, art: '출혈', dmg });
    }
    if (me.poison > 0 && poisonImmune(me.f)) me.poison = 0;
    if (me.poison > 0) {
      me.poison--;
      const dmg = Math.round(me.d.hp * 0.06);
      me.hp -= dmg;
      this.push({ side: (1 - i) as 0 | 1, art: '독', dmg, tier: 'item' });
    }
    if (this.done) return false;
    const hpr = me.hp / me.d.hp;
    // 심법 비기: 위기에 호신강기로 다음 두 번의 피해를 줄인다
    if (me.d.mind && !me.mindUlt && me.d.mind.mastery >= 75 && hpr <= 0.4) {
      me.mindUlt = true; me.shieldHits = 2;
      this.push({ side: i, art: me.d.mind.art.name, dmg: 0, move: movesOf(me.d.mind.art).ultimate, tier: 'mind' });
    }
    // 경공 비기: 위기에 다음 공격 하나를 반드시 피한다
    if (me.d.move && !me.stepUlt && me.d.move.mastery >= 75 && hpr <= 0.5) {
      me.stepUlt = true; me.sureEvade = true;
      this.push({ side: i, art: me.d.move.art.name, dmg: 0, move: movesOf(me.d.move.art).ultimate, tier: 'step' });
    }
    return true;
  }

  /** 이 쪽이 지금 쓸 수 있는 공격 초식 (수동 전투 메뉴) */
  options(i: 0 | 1): { slot: 0 | 1; art: ArtData; moves: (MoveInfo & { ready: boolean; hit: number; dmg: number })[] }[] {
    const me = this.S[i], foe = this.S[(1 - i) as 0 | 1];
    return me.d.arts.map((a, si) => ({
      slot: si as 0 | 1, art: a.art,
      moves: moveStats(a.art, a.mastery).map((m) => ({
        ...m,
        ready: m.tier === 'ultimate' ? !me.ultUsed[si] : m.tier === 'finisher' ? !(me.cooldown[m.name] > 0) : true,
        hit: Math.round(m.acc * (1 - foe.d.evade / 100) * 100),
        dmg: Math.round(a.atk * m.power * DMG_SCALE * (1 - foe.d.dr) * (1 - foe.d.dmgTaken) * this.realmMult(me, foe)),
      })),
    }));
  }

  /** 회피·방어 자세의 효과 (화면 표시용) */
  stanceValue(i: 0 | 1, kind: 'evade' | 'defend') {
    const f = this.S[i].f;
    const cap = statCap(f.stage);
    return kind === 'evade' ? Math.min(75, 20 + (f.stats.agi / cap) * 30) : Math.min(75, 35 + (f.stats.con / cap) * 15 + (f.stats.qi / cap) * 15);
  }

  /** 이 쪽이 지금 쓸 수 있는 전설 병기 전용기 (봉인이 풀린 전설 병기가 있고 아직 안 썼으면) */
  signatureOf(i: 0 | 1): Signature | null {
    const me = this.S[i];
    return me.d.legend && !me.sigUsed ? SIGNATURES[me.d.legend.id] ?? null : null;
  }

  /** 천마강림을 쓸 수 있는가 */
  canAvatar(i: 0 | 1) { const me = this.S[i]; return !!me.d.avatar && !me.avatarUsed; }

  /** 천마강림이 끝난다: 강림 전 능력으로 되돌린다 (액션 전투는 화면이 시간으로 부른다) */
  endAvatar(i: 0 | 1) {
    const me = this.S[i];
    me.avatar = 0;
    if (!me.avatarPrev) return;
    me.d = me.avatarPrev;
    me.avatarPrev = null;
    this.push({ side: i, art: '천마강림', dmg: 0, tier: 'avatar', note: 'end' });
  }

  private realmMult(me: Side, foe: Side) {
    const diff = me.f.stage - foe.f.stage;
    return diff > 0 && !foe.d.realmIgnore ? Math.pow(1.02, diff) : 1;
  }

  private hit(i: 0 | 1, power: number, acc: number, artName: string, extra?: string, mv?: { move: string; tier: BattleEvent['tier']; trait?: ArtTrait }): number {
    const S = this.S, rng = this.rng;
    const me = S[i], foe = S[(1 - i) as 0 | 1];
    const legend = me.d.legend?.effect;
    const ignoreEvade = legend?.type === 'double' && legend.ignoreEvade;
    const heavy = mv?.tier === 'finisher' || mv?.tier === 'ultimate' || mv?.tier === 'signature';
    const tr = mv?.trait;
    const sm = mv?.tier === 'signature' ? me.sigMod : null;
    if (tr === 'sure') acc = Math.min(1, acc + 0.08);
    if (tr === 'heavy') acc -= 0.08;
    // 회피 자세는 크게 휘두르는 절초·비기를 더 잘 흘린다
    const evade = (foe.d.evade + (foe.stance === 'evade' ? this.stanceValue((1 - i) as 0 | 1, 'evade') * (heavy ? 1.5 : 1) : 0)) / 100 * (tr === 'sure' ? 0.5 : 1);
    const sure = me.sureHit; // 저스트 회피 반격: 반드시 맞고 방어 자세도 뚫는다
    if (!sure && !sm?.sure && (foe.sureEvade || !rng.chance(acc) || (!ignoreEvade && rng.chance(Math.min(0.85, evade))))) {
      foe.sureEvade = false;
      const step = foe.d.move ? rng.pick(movesOf(foe.d.move.art).moves) : undefined;
      const dodged = foe.stance === 'evade';
      this.push({ side: i, art: artName, dmg: 0, miss: true, note: step ? `${step}(으)로 피함` : dodged ? '몸을 날려 피함' : extra, ...mv });
      if (dodged) foe.stance = null;
      if (foe.d.legend?.effect.type === 'counter' && foe.hp > 0) this.hit((1 - i) as 0 | 1, foe.d.arts[0].atk * 0.6, 1, '귀영 반격');
      // 회피 자세로 피하면 빈틈을 찌른다 (반격은 다시 반격당하지 않는다)
      if (dodged && foe.hp > 0 && mv?.move !== '반격') this.hit((1 - i) as 0 | 1, foe.d.arts[0].atk * (heavy ? 0.9 : 0.5), 1, foe.d.arts[0].art.name, '빈틈', { move: '반격', tier: 'move' });
      return 0;
    }
    let dmg = power * rng.range(0.6, 1.4) * this.realmMult(me, foe) * DMG_SCALE;
    // 천기누설 뒤의 공격과 귀영일살은 반드시 치명 (확률을 굴려 다른 전투의 난수 흐름은 그대로 둔다)
    const forced = !!sm?.crit || (me.critNext > 0 && (mv?.tier === 'move' || mv?.tier === 'finisher' || mv?.tier === 'ultimate'));
    if (forced && !sm) me.critNext--;
    const crit = rng.chance((me.d.crit + (tr === 'keen' ? 10 : 0)) / 100) || forced;
    if (crit) dmg *= (me.d.critDmg - (tr === 'keen' ? 15 : 0)) / 100;
    let dr = foe.d.dr;
    if (legend?.type === 'ignoreDef') dr *= 1 - legend.pct;
    if (tr === 'pierce') dr *= 0.7;
    if (sm?.pierce) dr *= 1 - sm.pierce;
    if (sm?.execute && foe.hp / foe.d.hp <= sm.execute.at) { dmg *= sm.execute.mult; extra = extra ?? '끝장'; }
    if (tr === 'execute' && foe.hp / foe.d.hp <= 0.3) { dmg *= 1.3; extra = extra ?? '절명'; }
    dmg *= (1 - dr) * (1 - foe.d.dmgTaken);
    if (legend?.type === 'ruyi' && rng.chance(0.22)) { dmg *= 1.5; extra = '거대화'; }
    if (legend?.type === 'execute' && foe.hp / foe.d.hp <= 0.3) dmg *= legend.mult;
    if (legend?.type === 'demonsword' && foe.hp / foe.d.hp <= 0.3) dmg *= 1.2;
    if (me.f.constitution === 'berserk' && me.hp / me.d.hp <= 0.35) { dmg *= 1.2; extra = extra ?? '광혈'; }
    const brk = tr === 'breaker' || sm?.breaker ? 0.5 : 1; // 파진: 방어·호신강기를 절반만
    if (foe.stance === 'defend' && !sure) {
      dmg *= 1 - (this.stanceValue((1 - i) as 0 | 1, 'defend') / 100) * brk;
      // 예고된 절초·비기를 받아내면 피해를 절반 더 줄이고, 흐트러진 상대보다 먼저 움직인다
      if (heavy) { dmg *= 1 - 0.5 * brk; foe.gauge += 500 * brk; extra = brk < 1 ? '방어를 깨뜨림' : '받아내고 틈을 봄'; }
      else extra = extra ?? (brk < 1 ? '방어를 깨뜨림' : '막아냄');
    }
    if (foe.shieldHits > 0) { dmg *= 1 - 0.25 * brk; foe.shieldHits--; }
    const fl = foe.d.legend?.effect;
    if (fl?.type === 'parry' && rng.chance(fl.chance)) { dmg *= 0.5; extra = '태청 흘림'; }
    if (foe.ward && foe.ward.hits > 0) {
      dmg *= 1 - foe.ward.cut * brk;
      if (foe.ward.reflect) me.hp -= Math.round(dmg * foe.ward.reflect);
      extra = extra ?? '진갑에 막힘';
      if (--foe.ward.hits <= 0) foe.ward = null;
    }
    dmg = Math.max(1, Math.round(dmg));
    foe.hp -= dmg;
    if (sm?.lifesteal && me.hp > 0) me.hp = Math.min(me.d.hp, me.hp + dmg * sm.lifesteal);
    if (sm?.burn) foe.burn = Math.min(3, foe.burn + sm.burn);
    if (sm?.delay) { foe.gauge -= sm.delay; extra = extra ?? (sm.delay >= 1000 ? '마비' : '굳음'); }
    if (fl?.type === 'reflect') me.hp -= Math.round(dmg * fl.pct);
    if (legend?.type === 'lifesteal') {
      me.hp = Math.min(me.d.hp, me.hp + dmg * legend.pct);
      if (rng.chance(legend.roarChance)) { foe.gauge -= 300; extra = '용음'; }
    }
    if (legend?.type === 'paralyze' && rng.chance(legend.chance)) { foe.gauge = 0; extra = '마비'; }
    if (legend?.type === 'burn') foe.burn = Math.min(3, foe.burn + 1);
    if (tr === 'drain' && me.hp > 0) me.hp = Math.min(me.d.hp, me.hp + dmg * 0.08);
    if (tr === 'bleed' && foe.bleed < 2 && rng.chance(0.2)) { foe.bleed = 2; extra = extra ?? '출혈'; }
    if (tr === 'stagger' && rng.chance(0.2)) { foe.gauge -= 250; extra = extra ?? '진탕'; }
    if (me.f.constitution === 'myriad_poison' && !poisonImmune(foe.f) && foe.poison < 2 && rng.chance(0.15)) { foe.poison = 2; extra = extra ?? '독기 침투'; }
    this.push({ side: i, art: artName, dmg, crit, note: extra, ...mv });
    return dmg;
  }

  /** 행동 실행. 끝나면 다음 초식을 미리 정해 둔다 (예고) */
  /** mult: 공격 위력 배율 (액션 저스트 회피 반격 등). 기본 1 */
  act(i: 0 | 1, a: Action, allout = false, mult = 1) {
    const me = this.S[i];
    if (me.f.constitution === 'nine_yang' && me.hp > 0 && me.hp < me.d.hp) me.hp = Math.min(me.d.hp, me.hp + Math.round(me.d.hp * 0.015)); // 구양신체: 내 차례마다 1.5% 회복
    if (me.d.mind?.art.trait === 'regen' && me.hp > 0 && me.hp < me.d.hp) me.hp = Math.min(me.d.hp, me.hp + Math.round(me.d.hp * 0.008)); // 생생 심법
    this.S[i].stance = null; // 다른 행동을 하면 자세가 풀린다
    this.doAct(i, a, allout, mult);
    this.S[i].sureHit = false;
    this.S[(1 - i) as 0 | 1].stance = null; // 상대의 자세는 내 행동 하나를 받아내면 끝난다
    this.intent[i] = this.planMove(i, 0);
  }

  private doAct(i: 0 | 1, a: Action, allout: boolean, mult = 1) {
    const me = this.S[i], foe = this.S[(1 - i) as 0 | 1];
    if (a.type === 'evade' || a.type === 'defend') {
      me.stance = a.type;
      // 자세는 차례의 절반만 쓰지만, 상대의 수를 받아낼 때까지는 기다린다 (행동 게이지 흔들림 ±10%를 감안해 넉넉히)
      const foeNeed = (1000 - foe.gauge) / foe.d.speed;
      me.gauge = Math.min(STANCE_GAUGE, 1000 - foeNeed * me.d.speed * 1.25 - 1);
      this.push({ side: i, art: a.type === 'evade' ? '회피 자세' : '방어 자세', dmg: 0, tier: 'stance', note: `${Math.round(this.stanceValue(i, a.type))}%` });
      return;
    }
    if (a.type === 'signature') { this.doSignature(i); return; }
    if (a.type === 'avatar') {
      if (!this.canAvatar(i)) return;
      const k = AVATAR.atk(me.d.avatar!.mastery);
      me.avatarUsed = true;
      me.avatar = AVATAR.turns + 1; // 이번 차례 뒤로 내 차례 AVATAR.turns번
      me.avatarPrev = me.d;
      me.d = { ...me.d, speed: me.d.speed * AVATAR.speed, dmgTaken: Math.min(0.45, me.d.dmgTaken + AVATAR.guard), arts: me.d.arts.map((x) => ({ ...x, atk: x.atk * k })) };
      me.gauge = 300; // 마기를 받아들이는 데 차례의 일부만 쓴다
      this.push({ side: i, art: '천마강림', dmg: 0, move: '천마강림', tier: 'avatar', note: 'start' });
      return;
    }
    if (a.type === 'recover') {
      me.recovers++;
      const heal = Math.round(me.d.hp * 0.12 * (me.f.constitution === 'antidote' ? 1.5 : me.f.constitution === 'berserk' ? 0.5 : 1));
      me.hp = Math.min(me.d.hp, me.hp + heal);
      this.push({ side: i, art: '운기조식', dmg: -heal, note: 'heal' });
      return;
    }
    if (a.type === 'item') {
      if (!(me.items[a.id] > 0)) return;
      me.items[a.id]--;
      if (i === 0) this.itemsUsed[a.id] = (this.itemsUsed[a.id] ?? 0) + 1;
      const name = BATTLE_ITEMS[a.id]?.name ?? a.id;
      if (a.id === 'salve' || a.id === 'qipill') {
        const heal = Math.round(me.d.hp * (a.id === 'salve' ? 0.25 : 0.15));
        me.hp = Math.min(me.d.hp, me.hp + heal);
        if (a.id === 'qipill') me.shieldHits = Math.max(me.shieldHits, 2);
        this.push({ side: i, art: name, dmg: -heal, tier: 'item', note: 'heal' });
      } else if (a.id === 'dart') {
        this.hit(i, me.f.stats.agi * 0.9, 0.9, name, undefined, { move: '비표 투척', tier: 'item' });
      } else if (a.id === 'poison') {
        if (poisonImmune(foe.f)) this.push({ side: i, art: name, dmg: 0, miss: true, tier: 'item', note: '독이 통하지 않는다' });
        else if (this.rng.chance(0.85 * (1 - foe.d.evade / 100))) { foe.poison = 3; this.push({ side: i, art: name, dmg: 0, tier: 'item', note: '독이 퍼졌다' }); }
        else this.push({ side: i, art: name, dmg: 0, miss: true, tier: 'item' });
      }
      return;
    }
    const slot = me.d.arts[a.slot] ?? me.d.arts[0];
    const m = a.move;
    if (m.tier === 'ultimate') me.ultUsed[a.slot] = true;
    if (m.tier === 'finisher') me.cooldown[m.name] = 2;
    if (m.tier === 'move') me.moveIdx[a.slot]++;
    const focus = a.focus ?? 0;
    let power = slot.atk * m.power * (allout ? 1.25 : 1) * [1, 1.06, 1.15][focus] * mult;
    const acc = Math.min(1, m.acc + [0, 0.06, 0.15][focus]);
    const trait = slot.art.trait;
    this.hit(i, power, acc, slot.art.name, allout ? '전력' : focus === 2 ? '기세 완벽' : focus === 1 ? '기세' : undefined, { move: m.name, tier: m.tier, trait });
    if (trait === 'combo' && foe.hp > 0 && me.hp > 0 && this.rng.chance(0.18)) {
      const ms = moveStats(slot.art, slot.mastery).filter((x) => x.tier === 'move');
      const nm = ms[me.moveIdx[a.slot]++ % ms.length];
      this.hit(i, slot.atk * 0.4, 1, slot.art.name, '연환', { move: nm.name, tier: 'move' });
    }
    const l = me.d.legend?.effect;
    if (l?.type === 'double' && foe.hp > 0 && this.rng.chance(l.chance)) {
      const ms = moveStats(slot.art, slot.mastery).filter((x) => x.tier === 'move');
      const nm = ms[me.moveIdx[a.slot]++ % ms.length];
      power = slot.atk * l.power;
      this.hit(i, power, 1, slot.art.name, '연격', { move: nm.name, tier: 'move' });
    }
  }

  /** 전설 병기 전용기 */
  private doSignature(i: 0 | 1) {
    const me = this.S[i], foe = this.S[(1 - i) as 0 | 1];
    const sig = this.signatureOf(i);
    if (!sig) return;
    me.sigUsed = true;
    const name = me.d.legend!.name;
    let heal = 0;
    if (sig.heal) { heal = Math.round(me.d.hp * sig.heal); me.hp = Math.min(me.d.hp, me.hp + heal); }
    if (sig.ward) me.ward = { ...sig.ward };
    if (sig.critNext) me.critNext = sig.critNext;
    if (!sig.power) { this.push({ side: i, art: name, dmg: -heal, move: sig.name, tier: 'signature', note: sig.ward ? '진갑' : 'heal' }); return; }
    const slot = me.d.arts[0];
    const power = slot.atk * sig.power * (me.d.legend!.id === 'heavendemon' && slot.art.id === CHEONMA_SWORD ? 1.15 : 1);
    me.sigMod = sig;
    for (let h = 0; h < (sig.hits ?? 1) && foe.hp > 0; h++) this.hit(i, power, sig.acc, name, h ? '연격' : undefined, { move: sig.name, tier: 'signature' });
    me.sigMod = null;
  }

  /** 액션 다대일에서 한 번 휘둘러 곁의 적까지 베는 몫: 초식 위력 × mult. 초식 순서·쿨다운은 건드리지 않는다 */
  strike(i: 0 | 1, slot: 0 | 1, m: MoveInfo, mult: number): number {
    const me = this.S[i];
    const a = me.d.arts[slot] ?? me.d.arts[0];
    if (this.done) return 0;
    return this.hit(i, a.atk * m.power * mult, m.acc, a.art.name, '휩쓸기', { move: m.name, tier: m.tier, trait: a.art.trait });
  }

  /** 액션 전투에서 경공으로 치는 한 수 (천마군림보의 발걸음 등): 장착한 경공의 위력 × mult */
  stepHit(i: 0 | 1, mult: number): number {
    const me = this.S[i];
    if (!me.d.move || this.done) return 0;
    const { art, mastery } = me.d.move;
    const s = me.f.stats;
    const power = art.power * masteryFactor(mastery) * (s[art.main] * 0.8 + s[art.sub] * 0.2) * mult;
    return this.hit(i, power, 0.9, art.name, undefined, { move: this.rng.pick(movesOf(art).moves), tier: 'step' });
  }

  /** 자동 전투 판단: 조건 명령 → 비기·절초·초식 순 */
  auto(i: 0 | 1): { action: Action; allout: boolean } {
    const me = this.S[i], foe = this.S[(1 - i) as 0 | 1], rng = this.rng;
    let act: Condition['act'] | null = null;
    me.conds.forEach((c, ci) => {
      if (act) return;
      const ok = c.when === 'start' ? true : c.when === 'hp30' ? me.hp / me.d.hp <= 0.3 : c.when === 'hp50' ? me.hp / me.d.hp <= 0.5 : foe.hp / foe.d.hp <= 0.3;
      if (!ok) return;
      if (c.act === 'recover' && me.recovers >= 2) return;
      if (c.act === 'recover' && me.fired.has(ci) && c.when === 'start') return;
      act = c.act;
      me.fired.add(ci);
    });
    if (act === 'guard') return { action: { type: 'defend' }, allout: false };
    if (act === 'recover') return { action: { type: 'recover' }, allout: false };
    // NPC는 위기에 아이템을 쓴다 (플레이어 자동 전투는 아이템을 아끼므로 쓰지 않는다)
    if (i === 1 && me.hp / me.d.hp <= 0.35) {
      const id = me.items.salve > 0 ? 'salve' : me.items.qipill > 0 ? 'qipill' : null;
      if (id && rng.chance(0.8)) return { action: { type: 'item', id }, allout: false };
    }
    // 상대의 큰 수를 읽으면 자세로 받는다. 경지가 높고 경계가 날카로울수록 잘 읽는다 (추정치)
    const foeNext = this.intent[(1 - i) as 0 | 1]?.move;
    if (foeNext && foeNext.tier !== 'move' && !act && rng.chance(Math.min(0.6, 0.1 + realmIndex(me.f.stage) * 0.05 + me.f.special.alert / 1000))) {
      return { action: { type: foeNext.tier === 'ultimate' ? 'evade' : 'defend' }, allout: false };
    }
    // 천마강림: 싸움이 무르익거나 밀리면 받아들인다. 전용기: 끝낼 때나 위기에 (방어형은 위기에만). 추정치
    if (this.canAvatar(i) && (me.hp / me.d.hp <= 0.8 || foe.hp / foe.d.hp <= 0.75 || rng.chance(0.3))) return { action: { type: 'avatar' }, allout: false };
    const sig = this.signatureOf(i);
    if (sig && (sig.power ? (foe.hp / foe.d.hp <= 0.6 || me.hp / me.d.hp <= 0.4) && rng.chance(0.6) : me.hp / me.d.hp <= 0.45)) return { action: { type: 'signature' }, allout: false };
    const si: 0 | 1 = act === 'slot2' && me.d.arts[1] ? 1 : 0;
    const planned = this.intent[i];
    const move = planned && planned.slot === si && this.usable(i, si, planned.move) ? planned.move : this.planMove(i, si, false).move;
    return { action: { type: 'attack', slot: si, move }, allout: act === 'allout' };
  }

  private usable(i: 0 | 1, si: 0 | 1, m: MoveInfo) {
    const me = this.S[i];
    return m.tier === 'ultimate' ? !me.ultUsed[si] : m.tier === 'finisher' ? !(me.cooldown[m.name] > 0) : true;
  }

  /** 다음 공격 초식 고르기: 비기 → 절초 → 초식 차례 */
  planMove(i: 0 | 1, si: 0 | 1, ahead = true): Intent {
    const me = this.S[i], foe = this.S[(1 - i) as 0 | 1], rng = this.rng;
    const slot = me.d.arts[si] ?? me.d.arts[0];
    const ms = moveStats(slot.art, slot.mastery);
    const ult = ms.find((m) => m.tier === 'ultimate')!;
    // 미리 정할 때(ahead)는 내 차례가 오며 쿨다운이 1 줄어드는 것을 감안한다
    const fins = ms.filter((m) => m.tier === 'finisher' && !(me.cooldown[m.name] > (ahead ? 1 : 0)));
    const normals = ms.filter((m) => m.tier === 'move');
    let move: MoveInfo;
    if (!me.ultUsed[si] && (foe.hp / foe.d.hp <= 0.6 || me.hp / me.d.hp <= 0.4) && rng.chance(0.5)) move = ult;
    else if (fins.length && rng.chance(0.12 + slot.mastery / 1000)) move = rng.pick(fins);
    else move = normals[me.moveIdx[si] % normals.length];
    return { slot: si, move };
  }

  /** 끝날 때까지 자동으로 */
  runAuto() {
    while (!this.done) {
      const i = this.next();
      if (i === null) break;
      const { action, allout } = this.auto(i);
      this.act(i, action, allout);
    }
    return this.result();
  }
}

/** 자동 전투. a가 0번, b가 1번 */
export function battle(a: Fighter, b: Fighter, rng: Rng, opts: { log?: boolean; maxActions?: number } = {}): BattleResult {
  return new Battle(a, b, rng, opts).runAuto();
}

/** 예상 승률 (몬테카를로) */
export function winRate(a: Fighter, b: Fighter, n = 200, seed = 12345): number {
  const rng = new Rng(seed);
  let w = 0;
  for (let i = 0; i < n; i++) if (battle(a, b, rng, { log: false }).winner === 0) w++;
  return w / n;
}

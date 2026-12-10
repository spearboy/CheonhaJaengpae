// 기획서 '세부 결정 사항 > 전투 계산', '병기' 탭
import { GRADE_MULT, LEGEND, WEAPON_TYPES, type Legend } from '../data/weapons';
import { Rng } from './rng';
import { ART, MIND_LIFE, masteryFactor, tierOf } from './rules';
import type { ArtData, Condition, Fighter, KnownArt, Nature } from './types';

/** 피해 배율. 한 단계 위 33%, 한 경지 위 10%, 두 경지 위 1% 미만이 나오도록 combat.test.ts로 맞춤 */
export const DMG_SCALE = 1.4;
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
  arts: { art: ArtData; atk: number }[]; // 공격 슬롯 1, 2
  legend: Legend | null; // 봉인되지 않은 전설
  realmIgnore: boolean;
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
    return { art, atk };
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

  const dr = Math.min(0.75, (s.con * 0.3 + s.qi * 0.7) / (s.con * 0.3 + s.qi * 0.7 + 500));
  return {
    hp, speed: Math.max(1, speed), dr,
    crit: Math.min(60, Math.max(5, crit)), critDmg: Math.min(300, Math.max(120, critDmg)), evade: Math.min(40, Math.max(0, evade)),
    dmgTaken: Math.min(0.3, dmgTaken), arts, legend, realmIgnore: legend?.effect.type === 'ignoreRealm',
  };
}

export interface BattleEvent {
  side: 0 | 1;
  art: string;
  dmg: number;
  crit?: boolean;
  miss?: boolean;
  note?: string;
  hp: [number, number];
}

export interface BattleResult {
  winner: 0 | 1;
  events: BattleEvent[];
  maxHp: [number, number];
  hpLeft: [number, number];
  turns: number;
}

interface Side {
  f: Fighter;
  d: Derived;
  hp: number;
  gauge: number;
  guard: boolean;
  recovers: number;
  burn: number;
  conds: Condition[];
  fired: Set<number>;
}

/** 자동 전투. a가 0번, b가 1번 */
export function battle(a: Fighter, b: Fighter, rng: Rng, opts: { log?: boolean; maxActions?: number } = {}): BattleResult {
  const mk = (f: Fighter, foe: Fighter): Side => {
    const d = derive(f, foe);
    return { f, d, hp: d.hp, gauge: rng.range(0, 500), guard: false, recovers: 0, burn: 0, conds: f.loadout.conds.slice(0, 3), fired: new Set() };
  };
  const S: [Side, Side] = [mk(a, b), mk(b, a)];
  const maxHp: [number, number] = [S[0].d.hp, S[1].d.hp];
  const events: BattleEvent[] = [];
  const log = opts.log !== false;
  const maxActions = opts.maxActions ?? 300;
  let actions = 0;

  const realmMult = (me: Side, foe: Side) => {
    const diff = me.f.stage - foe.f.stage;
    if (diff > 0 && !foe.d.realmIgnore) return Math.pow(1.02, diff);
    return 1;
  };

  const hit = (i: 0 | 1, power: number, artName: string, extra?: string): number => {
    const me = S[i], foe = S[(1 - i) as 0 | 1];
    const legend = me.d.legend?.effect;
    const ignoreEvade = legend?.type === 'double' && legend.ignoreEvade;
    if (!ignoreEvade && rng.chance(foe.d.evade / 100)) {
      if (log) events.push({ side: i, art: artName, dmg: 0, miss: true, hp: [S[0].hp, S[1].hp], note: extra });
      const fl = foe.d.legend?.effect;
      if (fl?.type === 'counter' && foe.hp > 0) {
        const c = hit((1 - i) as 0 | 1, 0.6, '귀영 반격');
        void c;
      }
      return 0;
    }
    let dmg = power * rng.range(0.6, 1.4) * realmMult(me, foe) * DMG_SCALE;
    const crit = rng.chance(me.d.crit / 100);
    if (crit) dmg *= me.d.critDmg / 100;
    let dr = foe.d.dr;
    if (legend?.type === 'ignoreDef') dr *= 1 - legend.pct;
    dmg *= (1 - dr) * (1 - foe.d.dmgTaken);
    if (legend?.type === 'ruyi' && rng.chance(0.22)) { dmg *= 1.5; extra = '거대화'; }
    if (legend?.type === 'execute' && foe.hp / foe.d.hp <= 0.3) dmg *= legend.mult;
    if (legend?.type === 'demonsword' && me.d.arts.length && foe.hp / foe.d.hp <= 0.3) dmg *= 1.2;
    if (foe.guard) { dmg *= 0.5; foe.guard = false; }
    const fl = foe.d.legend?.effect;
    if (fl?.type === 'parry' && rng.chance(fl.chance)) { dmg *= 0.5; extra = '태청 흘림'; }
    dmg = Math.max(1, Math.round(dmg));
    foe.hp -= dmg;
    if (fl?.type === 'reflect') me.hp -= Math.round(dmg * fl.pct);
    if (legend?.type === 'lifesteal') {
      me.hp = Math.min(me.d.hp, me.hp + dmg * legend.pct);
      if (rng.chance(legend.roarChance)) { foe.gauge -= 300; extra = '용음'; }
    }
    if (legend?.type === 'paralyze' && rng.chance(legend.chance)) { foe.gauge = 0; extra = '마비'; }
    if (legend?.type === 'burn') foe.burn = Math.min(3, foe.burn + 1);
    if (log) events.push({ side: i, art: artName, dmg, crit, hp: [Math.max(0, S[0].hp), Math.max(0, S[1].hp)], note: extra });
    return dmg;
  };

  while (S[0].hp > 0 && S[1].hp > 0 && actions < maxActions) {
    // 행동 게이지: 먼저 1000에 닿는 쪽이 움직인다
    const need = S.map((s) => (1000 - s.gauge) / s.d.speed);
    const i = (need[0] === need[1] ? (rng.chance(0.5) ? 0 : 1) : need[0] < need[1] ? 0 : 1) as 0 | 1;
    const t = Math.max(0, need[i]);
    S.forEach((s) => (s.gauge += s.d.speed * t * rng.range(0.9, 1.1)));
    S[i].gauge = 0;
    actions++;
    const me = S[i], foe = S[(1 - i) as 0 | 1];

    if (me.burn > 0) {
      const burnDmg = Math.round(foe.d.arts[0].atk * 0.06 * me.burn * DMG_SCALE * 2);
      me.hp -= burnDmg;
      if (log) events.push({ side: (1 - i) as 0 | 1, art: '주작의 불꽃', dmg: burnDmg, hp: [Math.max(0, S[0].hp), Math.max(0, S[1].hp)] });
      if (me.hp <= 0) break;
    }

    // 조건 명령 (위에서부터 먼저 맞는 것 하나)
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

    if (act === 'guard') { me.guard = true; if (log) events.push({ side: i, art: '방어 자세', dmg: 0, hp: [S[0].hp, S[1].hp], note: 'guard' }); continue; }
    if (act === 'recover') {
      me.recovers++;
      const heal = Math.round(me.d.hp * 0.12);
      me.hp = Math.min(me.d.hp, me.hp + heal);
      if (log) events.push({ side: i, art: '운기조식', dmg: -heal, hp: [S[0].hp, S[1].hp], note: 'heal' });
      continue;
    }
    const slot = act === 'slot2' && me.d.arts[1] ? me.d.arts[1] : me.d.arts[0];
    let power = slot.atk * (act === 'allout' ? 1.25 : 1);
    if (act === 'allout') me.guard = false;
    hit(i, power, slot.art.name, act === 'allout' ? '전력' : undefined);
    const l = me.d.legend?.effect;
    if (l?.type === 'double' && foe.hp > 0 && rng.chance(l.chance)) { power = slot.atk * l.power; hit(i, power, slot.art.name, '연격'); }
  }

  let winner: 0 | 1;
  if (S[0].hp <= 0 && S[1].hp <= 0) winner = S[0].hp >= S[1].hp ? 0 : 1;
  else if (S[1].hp <= 0) winner = 0;
  else if (S[0].hp <= 0) winner = 1;
  else winner = S[0].hp / maxHp[0] >= S[1].hp / maxHp[1] ? 0 : 1;
  return { winner, events, maxHp, hpLeft: [Math.max(0, S[0].hp), Math.max(0, S[1].hp)], turns: actions };
}

/** 예상 승률 (몬테카를로) */
export function winRate(a: Fighter, b: Fighter, n = 200, seed = 12345): number {
  const rng = new Rng(seed);
  let w = 0;
  for (let i = 0; i < n; i++) if (battle(a, b, rng, { log: false }).winner === 0) w++;
  return w / n;
}

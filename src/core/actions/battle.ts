import { Battle, BATTLE_ITEMS, type BattleResult } from '../combat';
import { makePerson } from '../people';
import { ART, MISC_ARTS, SECT, masteryCap } from '../rules';
import { chronicle, curMonth, notify, withWorldRng } from '../state';
import { type ArtData, type Fighter, type GameState, type Person, type Player } from '../types';
import { age, applyTags } from './common';

// ───────── 전투 공통 ─────────
export interface FightOutcome {
  result: BattleResult;
  enemy: Person;
  won: boolean;
  died: boolean;
  text: string;
}

export function makeEnemy(s: GameState, stage: number, sectId: string | null, family?: ArtData['family'], role: Person['role'] = 'wanderer'): Person {
  return withWorldRng(s, (r) => {
    const e = makePerson(r, `x${s.world.nextId++}`, { stage, sectId, role, age: r.int(20, 55), month: curMonth(s) });
    if (!sectId && family) {
      const art = MISC_ARTS.find((a) => a.family === family);
      if (art) { e.arts[0] = { artId: art.id, mastery: e.arts[0].mastery }; e.loadout.attack[0] = art.id; }
    }
    return e;
  });
}

/** 플레이어 vs 적. 패배하면 중상과 기절(1~6개월), 생사결이면 사망 */
/** 수동 전투로 이미 치른 결과. 화면이 withPreset으로 넘긴다 */
let presets: BattleResult[] = [];
/** 화면에서 직접 싸운 결과를 차례로 쓰게 한다 (연전이면 여러 개) */
export function withPreset<T>(result: BattleResult | BattleResult[], fn: () => T): T {
  presets = Array.isArray(result) ? [...result] : [result];
  try { return fn(); } finally { presets = []; }
}
export const battleItems = (p: Player) => Object.fromEntries(p.items.filter((i) => BATTLE_ITEMS[i.id] && i.count > 0).map((i) => [i.id, i.count]));
/** 화면에서 수동 전투를 시작할 때 쓰는 전투 객체 */
export function startBattle(s: GameState, enemy: Person, self?: Fighter, hp0?: number) {
  return withWorldRng(s, (r) => new Battle(self ?? s.player, enemy, r, { items: battleItems(s.player), hp0 }));
}
/** 연전에서 이긴 뒤 다음 판 체력: 남은 체력 + 최대 체력의 10% */
export const TOURNEY_HEAL = 0.1;
export const nextRoundHp = (r: BattleResult) => Math.min(r.maxHp[0], r.hpLeft[0] + r.maxHp[0] * TOURNEY_HEAL);

export function fight(s: GameState, enemy: Person, opts: { lethal?: boolean; duel?: boolean; label?: string; hp0?: number } = {}): FightOutcome {
  const p = s.player;
  const result = presets.shift() ?? withWorldRng(s, (r) => new Battle(p, enemy, r, { items: battleItems(p), hp0: opts.hp0 }).runAuto());
  for (const [id, n] of Object.entries(result.itemsUsed)) { const it = p.items.find((x) => x.id === id); if (it) it.count = Math.max(0, it.count - n); }
  p.items = p.items.filter((x) => x.count > 0);
  if (result.itemsUsed.poison) applyTags(s, { poison: result.itemsUsed.poison });
  const won = result.winner === 0;
  let died = false;
  let text: string;
  const usedArt = p.loadout.attack[0];
  if (won) {
    p.wins++; p.combatsWon++;
    enemy.losses++;
    // 실전 승리로 숙련도가 조금 오른다
    for (const id of [usedArt, p.loadout.mind, p.loadout.move]) {
      const k = p.arts.find((a) => a.artId === id);
      if (k) k.mastery = Math.min(masteryCap(ART[k.artId], p.stage), k.mastery + 0.8);
    }
    text = `${enemy.name}을(를) 꺾었다.`;
  } else {
    p.losses++; enemy.wins++;
    if (opts.lethal) {
      died = true;
      text = `${enemy.name}에게 패해 목숨을 잃었다.`;
    } else {
      const months = withWorldRng(s, (r) => r.int(1, 6));
      p.injuryUntil = curMonth(s) + months;
      text = `${enemy.name}에게 패해 중상을 입고 기절했다. 회복에 ${months}개월이 걸린다.`;
    }
  }
  return { result, enemy, won, died, text };
}

export function killPlayer(s: GameState, cause: string, violent: boolean) {
  const p = s.player;
  p.alive = false;
  p.deathMonth = curMonth(s);
  p.deathCause = cause;
  const e = violent ? 'violent' : 'natural';
  if (!p.endings.includes(e)) p.endings.push(e);
  notify(s, violent ? '비명횡사' : '천수', `${p.name}이(가) ${cause} 향년 ${age(s)}세. 명예의 전당에 기록을 남길 수 있다.`, 'bad', true);
  chronicle(s, `${p.name}이(가) 세상을 떠났다. ${cause}`, true, true);
}

/** 그 문파의 최강자 (살아 있는 인물 중 가장 높은 경지) */
export function strongestOf(s: GameState, sectId: string): Person | null {
  const ps = Object.values(s.world.people).filter((x) => x.alive && x.sectId === sectId && x.role !== 'guardian');
  return ps.sort((a, b) => b.stage - a.stage)[0] ?? null;
}

export function recordStrongest(s: GameState, sectId: string, enemy: Person) {
  const top = strongestOf(s, sectId);
  if (top && top.id === enemy.id && !s.player.beatStrongest.includes(sectId)) {
    s.player.beatStrongest.push(sectId);
    notify(s, '최강자 격파', `${SECT[sectId].name}의 최강자 ${enemy.name}을(를) 꺾었다. (${s.player.beatStrongest.length}/${Object.values(s.world.sects).filter((x) => !x.destroyed).length})`, 'good');
  }
}

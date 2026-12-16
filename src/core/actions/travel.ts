import { REGION, REGIONS, WINTER_REGIONS, isWaterway } from '../../data/world';
import { ART, tierOf } from '../rules';
import { curMonth, notify } from '../state';
import { type GameState, type Player } from '../types';
import { block } from './common';
import { markGuide } from '../guide';

// ───────── 이동 ─────────
export function travelSpeed(p: Player, from: string, to: string, month: number) {
  let mult = 1.0;
  const moves = p.arts.map((k) => ART[k.artId]).filter((a) => a?.family === 'movement');
  const best = moves.reduce((m, a) => Math.min(m, tierOf(a) === 'secret' ? 0.6 : a.grade === 'core' ? 0.8 : 0.9), 1);
  mult *= best;
  if (isWaterway(from, to)) mult *= 0.6;
  if ((month % 12 >= 10 || month % 12 <= 1) && (WINTER_REGIONS.has(from) || WINTER_REGIONS.has(to))) mult *= 1.5;
  return mult;
}

export function route(p: Player, from: string, to: string, month: number): { path: string[]; days: number } | null {
  const dist: Record<string, number> = { [from]: 0 };
  const prev: Record<string, string> = {};
  const todo = new Set(REGIONS.map((r) => r.id));
  while (todo.size) {
    let u: string | null = null;
    for (const id of todo) if (dist[id] !== undefined && (u === null || dist[id] < dist[u])) u = id;
    if (u === null) break;
    todo.delete(u);
    if (u === to) break;
    for (const [v, d] of Object.entries(REGION[u].links)) {
      const nd = dist[u] + d * travelSpeed(p, u, v, month);
      if (dist[v] === undefined || nd < dist[v]) { dist[v] = nd; prev[v] = u; }
    }
  }
  if (dist[to] === undefined) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev[path[0]]);
  return { path, days: Math.max(1, Math.round(dist[to])) };
}

export function travel(s: GameState, to: string): string | null {
  const b = block(s); if (b) return b;
  const p = s.player;
  if (to === p.regionId) return '이미 여기에 있다';
  const r = route(p, p.regionId, to, curMonth(s));
  if (!r) return '갈 길이 없다';
  markGuide(s, 'travel');
  p.travel = { to, arriveDay: s.world.day + r.days, path: r.path, fromDay: s.world.day };
  notify(s, '출발', `${REGION[to].name}(으)로 떠났다. 약 ${r.days}일 걸린다.`, 'info');
  return null;
}

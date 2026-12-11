import { Rng } from './rng';
import { monthOf } from './rules';
import type { GameState, Notice } from './types';

let noticeSeq = 1;
export function notify(s: GameState, title: string, body: string, kind: Notice['kind'] = 'info', pause = false) {
  s.notices.push({ id: noticeSeq++, title, body, kind, pause });
  if (pause) s.settings.paused = true;
  s.log.unshift({ month: monthOf(s.world.day), text: `${title} — ${body}` });
  if (s.log.length > 300) s.log.length = 300;
}

export function chronicle(s: GameState, text: string, major = false, player = false) {
  s.world.chronicle.unshift({ month: monthOf(s.world.day), text, major, player });
  if (s.world.chronicle.length > 600) s.world.chronicle.length = 600;
}

/** 상태 안의 시드 난수를 쓴다 */
export function rngOf(s: GameState) {
  return new Rng(s.world.rng);
}
export function withWorldRng<T>(s: GameState, fn: (r: Rng) => T): T {
  const r = new Rng(s.world.rng);
  const out = fn(r);
  s.world.rng = r.state;
  return out;
}

export const curMonth = (s: GameState) => monthOf(s.world.day);

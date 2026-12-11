// 화면 상태: 게임 상태 객체를 직접 바꾸고 버전을 올려 다시 그린다
import { useSyncExternalStore } from 'react';
import { saveGame } from '../core/meta';
import { skipUntil } from '../core/sim';
import type { GameState } from '../core/types';

let game: GameState | null = null;
let version = 0;
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

import type { BattleRequest } from './BattleView';

export const ui = {
  userPaused: false,
  battle: null as BattleRequest | null,
  modal: null as null | { title: string; body: string[]; kind?: string },
};

/** 전투 화면을 띄운다. 전투가 끝나면 onDone이 결과를 받는다 */
export function openBattle(req: BattleRequest) {
  ui.battle = { ...req, onDone: (r) => { ui.battle = null; req.onDone(r); emit(); } };
  emit();
}
export function showResult(title: string, body: string[], kind?: string) {
  ui.modal = { title, body, kind };
  emit();
}
export function closeResult() { ui.modal = null; emit(); }

function emit() {
  version++;
  listeners.forEach((l) => l());
}

export function setGame(g: GameState | null) {
  if (g !== game) { saveStatus.failed = false; saveStatus.message = ''; }
  game = g;
  emit();
}
export const getGame = () => game;

export function useGame(): GameState | null {
  useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => version);
  return game;
}
/** 버전만 구독 (자식 컴포넌트가 다시 그려지게) */
export const useVersion = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => version);

/** 게임 상태를 바꾸는 모든 행동은 이걸 거친다. 결과가 문자열이면 실패 사유 */
export function act<T>(fn: (s: GameState) => T): T {
  if (!game) throw new Error('게임이 없다');
  const r = fn(game);
  emit();
  scheduleSave();
  return r;
}

export function refresh() { emit(); }

/** 조건이 맞을 때까지 시간을 한 번에 넘긴다. 중요한 알림이 뜨면 거기서 멈춘다 */
export function fastForward(done: (s: GameState) => boolean, maxDays: number) {
  if (!game) return;
  ui.userPaused = false;
  const n = act((s) => skipUntil(s, done, maxDays));
  const stopped = !done(game) && game.notices.some((x) => x.pause);
  toast(n ? `${n}일이 흘렀다${stopped ? ' — 일이 생겨 멈췄다' : ''}` : '넘길 시간이 없다', 'info');
  if (game.settings.autosave !== false) void saveNow();
}

export function scheduleSave(delay = 1500) {
  if (game?.settings.autosave === false) return; // 자동 저장을 끄면 수동 저장만
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; void saveNow(); }, delay);
}

/** 저장 실패 상태. 실패가 이어지는 동안 토스트는 한 번만 띄우고, 화면에는 계속 표시한다 */
export const saveStatus = { failed: false, message: '' };

export function saveErrorText(e: unknown): string {
  const name = (e as { name?: string } | null)?.name;
  if (name === 'QuotaExceededError') return '브라우저 저장 공간이 부족하다';
  if (name === 'InvalidStateError' || name === 'SecurityError' || name === 'UnknownError') return '이 브라우저(사생활 보호 모드 등)에서 저장소를 쓸 수 없다';
  return (e as Error | null)?.message || String(e);
}

/** 지금 저장한다. 실패해도 던지지 않고 false를 돌려주며, 플레이어에게 알린다. announce면 (직접 누른 저장) 결과를 늘 토스트로 */
export async function saveNow(announce = false): Promise<boolean> {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (!game) return true;
  try {
    await saveGame(game);
    if (saveStatus.failed) { saveStatus.failed = false; saveStatus.message = ''; if (!announce) toast('다시 저장되었다', 'good'); }
    if (announce) toast('저장했다', 'good');
    return true;
  } catch (e) {
    console.error('저장 실패', e);
    const first = !saveStatus.failed;
    saveStatus.failed = true;
    saveStatus.message = saveErrorText(e);
    if (first || announce) toast(`저장하지 못했다: ${saveStatus.message}. 설정에서 파일로 내보내 두자`, 'bad');
    else emit();
    return false;
  }
}

let toastSeq = 0;
export interface Toast { id: number; text: string; kind: 'info' | 'good' | 'bad' | 'warn' }
export const toasts: Toast[] = [];
export function toast(text: string, kind: Toast['kind'] = 'info') {
  const t = { id: ++toastSeq, text, kind };
  toasts.push(t);
  emit();
  setTimeout(() => { const i = toasts.indexOf(t); if (i >= 0) toasts.splice(i, 1); emit(); }, 3500);
}
/** 실패 사유를 토스트로 */
export function tryAct(fn: (s: GameState) => string | null | void, okText?: string) {
  const r = act(fn);
  if (typeof r === 'string') toast(r, 'warn');
  else { if (okText) toast(okText, 'good'); skipBusy(); }
  return r;
}

/** 의뢰·전수·비무처럼 몸이 묶이는 일을 했으면 그 기간을 바로 넘긴다 */
export function skipBusy() {
  const g = game;
  if (!g || g.player.travel || g.player.seclusion || g.world.day >= g.player.busyUntilDay) return;
  fastForward((s) => s.world.day >= s.player.busyUntilDay, g.player.busyUntilDay - g.world.day);
}

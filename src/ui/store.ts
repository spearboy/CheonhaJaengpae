// 화면 상태: 게임 상태 객체를 직접 바꾸고 버전을 올려 다시 그린다
import { useSyncExternalStore } from 'react';
import { saveGame } from '../core/meta';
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

export function scheduleSave(delay = 1500) {
  if (game?.settings.autosave === false) return; // 자동 저장을 끄면 수동 저장만
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { if (game) saveGame(game).catch(() => {}); }, delay);
}
export async function saveNow() {
  if (saveTimer) clearTimeout(saveTimer);
  if (game) await saveGame(game);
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
  else if (okText) toast(okText, 'good');
  return r;
}

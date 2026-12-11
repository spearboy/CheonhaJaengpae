// 게임 안 확인 창: 브라우저 기본 confirm() 대신 쓴다.
// ask()는 Promise로 답을 돌려준다. true=확인, false=취소 버튼, null=창 밖을 누르거나 Esc로 닫음.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Icon } from './Icon';
import { toasts, useVersion } from './store';

export interface AskOptions {
  title?: string;
  ok?: string;
  cancel?: string;
  /** 되돌릴 수 없거나 위험한 선택이면 확인 버튼을 붉게 */
  danger?: boolean;
  icon?: string;
}
interface Pending extends AskOptions { text: string; resolve: (v: boolean | null) => void }

let pending: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

/** 확인 창을 띄우고 답을 기다린다. 이미 떠 있는 창이 있으면 그 창은 '닫음'으로 끝난다. */
export function askChoice(text: string, opts: AskOptions = {}): Promise<boolean | null> {
  pending?.resolve(null);
  return new Promise((resolve) => {
    pending = { ...opts, text, resolve: (v) => { pending = null; emit(); resolve(v); } };
    emit();
  });
}
/** 예/아니오만 필요할 때: 닫음도 아니오로 본다 */
export const ask = async (text: string, opts?: AskOptions) => (await askChoice(text, opts)) === true;

export function AskHost() {
  const p = useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => pending);
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!p) return;
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); p.resolve(null); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p]);
  if (!p) return null;
  return (
    <div className="overlay ask-overlay" onClick={(e) => { if (e.target === e.currentTarget) p.resolve(null); }}>
      <div className={`modal ask ${p.danger ? 'bad' : 'event'}`} role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-text">
        <div className="ask-head">
          <span className={`ask-icon ${p.danger ? 'danger' : ''}`}><Icon name={p.icon ?? (p.danger ? 'warn' : 'info')} size={20} /></span>
          <h2 id="ask-title">{p.title ?? '확인'}</h2>
        </div>
        <p id="ask-text">{p.text}</p>
        <div className="ask-btns">
          <button className="btn ghost" onClick={() => p.resolve(false)}>{p.cancel ?? '그만두기'}</button>
          <button ref={okRef} className={`btn ${p.danger ? 'seal' : ''}`} onClick={() => p.resolve(true)}>{p.ok ?? '확인'}</button>
        </div>
      </div>
    </div>
  );
}

/** 토스트 목록. 타이틀 화면에서도 보이도록 App 맨 위에 한 번만 붙인다 */
export function ToastHost() {
  useVersion();
  return <div className="toasts" role="status" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>;
}

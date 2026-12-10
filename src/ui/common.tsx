import type { ReactNode } from 'react';
import { GRADE_NAMES, LEGEND, WEAPON_TYPES } from '../data/weapons';
import { ART, SECT, gradeLabel, masteryName, realmName } from '../core/rules';
import type { Person, Weapon } from '../core/types';
import { asset } from './assets';

export function Modal({ children, kind, onClose, wide }: { children: ReactNode; kind?: string; onClose?: () => void; wide?: boolean }) {
  return (
    <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className={`modal ${kind ?? ''}`} style={wide ? { maxWidth: 680 } : undefined} role="dialog" aria-modal="true">{children}</div>
    </div>
  );
}

export function Bar({ value, max, kind, label }: { value: number; max: number; kind?: 'red' | 'gold'; label?: string }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div title={label} aria-label={label} role="meter" aria-valuenow={Math.round(value)} aria-valuemax={Math.round(max)}>
      <div className={`bar ${kind ?? ''}`}><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

export const sectName = (id: string | null | undefined) => (id ? SECT[id]?.name ?? '' : '무소속');
export const personRealm = (p: Person) => realmName(p.stage, p.sectId ? SECT[p.sectId]?.name : null);
export const artName = (id: string | null) => (id ? ART[id]?.name ?? id : '—');
export const artLine = (id: string, mastery: number) => {
  const a = ART[id];
  return a ? `${a.name} · ${gradeLabel(a)} · ${masteryName(mastery)}(${Math.floor(mastery)})` : id;
};
export const weaponLabel = (w: Weapon | null) => (!w ? '없음' : w.legendId ? LEGEND[w.legendId].name : `${GRADE_NAMES[w.grade]} ${WEAPON_TYPES[w.kind].name}`);

/** 문파 문양: 생성 이미지가 있으면 쓰고 없으면 첫 글자 */
export function Emblem({ sectId, size = 44 }: { sectId: string | null; size?: number }) {
  const s = sectId ? SECT[sectId] : null;
  const img = s ? asset(`emblem-${s.group}`) : null;
  return (
    <span className="emblem" style={{ width: size, height: size, backgroundImage: img ? `url(${img})` : undefined, fontSize: size * 0.42 }}>
      {!img && (s?.name[0] ?? '無')}
    </span>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="card" style={{ padding: '6px 10px', marginBottom: 0 }} title={hint}>
      <div className="muted small">{label}</div>
      <div style={{ fontSize: '1.05rem' }}>{value}</div>
    </div>
  );
}

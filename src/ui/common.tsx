import type { ReactNode } from 'react';
import { GRADE_NAMES, LEGEND, WEAPON_TYPES } from '../data/weapons';
import { ART, SECT, gradeLabel, masteryName, realmName } from '../core/rules';
import type { Person, Weapon } from '../core/types';

export function Modal({ children, kind, onClose, wide, full }: { children: ReactNode; kind?: string; onClose?: () => void; wide?: boolean; full?: boolean }) {
  return (
    <div className={`overlay ${full ? 'full' : ''}`} onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className={`modal ${kind ?? ''} ${full ? 'full' : ''}`} style={wide ? { maxWidth: 680 } : undefined} role="dialog" aria-modal="true">{children}</div>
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

/** 문파 문양: 세력 색 낙관 테두리 + 문파 이름 첫 글자 (코드로 그린다) */
export const GROUP_COLOR: Record<string, string> = {
  ninesects: '#a17a2a', orthodox: '#2f5d8a', clan: '#2f6b5a', unorthodox: '#4a4a4a', demonic: '#a8322a', neutral: '#7a5230', outland: '#b8692a', imperial: '#b89412',
};
export function Emblem({ sectId, size = 44 }: { sectId: string | null; size?: number }) {
  const s = sectId ? SECT[sectId] : null;
  const color = s ? GROUP_COLOR[s.group] : 'var(--ink-3)';
  const ch = s ? s.name.replace(/\(.*\)/, '')[0] : '無';
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" style={{ flex: 'none' }}>
      <circle cx="20" cy="20" r="18" fill="var(--paper)" stroke={color} strokeWidth="3" />
      <circle cx="20" cy="20" r="14.5" fill="none" stroke={color} strokeWidth="0.8" strokeDasharray="2 1.2" />
      <text x="20" y="27" textAnchor="middle" fontSize="19" fontFamily="'Song Myung', serif" fill={color}>{ch}</text>
    </svg>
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

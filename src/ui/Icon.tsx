// 붓선 느낌의 단색 아이콘 (24 격자, 선 굵기 1.8). 글자 대신 한눈에 읽히게 쓴다
import type { CSSProperties, ReactNode } from 'react';

const P: Record<string, ReactNode> = {
  warn: <><path d="M12 3.5L21 19.5H3z" /><path d="M12 10v4.5M12 17v.3" /></>,
  coin: <><circle cx="12" cy="12" r="8" /><rect x="9.5" y="9.5" width="5" height="5" /></>,
  fame: <path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" />,
  calendar: <><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  sect: <><path d="M5 21V4M5 4h12l-2.5 4L17 12H5" /></>,
  sword: <><path d="M14.5 3H21v6.5L10 20.5 3.5 14z" /><path d="M6 12l6 6M4 20l3-3" /></>,
  blade: <><path d="M4 20l3-3M7 17c6-2 10-7 13-14-6 2-11 6-14 12z" /></>,
  spear: <><path d="M4 20L18 6M15 3h6v6l-3-1-2-2z" /></>,
  fist: <><path d="M7 11V7.5a1.5 1.5 0 013 0V10M10 10V6.5a1.5 1.5 0 013 0V10M13 10V7a1.5 1.5 0 013 0v3.5M16 10.5a1.5 1.5 0 013 0V14a6 6 0 01-6 6h-1a6 6 0 01-6-6v-2.5a1.5 1.5 0 013 0" /></>,
  palm: <><path d="M8 13V5.5a1.5 1.5 0 013 0V11M11 11V4a1.5 1.5 0 013 0v7M14 11V5.5a1.5 1.5 0 013 0V13M17 9.5a1.5 1.5 0 013 0V14a7 7 0 01-7 7h-1a6 6 0 01-5-3l-3-4.5a1.5 1.5 0 012.5-1.7L8 13" /></>,
  dart: <><path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z" /><circle cx="12" cy="12" r="1.5" /></>,
  poison: <><path d="M12 3c3 4 6 7 6 11a6 6 0 01-12 0c0-4 3-7 6-11z" /><path d="M9.5 14.5l5-1" /></>,
  heart: <path d="M12 20s-7.5-4.5-7.5-10A4.5 4.5 0 0112 7a4.5 4.5 0 017.5 3c0 5.5-7.5 10-7.5 10z" />,
  shield: <path d="M12 3l8 3v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z" />,
  wind: <path d="M3 9h11a3 3 0 10-3-3M3 15h15a3 3 0 11-3 3M3 12h7" />,
  book: <><path d="M4 5.5A2.5 2.5 0 016.5 3H20v15H6.5A2.5 2.5 0 004 20.5z" /><path d="M4 20.5A2.5 2.5 0 016.5 18H20v3H6.5" /></>,
  qi: <><path d="M12 3a9 9 0 100 18 4.5 4.5 0 010-9 4.5 4.5 0 000-9z" /><circle cx="12" cy="7.5" r="1" /><circle cx="12" cy="16.5" r="1" /></>,
  muscle: <path d="M6 18c-2-3-2-8 1-11l2 2-1 3c2-1 5-1 7 1 2.5 2.5 1.5 6-2 6H8" />,
  luck: <><circle cx="9" cy="9" r="3.5" /><circle cx="15" cy="9" r="3.5" /><circle cx="9" cy="15" r="3.5" /><circle cx="15" cy="15" r="3.5" /></>,
  scroll: <><path d="M7 3h11a2 2 0 012 2v1h-4M7 3a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V6" /><path d="M9 9h6M9 13h6M9 17h4" /></>,
  pin: <><path d="M12 21s7-6.5 7-12a7 7 0 00-14 0c0 5.5 7 12 7 12z" /><circle cx="12" cy="9" r="2.5" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  skull: <><path d="M5 11a7 7 0 1114 0v3l-2 1v4H7v-4l-2-1z" /><circle cx="9.5" cy="11.5" r="1.5" /><circle cx="14.5" cy="11.5" r="1.5" /></>,
  play: <path d="M8 5l11 7-11 7z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  ff: <path d="M4 6l8 6-8 6zM12 6l8 6-8 6z" />,
  save: <><path d="M5 3h11l3 3v15H5z" /><path d="M8 3v5h7V3M8 21v-6h8v6" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></>,
  check: <path d="M4.5 12.5l5 5 10-11" />,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V7a4 4 0 018 0v3.5" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0116 0" /></>,
  crown: <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" />,
  mountain: <path d="M2 20l7-12 4 6 2.5-3.5L22 20z" />,
  meditate: <><circle cx="12" cy="5" r="2.5" /><path d="M12 8v5M5 19c2-3 4.5-4 7-4s5 1 7 4M4 13l4 1 4-1 4 1 4-1" /></>,
  trophy: <><path d="M7 4h10v5a5 5 0 01-10 0z" /><path d="M7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4M12 14v4M8 21h8M9.5 18h5" /></>,
  hourglass: <path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9" />,
  bag: <><path d="M5 8h14l-1.5 12.5h-11z" /><path d="M9 8V6a3 3 0 016 0v2" /></>,
  shop: <><path d="M3 9l2-5h14l2 5M4 9v11h16V9" /><path d="M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0M10 20v-5h4v5" /></>,
  heal: <><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8v8M8 12h8" /></>,
  swords: <path d="M4 4l10 10M4 4h3.5M4 4v3.5M20 4L10 14M20 4h-3.5M20 4v3.5M7 15l2 2M17 15l-2 2M5.5 18.5L8 16M18.5 18.5L16 16" />,
  map: <><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" /></>,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  people: <><circle cx="9" cy="8" r="3.5" /><circle cx="17" cy="9" r="2.5" /><path d="M2.5 20a6.5 6.5 0 0113 0M15 14.5a5 5 0 016.5 4.5" /></>,
  exit: <path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10" />,
  eye: <><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  injury: <><path d="M5 19L19 5" /><path d="M8 5l2 2M5 8l2 2M14 17l2 2M17 14l2 2" /></>,
  travel: <><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h6a3 3 0 000-6h-4a3 3 0 010-6h6" /></>,
};

export type IconName = keyof typeof P;
export const ICONS = Object.keys(P);

export function Icon({ name, size = 18, style, title }: { name: string; size?: number; style?: CSSProperties; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
      style={{ flex: 'none', verticalAlign: '-0.18em', ...style }} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      {P[name] ?? P.info}
    </svg>
  );
}

/** 아이콘 + 값 한 쌍 (돈·명성·기한 등) */
export function Chip({ icon, children, tone, title }: { icon: string; children: ReactNode; tone?: 'warn' | 'good' | 'gold'; title?: string }) {
  return <span className={`chip ${tone ?? ''}`} title={title}><Icon name={icon} size={14} />{children}</span>;
}

/** 무공 계열·능력치를 나타내는 아이콘 */
export const FAMILY_ICON: Record<string, string> = {
  sword: 'sword', blade: 'blade', spear: 'spear', fist: 'fist', palm: 'palm', hidden: 'dart', poison: 'poison',
  mind: 'qi', movement: 'wind', formation: 'map', medicine: 'heal', craft: 'gear',
};
export const STAT_ICON: Record<string, string> = { con: 'heart', str: 'muscle', agi: 'wind', int: 'book', qi: 'qi', luck: 'luck' };

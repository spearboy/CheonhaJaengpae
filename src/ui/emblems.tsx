// 문파 문양: 세력마다 다른 테두리(원·방패·육각·불꽃·인장…) 안에 문파를 상징하는 그림을 넣는다.
// 모두 이 게임을 위해 새로 그린 SVG다 (외부 로고·상표를 옮기지 않았다). 그림은 24 격자, 아이콘과 같은 선 굵기.
// 칠한 면은 currentColor(밝은 종이색), 그림 안의 구멍·무늬는 var(--em)(테두리 색)로 칠한다.
import type { ReactNode } from 'react';

const BG = 'var(--em)';
const F = { fill: 'currentColor', stroke: 'none' } as const;
const HOLE = { fill: BG, stroke: 'none' } as const;
const CUT = { stroke: BG } as const;

/** 작은 칼 한 자루 (세로, 끝이 위) */
const blade = (k?: string, t?: string) => (
  <g key={k} transform={t}>
    <path d="M12 2.5l1.5 2.6v9.4h-3V5.1z" {...F} />
    <path d="M8.2 14.8h7.6M12 14.8v4.4" />
    <circle cx="12" cy="20.6" r="1.1" {...F} />
  </g>
);

export const MOTIF: Record<string, ReactNode> = {
  bell: <><path d="M6.2 17C6.2 11.5 8 7.5 12 7.5s5.8 4 5.8 9.5z" {...F} /><path d="M4.5 17h15M12 4v3.5M10.3 19.8h3.4" /><path d="M7.6 12.6h8.8" {...CUT} strokeWidth={1.1} /></>,
  taiji: <><circle cx="12" cy="12" r="8.6" /><path d="M12 3.4a8.6 8.6 0 0 0 0 17.2a4.3 4.3 0 0 0 0-8.6a4.3 4.3 0 0 1 0-8.6z" {...F} /><circle cx="12" cy="7.7" r="1.25" {...F} /><circle cx="12" cy="16.3" r="1.25" {...HOLE} /></>,
  plum: <>{[0, 1, 2, 3, 4].map((k) => { const a = (k * 72 - 90) * Math.PI / 180; return <circle key={k} cx={12 + Math.cos(a) * 4.7} cy={12 + Math.sin(a) * 4.7} r="3.3" {...F} />; })}<circle cx="12" cy="12" r="2" {...HOLE} /><circle cx="12" cy="12" r="0.9" {...F} /></>,
  lotus: <><path d="M12 4.5c2.6 3.2 2.6 8.3 0 12.5c-2.6-4.2-2.6-9.3 0-12.5z" {...F} /><path d="M11.2 17.2C10 13.4 7.4 11 3.5 10.8c.2 4 3.4 6.4 7.7 6.4zM12.8 17.2c1.2-3.8 3.8-6.2 7.7-6.4-.2 4-3.4 6.4-7.7 6.4z" {...F} /><path d="M4.5 20h15" /></>,
  feather: <><path d="M19 3.5C11 4.5 6.5 10 6 18" /><path d="M19 3.5c-.6 7.5-5 12.5-13 14.5" /><path d="M10.4 12.6l3.4.9M12.4 9.4l3.4.4M8.6 15.6l3.2.7M6 18l-2.5 2.5" /></>,
  fist: <path d="M7 11V7.5a1.5 1.5 0 013 0V10M10 10V6.5a1.5 1.5 0 013 0V10M13 10V7a1.5 1.5 0 013 0v3.5M16 10.5a1.5 1.5 0 013 0V14a6 6 0 01-6 6h-1a6 6 0 01-6-6v-2.5a1.5 1.5 0 013 0" />,
  bolt: <path d="M14 2.5L5.8 13.6h5.4L9.6 21.5l8.6-11.3h-5.6z" {...F} />,
  pine: <><path d="M12 2.8L6.6 9.2h2.9L5 15.3h14l-4.5-6.1h2.9z" {...F} /><path d="M12 15.3v5.5M8.5 20.8h7" /></>,
  sword: blade(),
  peakSword: <><path d="M2.5 20.5l5.5-7 3 3.2 4.2-6.2 6.3 10z" {...F} />{blade(undefined, 'translate(12 0) scale(0.72) translate(-12 0)')}</>,
  gourd: <><circle cx="12" cy="8.6" r="3.2" {...F} /><circle cx="12" cy="15.8" r="5.2" {...F} /><path d="M12 3.2v2.2" /><path d="M9.2 11.7h5.6" {...CUT} strokeWidth={1.3} /></>,
  swords: <path d="M4 4l10 10M4 4h3.5M4 4v3.5M20 4L10 14M20 4h-3.5M20 4v3.5M7 15l2 2M17 15l-2 2M5.5 18.5L8 16M18.5 18.5L16 16" />,
  sunPeak: <><path d="M2 20.5l7-11.5 4 6 2.5-3.5 6.5 9z" {...F} /><circle cx="17.5" cy="5.5" r="2.6" {...F} /></>,
  snowPeak: <><path d="M2 20.5l7-12 4 6 2.5-3.5 6.5 9.5z" {...F} /><path d="M6.6 12.4l1.4 1.2 1.6-1.2 1.4 1.4M14 13.4l1.6.9 1.2-.8" {...CUT} strokeWidth={1.2} /></>,
  geese: <><path d="M3.5 9.5l3.6 2.6 3.6-2.6M12.5 13.5l3.8 2.7 3.8-2.7M7.5 17l3.2 2.3 3.2-2.3" /><circle cx="18" cy="6" r="2.2" {...F} /></>,
  crescent: <><path d="M14.5 3.2a8.8 8.8 0 1 0 6.3 14.3a7 7 0 1 1-6.3-14.3z" {...F} /><path d="M18 6.5v3M16.5 8h3" strokeWidth={1.2} /></>,
  trigram: <path d="M5 6.5h14M5 12h5.6M13.4 12H19M5 17.5h14" strokeWidth={2.6} strokeLinecap="butt" />,
  talisman: <><rect x="7" y="2.8" width="10" height="18.4" rx="1" {...F} /><path d="M9.5 6.3h5M12 6.3v3.4M9.5 11.4c1.6 1 3.4 1 5 0M9.8 14.6l4.4 3.2M14.2 14.6l-4.4 3.2" {...CUT} strokeWidth={1.3} /></>,
  wave: <><path d="M3 14.5c2-2.5 4-2.5 6 0s4 2.5 6 0 4-2.5 6 0M3 19.5c2-2.5 4-2.5 6 0s4 2.5 6 0 4-2.5 6 0" /><path d="M5.5 10.5C6.8 6 12.5 4.6 15.8 8c-2-.4-3.6.6-3.5 2.4" /></>,
  snowflake: <path d="M12 2.8v18.4M4 7.4l16 9.2M4 16.6l16-9.2M9.7 4.4L12 6.6l2.3-2.2M9.7 19.6l2.3-2.2 2.3 2.2M4.6 10.6l3-.9-.8-3M19.4 13.4l-3 .9.8 3M4.6 13.4l3 .9-.8 3M19.4 10.6l-3-.9.8-3" />,
  cloud: <><path d="M6.6 18h10.9a3.6 3.6 0 0 0 .4-7.2 5.2 5.2 0 0 0-9.9-1.4A4.3 4.3 0 0 0 6.6 18z" {...F} /><path d="M9.2 14.4a1.9 1.9 0 1 1 2 1.9h3.4" {...CUT} strokeWidth={1.3} /></>,
  threeSwords: <>{blade('a', 'rotate(-28 12 20)')}{blade('b')}{blade('c', 'rotate(28 12 20)')}</>,
  mirror: <><circle cx="12" cy="10.5" r="7.3" {...F} /><path d="M8.6 8.6a4.4 4.4 0 0 1 4.4-2.4M15.4 12.4a4.4 4.4 0 0 1-4.4 2.4" {...CUT} strokeWidth={1.3} /><path d="M12 17.8v3.4M9.5 21.2h5" /></>,
  fan: <><path d="M12 20.5L4 9a11.5 11.5 0 0 1 16 0z" {...F} /><path d="M12 20.5L8.4 6.2M12 20.5l3.6-14.3M12 20.5V5.5" {...CUT} strokeWidth={1.1} /><circle cx="12" cy="20.5" r="1.4" {...F} /></>,
  darts: <><path d="M4.5 13.5l9-9M7.5 17.5l9-9M10.5 21.5l9-9" /><path d="M13.5 4.5h-3.6M13.5 4.5v3.6M16.5 8.5h-3.6M16.5 8.5v3.6M19.5 12.5h-3.6M19.5 12.5v3.6" /></>,
  saber: <><path d="M7.4 16.6C13.6 14.4 17.8 9.8 19.8 3.2 15 6.5 10.8 10.6 7.4 16.6z" {...F} /><path d="M5.4 14.6l4 4M4 20l3.4-3.4" /></>,
  palm: <path d="M8 13V5.5a1.5 1.5 0 013 0V11M11 11V4a1.5 1.5 0 013 0v7M14 11V5.5a1.5 1.5 0 013 0V13M17 9.5a1.5 1.5 0 013 0V14a7 7 0 01-7 7h-1a6 6 0 01-5-3l-3-4.5a1.5 1.5 0 012.5-1.7L8 13" />,
  spear: <><path d="M4 20L16.5 7.5" /><path d="M14.6 4.4L21 3l-1.4 6.4-2.2-.2-2.9-2.9z" {...F} /><path d="M14.2 9.8l-1.6 3.2M14.2 9.8l-3.2 1.6" /></>,
  vajra: <><path d="M12 3v18M8.2 7.2C8.2 4.8 10 3 12 3s3.8 1.8 3.8 4.2M8.2 16.8c0 2.4 1.8 4.2 3.8 4.2s3.8-1.8 3.8-4.2" /><circle cx="12" cy="12" r="2.3" {...F} /><path d="M8.6 9.4h6.8M8.6 14.6h6.8" /></>,
  sabers: <><path d="M4.5 19.5C9 14 13 9 19.5 4.5M19.5 19.5C15 14 11 9 4.5 4.5" strokeWidth={2.2} /><path d="M5 15.8l3.2 3.2M19 15.8L15.8 19" /></>,
  axe: <><path d="M6.5 21L15.5 6" /><path d="M12.4 4.2c3.2-1.3 6.6-.2 8.1 2.7-1.6 3.3-4.6 4.7-7.9 4z" {...F} /></>,
  anchor: <><circle cx="12" cy="5.3" r="2" /><path d="M12 7.3V20.5M8 11h8M4.8 14c0 4 3.2 6.5 7.2 6.5s7.2-2.5 7.2-6.5M3.3 15.6L4.8 14l1.6 1.6M17.6 15.6l1.6-1.6 1.5 1.6" /></>,
  lantern: <><path d="M10 2.8h4M12 2.8v2.2M8.2 5h7.6M8.2 18h7.6M12 18v3.2" /><ellipse cx="12" cy="11.5" rx="5.6" ry="6.3" {...F} /><path d="M12 5.6v11.8M9.2 6.6c-1.2 3-1.2 6.8 0 9.8M14.8 6.6c1.2 3 1.2 6.8 0 9.8" {...CUT} strokeWidth={1} /></>,
  chain: <><rect x="2.8" y="9" width="10.4" height="6" rx="3" transform="rotate(-35 8 12)" /><rect x="10.8" y="9" width="10.4" height="6" rx="3" transform="rotate(-35 16 12)" /></>,
  dice: <><rect x="4" y="4" width="16" height="16" rx="3.6" {...F} />{[[8, 8], [16, 8], [12, 12], [8, 16], [16, 16]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.5" {...HOLE} />)}</>,
  dagger: <g transform="rotate(40 12 12)"><path d="M12 1.5l2 3.4v9.6h-4V4.9z" {...F} /><path d="M7.6 14.6h8.8M12 14.6v5" /><circle cx="12" cy="21" r="1.2" {...F} /></g>,
  crosshair: <><circle cx="12" cy="12" r="6.6" /><path d="M12 2.5v5.2M12 16.3v5.2M2.5 12h5.2M16.3 12h5.2" /><circle cx="12" cy="12" r="1.8" {...F} /></>,
  whirl: <path d="M13.2 12a1.6 1.6 0 1 0-1.6 1.6 3.6 3.6 0 0 0 3.6-3.6 5.6 5.6 0 0 0-5.6-5.6A7.6 7.6 0 0 0 2 12M3.5 16.5h7M6 19.5h9M15 16.5h5.5" />,
  skull: <><path d="M5 11a7 7 0 1114 0v3l-2 1v4H7v-4l-2-1z" {...F} /><circle cx="9.4" cy="11.4" r="1.8" {...HOLE} /><circle cx="14.6" cy="11.4" r="1.8" {...HOLE} /><path d="M10.5 16.6v2.4M13.5 16.6v2.4" {...CUT} strokeWidth={1.1} /></>,
  snake: <><path d="M5 20.5c-2-2 0-5 3-5h6.5c3 0 4-3.2 1.8-5S10 9.5 9 9.3C6.5 9 5.6 6.4 7.6 4.6c1.5-1.3 4.6-1.3 6.8.5" /><circle cx="15.5" cy="5.6" r="1.9" {...F} /></>,
  horns: <><path d="M3.5 3c-.4 6 2.2 10 7 11.2l.6-3.2C7.6 10 5.2 7.4 3.5 3zM20.5 3c.4 6-2.2 10-7 11.2l-.6-3.2c3.5-1 5.9-3.6 7.6-8z" {...F} /><path d="M12 12.2c1.9 1.9 2.7 4 0 7.6-2.7-3.6-1.9-5.7 0-7.6z" {...F} /><path d="M8 21h8" /></>,
  drop: <><path d="M12 2.8c3 4.2 6.2 7.2 6.2 11.2a6.2 6.2 0 01-12.4 0c0-4 3.2-7 6.2-11.2z" {...F} /><path d="M9.3 14.6a2.8 2.8 0 0 0 2.4 2.6" {...CUT} strokeWidth={1.2} /></>,
  mask: <><path d="M4 6.5c3.2-1.6 12.8-1.6 16 0 0 7.4-3.5 12.5-8 12.5S4 13.9 4 6.5z" {...F} /><path d="M7.2 10.2l3 1.2M16.8 10.2l-3 1.2M9.5 15.2c1.6.9 3.4.9 5 0" {...CUT} strokeWidth={1.4} /></>,
  flame: <path d="M12 2.5c1 4 6.2 6 6.2 11.2a6.2 6.2 0 0 1-12.4 0c0-3.1 2-4.6 2.6-7.2 1.5 1.5 2 3 2 4.6 1.6-2 2.1-5.1 1.6-8.6z" {...F} />,
  sunMoon: <><circle cx="8.6" cy="12" r="5" {...F} /><path d="M15 4.8a7.2 7.2 0 1 1 0 14.4a9.5 9.5 0 0 0 0-14.4z" {...F} /></>,
  shards: <path d="M12 2.5l2.5 8.2-2.5 10.8-2.5-10.8zM4.8 6.8l4.6 5-2 6.2-3.1-6.2zM19.2 6.8l-4.6 5 2 6.2 3.1-6.2z" {...F} />,
  flag: <><path d="M6 21.2V3" /><path d="M6 3.8h12.5l-3.2 4.1 3.2 4.1H6z" {...F} /></>,
  coin: <><circle cx="12" cy="12" r="8.4" {...F} /><rect x="9.4" y="9.4" width="5.2" height="5.2" {...HOLE} /><circle cx="12" cy="12" r="6.4" {...CUT} strokeWidth={0.9} fill="none" /></>,
  boat: <><path d="M2.8 15h18.4l-3.2 5H6z" {...F} /><path d="M12 15V3l6.5 9.4H12" /></>,
  jar: <><path d="M8 4.5h8M9.2 4.5v2.3C6.2 8 4.6 10.4 4.6 13.4c0 4.2 3.2 6.8 7.4 6.8s7.4-2.6 7.4-6.8c0-3-1.6-5.4-4.6-6.6V4.5z" {...F} /><path d="M9.5 12h5v4h-5z" {...CUT} strokeWidth={1.2} fill="none" /></>,
  dipper: <><path d="M4 7.5L8 6.6l3.6 2.2 2.6 3.2 4.2-.4 1.4 4.4-4 1.6-1.6-5.2" strokeWidth={1} />{[[4, 7.5], [8, 6.6], [11.6, 8.8], [14.2, 12], [18.4, 11.6], [19.8, 16], [15.8, 17.6]].map(([x, y]) => <circle key={`${x}`} cx={x} cy={y} r="1.6" {...F} />)}</>,
  herb: <><path d="M12 21V8" /><path d="M12 13.2c-4 0-6.6-2.6-6.6-6.2 3.6 0 6.6 2.6 6.6 6.2zM12 10c3.6 0 6.2-2.6 6.2-6.2-3.6 0-6.2 2.6-6.2 6.2zM12 17.4c3.2 0 5.6-2.1 5.6-5.2-3.2 0-5.6 2.1-5.6 5.2z" {...F} /></>,
  staffs: <><path d="M4.5 19.5l15-15M4.5 4.5l15 15" strokeWidth={2.2} /><circle cx="12" cy="12" r="2.6" {...F} /></>,
  claws: <path d="M7.5 3.5c1.2 6 .2 11.5-2.4 17M12.5 3c1.2 6.4.6 12.2-1.8 18M17.5 3.5c1.2 6 .2 11.5-2.4 17" strokeWidth={2.4} />,
  wheel: <><circle cx="12" cy="12" r="7.6" /><circle cx="12" cy="12" r="2.3" {...F} />{[0, 45, 90, 135, 180, 225, 270, 315].map((d) => <g key={d} transform={`rotate(${d} 12 12)`}><path d="M12 9.7V4.4" /><circle cx="12" cy="2.6" r="1.1" {...F} /></g>)}</>,
  horseshoe: <><path d="M7 20.5V12a5 5 0 0 1 10 0v8.5" strokeWidth={3.4} strokeLinecap="butt" />{[[7, 17], [7, 13], [17, 17], [17, 13]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="0.8" {...HOLE} />)}</>,
  bow: <><path d="M6.5 3C13.5 6 13.5 18 6.5 21" strokeWidth={2.2} /><path d="M6.5 3v18" strokeWidth={0.9} /><path d="M3 12h17.5M17.5 9.5l3 2.5-3 2.5" /></>,
  shuriken: <><path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z" {...F} /><circle cx="12" cy="12" r="1.7" {...HOLE} /></>,
  bodhi: <><path d="M12 21.5c0-2-1-2.6-3.6-4.6C5 14.3 4 11.2 6 7.6 8 4 12 3 12 3s4 1 6 4.6c2 3.6 1 6.7-2.4 9.3-2.6 2-3.6 2.6-3.6 4.6z" {...F} /><path d="M12 5.5v13M12 10l-2.8-2M12 10l2.8-2M12 14l-3.4-2.4M12 14l3.4-2.4" {...CUT} strokeWidth={1} /></>,
  islands: <><path d="M2.8 18.4c2-2 4-2 6 0s4 2 6 0 4-2 6.4 0" /><path d="M3.5 15c1-4 2.8-5.2 4-5.2s2.6 2.2 3 5.2zM9.6 15c1-6 3-8.4 4.2-8.4s3 3 3.4 8.4zM16.2 15c.6-2.6 1.8-3.6 2.6-3.6s1.6 1.4 2 3.6z" {...F} /></>,
  shield: <><path d="M12 3l8 3v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z" {...F} /><path d="M12 7v10M8.5 10.5h7" {...CUT} strokeWidth={1.5} /></>,
  eye: <><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="3.4" {...F} /><circle cx="13" cy="11" r="1" {...HOLE} /></>,
  books: <><rect x="3.8" y="15.5" width="16.4" height="4.4" rx="1" {...F} /><rect x="5.4" y="9.8" width="13.2" height="4.4" rx="1" /><rect x="7" y="4.1" width="10" height="4.4" rx="1" {...F} /></>,
  butterfly: <><path d="M12 7.5V19M12 7.5l-2-3.5M12 7.5l2-3.5" /><path d="M11.4 11C9 6 4 4.6 3.4 7.6c-.5 3 2.5 5 8 3.4zM12.6 11C15 6 20 4.6 20.6 7.6c.5 3-2.5 5-8 3.4zM11.4 12.6c-5 0-6.6 3-5.6 5s4.2 1 5.6-5zM12.6 12.6c5 0 6.6 3 5.6 5s-4.2 1-5.6-5z" {...F} /></>,
  gate: <><path d="M4.2 21V10.2a7.8 7.8 0 0 1 15.6 0V21z" {...F} /><path d="M12 21v-9.5M9 15.5v.1M15 15.5v.1" {...CUT} strokeWidth={1.4} /><path d="M2.5 21h19" /></>,
  rings: <><circle cx="12" cy="12" r="8.6" /><circle cx="12" cy="12" r="4.8" /><circle cx="12" cy="12" r="1.7" {...F} /><circle cx="18.1" cy="5.9" r="1.4" {...F} /></>,
  valley: <><path d="M2.5 18.5l5-9.5 4.5 7.5 4.5-7.5 5 9.5" /><path d="M12 17.5v4" strokeDasharray="1.2 1.6" /><path d="M5 5.5h5M14 4h5" strokeWidth={1.2} /></>,
  enso: <path d="M17.6 6.2A8.2 8.2 0 1 0 19.8 13" strokeWidth={2.8} />,
};

/** 문파 이름 → 그림. 이름으로 잇는 까닭: id가 바뀌어도 그림은 따라가게 */
export const SECT_MOTIF: Record<string, string> = {
  소림사: 'bell', 무당파: 'taiji', 화산파: 'plum', 아미파: 'lotus', 곤륜파: 'feather', 공동파: 'fist', 점창파: 'bolt', 청성파: 'pine', 종남파: 'peakSword', 개방: 'gourd',
  숭산파: 'swords', 태산파: 'sunPeak', 형산파: 'geese', 항산파: 'crescent', 전진교: 'trigram', 모산파: 'talisman', 해남파: 'wave', 천산파: 'snowPeak', 신검문: 'sword', 청운검관: 'cloud',
  남궁세가: 'threeSwords', 모용세가: 'mirror', 제갈세가: 'fan', 사천당가: 'darts', 하북팽가: 'saber', 황보세가: 'palm', 산동악가: 'spear', 진주언가: 'vajra', 무한진가: 'sabers',
  녹림: 'axe', 장강수로채: 'anchor', 하오문: 'lantern', 사도련: 'chain', 흑룡방: 'dice', 살막: 'dagger', 혈영문: 'crosshair', 흑풍대: 'whirl', 귀왕곡: 'skull', '독문(오독문)': 'snake',
  천마신교: 'horns', 혈교: 'drop', 배교: 'mask', 명교: 'flame', 일월신교: 'sunMoon', 북명마궁: 'shards',
  천하표국: 'flag', 홍운상단: 'coin', '조방(漕幫)': 'boat', 염방: 'jar', 천기각: 'dipper', 의선문: 'herb', 수리도장: 'staffs',
  북해빙궁: 'snowflake', 남만야수궁: 'claws', 포달랍궁: 'wheel', 서역마승문: 'horseshoe', 초원신궁문: 'bow', '동영 인자문': 'shuriken', 천축반야문: 'bodhi', 해외삼도: 'islands',
  금의위: 'shield', 동창: 'eye', 황실무고: 'books', 소요파: 'butterfly', 고묘파: 'gate', 천외천: 'rings', 무명곡: 'valley',
};

/** 세력별 테두리 (40 격자). 칠한 바깥 모양 + 안쪽 가는 선 */
const FRAME: Record<string, { outer: ReactNode; inner: ReactNode }> = {
  // 구파일방: 염주를 두른 원
  ninesects: {
    outer: <circle cx="20" cy="20" r="19" />,
    inner: <>{Array.from({ length: 24 }, (_, i) => { const a = (i * 15) * Math.PI / 180; return <circle key={i} cx={20 + Math.cos(a) * 16.6} cy={20 + Math.sin(a) * 16.6} r="0.75" />; })}</>,
  },
  // 정파: 겹원
  orthodox: { outer: <circle cx="20" cy="20" r="19" />, inner: <circle cx="20" cy="20" r="16.2" fill="none" strokeWidth="0.9" /> },
  // 세가: 가문 방패
  clan: {
    outer: <path d="M20 1l17 5.6v12.2C37 29 30 35.6 20 39 10 35.6 3 29 3 18.8V6.6z" />,
    inner: <path d="M20 3.9l14.2 4.6v10.3c0 8.4-5.8 14-14.2 17.2C11.6 32.8 5.8 27.2 5.8 18.8V8.5z" fill="none" strokeWidth="0.9" />,
  },
  // 사파: 육각
  unorthodox: {
    outer: <path d="M20 1l16.5 9.5v19L20 39 3.5 29.5v-19z" />,
    inner: <path d="M20 4.2l13.7 7.9v15.8L20 35.8 6.3 27.9V12.1z" fill="none" strokeWidth="0.9" />,
  },
  // 마교: 불꽃 톱니
  demonic: {
    outer: <path d={Array.from({ length: 28 }, (_, i) => { const a = (i * 360 / 28 - 90) * Math.PI / 180; const r = i % 2 ? 16.4 : 19.6; return `${i ? 'L' : 'M'}${(20 + Math.cos(a) * r).toFixed(2)} ${(20 + Math.sin(a) * r).toFixed(2)}`; }).join('') + 'z'} />,
    inner: <circle cx="20" cy="20" r="14.4" fill="none" strokeWidth="0.9" />,
  },
  // 중립: 둥근 네모 인장
  neutral: { outer: <rect x="1.5" y="1.5" width="37" height="37" rx="8" />, inner: <rect x="4.4" y="4.4" width="31.2" height="31.2" rx="5.6" fill="none" strokeWidth="0.9" /> },
  // 새외: 팔각
  outland: {
    outer: <path d="M12.4 1h15.2L39 12.4v15.2L27.6 39H12.4L1 27.6V12.4z" />,
    inner: <path d="M13.6 4h12.8L36 13.6v12.8L26.4 36H13.6L4 26.4V13.6z" fill="none" strokeWidth="0.9" />,
  },
  // 황실·은거: 모서리를 판 옥새
  imperial: {
    outer: <path d="M6 1h28l5 5v28l-5 5H6l-5-5V6z" />,
    inner: <><rect x="4.2" y="4.2" width="31.6" height="31.6" fill="none" strokeWidth="0.9" /><rect x="6" y="6" width="28" height="28" fill="none" strokeWidth="0.5" /></>,
  },
  none: { outer: <circle cx="20" cy="20" r="19" />, inner: null },
};

export const EMBLEM_INK = '#f8f1e2';

export function EmblemSvg({ motif, group, color, size, title }: { motif: string; group: string; color: string; size: number; title?: string }) {
  const fr = FRAME[group] ?? FRAME.orthodox;
  const scale = group === 'clan' ? 0.86 : group === 'demonic' ? 0.84 : 0.9;
  const off = 20 - 12 * scale;
  return (
    <svg className="emblem-svg" width={size} height={size} viewBox="0 0 40 40" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}
      style={{ flex: 'none', color: EMBLEM_INK, ['--em' as string]: color }}>
      {title && <title>{title}</title>}
      <g fill={color}>{fr.outer}</g>
      <g fill="url(#em-sheen)" style={{ mixBlendMode: 'soft-light' }}>{fr.outer}</g>
      <g fill={EMBLEM_INK} stroke={EMBLEM_INK} opacity={0.55}>{fr.inner}</g>
      <g transform={`translate(${off} ${off + (group === 'clan' ? -0.6 : 0)}) scale(${scale})`} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
        {MOTIF[motif] ?? MOTIF.enso}
      </g>
      <defs>
        <radialGradient id="em-sheen" cx="0.32" cy="0.25" r="0.85">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.35" />
        </radialGradient>
      </defs>
    </svg>
  );
}

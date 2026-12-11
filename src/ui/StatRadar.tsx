// 능력치 오각형: 체력·근력·민첩·지식·내공 다섯 가지를 오각형으로, 큰 경지마다 한 겹씩 '경지 벽'을 겹쳐 그린다.
// 큰 경지를 넘은 뒤 처음 능력치를 열면 지금 벽이 문파 색과 문양으로 깨지고 상한이 바깥 겹으로 넓어진다 (한 번만).
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import './StatRadar.css';
import { REALM_WALLS, RADAR_MAX, RADAR_STATS, markRealmSeen, pendingBreak, radarScale } from '../core/statWalls';
import type { Player } from '../core/types';
import { SECT, STAT_NAMES, realmIndex, realmName, statCap } from './uiRules';
import { Emblem } from './common';
import { MOTIF, SECT_MOTIF } from './emblems';
import { scheduleSave } from './store';

const W = 340, H = 300, CX = W / 2, CY = 150, R = 108;
const ang = (i: number) => ((-90 + 72 * i) * Math.PI) / 180;
const pt = (i: number, v: number): [number, number] => { const f = radarScale(v); return [CX + Math.cos(ang(i)) * R * f, CY + Math.sin(ang(i)) * R * f]; };
const pent = (v: number) => [0, 1, 2, 3, 4].map((i) => pt(i, v).map((n) => n.toFixed(1)).join(',')).join(' ');

/** 깨지는 모양: 세력마다 날아가는 방향·덧붙는 효과가 다르다. 그림 조각은 문파 문양 */
type Motion = 'radial' | 'rise' | 'fall' | 'sweep' | 'spin' | 'slash';
type Extra = 'ring' | 'slash' | 'glint' | 'ink' | 'ember' | 'dust' | 'wind' | 'seal' | 'drip' | 'none';
interface Fx { color: string; motion: Motion; extra: Extra; word: string }
const GROUP_FX: Record<string, Fx> = {
  ninesects: { color: '#d4a237', motion: 'radial', extra: 'ring', word: '종소리처럼 울리며 벽이 흩어진다' },
  orthodox: { color: '#4f8fcf', motion: 'slash', extra: 'slash', word: '검기가 벽을 가른다' },
  clan: { color: '#3fa283', motion: 'spin', extra: 'glint', word: '옥처럼 벽이 쪼개진다' },
  unorthodox: { color: '#7d7d7d', motion: 'radial', extra: 'ink', word: '먹물처럼 벽이 번져 사라진다' },
  demonic: { color: '#d2392c', motion: 'rise', extra: 'ember', word: '마기가 벽을 태운다' },
  neutral: { color: '#b07a45', motion: 'fall', extra: 'dust', word: '벽이 흙먼지로 무너진다' },
  outland: { color: '#dd8836', motion: 'sweep', extra: 'wind', word: '바람이 벽을 쓸어 간다' },
  imperial: { color: '#d9b232', motion: 'radial', extra: 'seal', word: '어인이 찍히며 벽이 열린다' },
  none: { color: '#8a7f6c', motion: 'radial', extra: 'none', word: '벽이 깨진다' },
};
const SECT_FX: Record<string, Partial<Fx>> = {
  혈교: { color: '#a3121f', motion: 'fall', extra: 'drip', word: '피가 벽을 녹여 흘러내린다' },
  천마신교: { color: '#c0262a', word: '천마의 기운이 벽을 부순다' },
  북해빙궁: { color: '#5fb0d8', motion: 'radial', word: '빙기가 벽을 얼려 부순다' },
};
function sectFx(sectId: string | null): Fx & { motif: string } {
  const s = sectId ? SECT[sectId] : null;
  const base = GROUP_FX[s?.group ?? 'none'] ?? GROUP_FX.none;
  return { ...base, ...(s ? SECT_FX[s.name] : null), motif: s ? SECT_MOTIF[s.name] ?? 'enso' : 'enso' };
}

/** 큰 경지 이름 (천마신교·혈교는 고유 이름) */
function bigRealm(r: number, sectName: string | null) {
  const n = realmName(r * 3 + 1, sectName);
  return sectName === '혈교' ? n : n.split(' ')[0];
}

/** 0~1 고정 난수 (같은 조각은 늘 같은 모양으로) */
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

interface Shard { x1: number; y1: number; x2: number; y2: number; style: CSSProperties }
function shards(v: number, motion: Motion, seed: number): Shard[] {
  const out: Shard[] = [];
  for (let e = 0; e < 5; e++) {
    const [ax, ay] = pt(e, v), [bx, by] = pt((e + 1) % 5, v);
    for (let k = 0; k < 3; k++) {
      const n = e * 3 + k + seed * 31, t0 = k / 3, t1 = (k + 1) / 3;
      const x1 = ax + (bx - ax) * t0, y1 = ay + (by - ay) * t0, x2 = ax + (bx - ax) * t1, y2 = ay + (by - ay) * t1;
      const mx = (x1 + x2) / 2 - CX, my = (y1 + y2) / 2 - CY, len = Math.hypot(mx, my) || 1;
      let dist = 34 + hash(n) * 46, dx = (mx / len) * dist, dy = (my / len) * dist, rot = (hash(n + 7) - 0.5) * 120;
      if (motion === 'rise') { dx *= 0.6; dy = dy * 0.4 - 50 - hash(n + 3) * 40; }
      if (motion === 'fall') { dx *= 0.5; dy = Math.abs(dy) * 0.3 + 60 + hash(n + 3) * 50; rot *= 0.5; }
      if (motion === 'sweep') { dx = dx * 0.5 + 60 + hash(n + 3) * 50; dy = dy * 0.5 - 10; }
      if (motion === 'spin') rot *= 4;
      if (motion === 'slash') { dist *= 1.4; dx *= 1.4; dy *= 1.4; rot *= 0.3; }
      out.push({ x1, y1, x2, y2, style: { ['--dx' as string]: `${dx.toFixed(1)}px`, ['--dy' as string]: `${dy.toFixed(1)}px`, ['--rot' as string]: `${rot.toFixed(0)}deg`, animationDelay: `${Math.round(hash(n + 11) * 120)}ms` } });
    }
  }
  return out;
}

function Extras({ fx, v }: { fx: Fx; v: number }): ReactNode {
  const rw = R * radarScale(v);
  const dots = (n: number, f: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => f(i));
  switch (fx.extra) {
    case 'ring': return <><circle className="fx-ring" cx={CX} cy={CY} r={rw} /><circle className="fx-ring late" cx={CX} cy={CY} r={rw} /></>;
    case 'slash': return <>{[[-0.9, -0.35], [0.85, -0.6], [-0.2, 0.95]].map(([a, b], i) => (
      <line key={i} className="fx-slash" style={{ animationDelay: `${i * 90}ms` }} x1={CX - a * 150} y1={CY - b * 120} x2={CX + a * 150} y2={CY + b * 120} pathLength={1} />))}</>;
    case 'glint': return <>{dots(5, (i) => { const [x, y] = pt(i, v); return <path key={i} className="fx-glint" style={{ animationDelay: `${i * 60}ms` }} d={`M${x} ${y - 7}L${x + 2} ${y}L${x} ${y + 7}L${x - 2} ${y}z M${x - 7} ${y}L${x} ${y - 2}L${x + 7} ${y}L${x} ${y + 2}z`} />; })}</>;
    case 'ink': return <>{dots(9, (i) => { const a = ang(i * 0.55 + 0.2), d = rw * (0.85 + hash(i) * 0.4); return <circle key={i} className="fx-ink" style={{ animationDelay: `${i * 40}ms` }} cx={CX + Math.cos(a) * d} cy={CY + Math.sin(a) * d} r={4 + hash(i + 5) * 9} />; })}</>;
    case 'ember': return <>{dots(16, (i) => { const a = hash(i) * Math.PI * 2, d = rw * (0.6 + hash(i + 2) * 0.5); return <circle key={i} className="fx-rise" style={{ animationDelay: `${Math.round(hash(i + 9) * 500)}ms`, ['--dy' as string]: `${-50 - hash(i + 4) * 70}px` }} cx={CX + Math.cos(a) * d} cy={CY + Math.sin(a) * d} r={1.4 + hash(i + 1) * 2.2} />; })}</>;
    case 'dust': return <>{dots(18, (i) => { const a = hash(i) * Math.PI * 2, d = rw * (0.8 + hash(i + 2) * 0.3); return <circle key={i} className="fx-fall" style={{ animationDelay: `${Math.round(hash(i + 9) * 300)}ms`, ['--dy' as string]: `${40 + hash(i + 4) * 60}px` }} cx={CX + Math.cos(a) * d} cy={CY + Math.sin(a) * d} r={1 + hash(i + 1) * 1.8} />; })}</>;
    case 'drip': return <>{dots(10, (i) => { const [x, y] = pt(i % 5, v * (0.92 + (i > 4 ? 0.06 : 0))); return <path key={i} className="fx-fall slow" style={{ animationDelay: `${i * 70}ms`, ['--dy' as string]: `${55 + hash(i) * 50}px` }} d={`M${x} ${y - 5}C${x + 4} ${y + 1} ${x + 3} ${y + 5} ${x} ${y + 5}S${x - 4} ${y + 1} ${x} ${y - 5}z`} />; })}</>;
    case 'wind': return <>{[-30, 0, 30].map((o, i) => <path key={i} className="fx-wind" style={{ animationDelay: `${i * 110}ms` }} pathLength={1} d={`M${CX - 150} ${CY + o + 20}C${CX - 60} ${CY + o - 30} ${CX + 40} ${CY + o + 30} ${CX + 160} ${CY + o - 20}`} />)}</>;
    case 'seal': return <rect className="fx-seal" x={CX - 26} y={CY - 26} width={52} height={52} rx={4} />;
    default: return null;
  }
}

type Phase = 'idle' | 'crack' | 'shatter' | 'expand' | 'settle';

/** 경지가 바뀌면 다시 그려야 하므로 key={큰 경지}로 쓴다 */
export function StatRadar({ p }: { p: Player }) {
  const sectName = p.sectId ? SECT[p.sectId]?.name ?? null : null;
  const fx = useMemo(() => sectFx(p.sectId), [p.sectId]);
  const cur = realmIndex(p.stage);
  const [anim, setAnim] = useState(() => pendingBreak(p));
  const [phase, setPhase] = useState<Phase>('idle');

  // 처음 그릴 때 보지 못한 돌파가 있으면 한 번 보여 주고, 본 것으로 저장한다.
  // 보고 있는 중에 경지가 바뀌면 부모가 key로 다시 그려서 여기를 다시 탄다
  useEffect(() => { if (markRealmSeen(p)) scheduleSave(); }, [p, cur]);

  useEffect(() => {
    if (!anim) return;
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const steps: [Phase, number][] = reduce ? [['settle', 0], ['idle', 4200]] : [['idle', 0], ['crack', 350], ['shatter', 1000], ['expand', 1900], ['settle', 2900], ['idle', 5600]];
    const ids = steps.map(([ph, t], i) => window.setTimeout(() => { setPhase(ph); if (i === steps.length - 1) setAnim(null); }, t));
    return () => ids.forEach(clearTimeout);
  }, [anim]);

  const before = anim && (phase === 'idle' || phase === 'crack' || phase === 'shatter');
  const shown = before ? anim.from : cur; // 화면에 그리는 '지금 벽'
  const broken = anim ? Array.from({ length: anim.to - anim.from }, (_, i) => anim.from + i) : [];
  const capNow = statCap(p.stage);
  const capShown = before ? statCap(anim.from * 3 + 3) : capNow;
  const vals = RADAR_STATS.map((k) => Math.min(RADAR_MAX, p.stats[k]));
  const statPoly = vals.map((v, i) => pt(i, Math.max(v, RADAR_MAX * 0.015)).map((n) => n.toFixed(1)).join(',')).join(' ');
  const label = `능력치 ${RADAR_STATS.map((k) => `${STAT_NAMES[k]} ${Math.round(p.stats[k])}`).join(', ')}. 상한 ${Math.floor(capNow)}`;

  return (
    <div className={`radar ${anim ? `fx-${phase}` : ''}`} style={{ ['--fx' as string]: fx.color }}>
      <div className="radar-stage">
      <svg viewBox={`0 0 ${W} ${H}`} className="radar-svg" role="img" aria-label={label}>
        {/* 축 */}
        {[0, 1, 2, 3, 4].map((i) => { const [x, y] = pt(i, RADAR_MAX); return <line key={i} className="radar-axis" x1={CX} y1={CY} x2={x} y2={y} />; })}
        {/* 지금 오를 수 있는 곳 (실제 상한) */}
        <polygon className={`radar-reach ${phase === 'expand' ? 'grow' : ''}`} points={pent(capShown)}
          style={anim && phase === 'expand' ? { ['--from' as string]: String(radarScale(statCap(anim.from * 3 + 3)) / radarScale(capNow)) } : undefined} />
        {/* 경지 벽: 지난 벽은 금 간 흔적, 지금 벽은 진하게, 다음 벽은 점선, 그 너머는 희미하게 */}
        {REALM_WALLS.map((w, r) => {
          if (anim && broken.includes(r) && phase !== 'idle' && phase !== 'crack') return null; // 깨지는 중
          const cls = r < shown ? 'past' : r === shown ? 'now' : r === shown + 1 ? 'next' : 'far';
          const drawIn = anim && r === anim.to && (phase === 'expand' || phase === 'settle');
          return <polygon key={r} className={`radar-wall ${cls} ${drawIn ? 'draw' : ''}`} points={pent(w)} pathLength={drawIn ? 1 : undefined} />;
        })}
        {shown < 8 && (() => { const [x, y] = pt(0, REALM_WALLS[shown + 1]); return <text className="radar-wall-name" x={x + 4} y={y - 3}>{bigRealm(shown + 1, sectName)}</text>; })()}
        {/* 금 가는 중 */}
        {anim && phase === 'crack' && broken.map((r) => (
          <g key={r} className="radar-crack">
            {[0, 1, 2, 3, 4].map((i) => {
              const [ax, ay] = pt(i, REALM_WALLS[r]), [bx, by] = pt((i + 1) % 5, REALM_WALLS[r]);
              const t = 0.3 + hash(i + r) * 0.4, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, ix = (CX - x) * 0.09, iy = (CY - y) * 0.09;
              return <path key={i} d={`M${x} ${y}l${(ix * 0.6 + 3).toFixed(1)} ${(iy * 0.6 - 2).toFixed(1)}l${(ix * 0.5 - 4).toFixed(1)} ${(iy * 0.5 + 1).toFixed(1)}l${(ix * 0.7 + 2).toFixed(1)} ${(iy * 0.7).toFixed(1)}M${x} ${y}l${(-ix * 0.5).toFixed(1)} ${(-iy * 0.5 - 3).toFixed(1)}`} />;
            })}
          </g>
        ))}
        {/* 깨짐: 벽 조각 + 문파 문양 조각 + 세력별 효과 */}
        {anim && (phase === 'shatter' || phase === 'expand') && (
          <g className="radar-burst" aria-hidden>
            {broken.map((r) => shards(REALM_WALLS[r], fx.motion, r).map((s, i) => <line key={`${r}-${i}`} className="radar-shard" style={s.style} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />))}
            {[0, 1, 2, 3, 4].map((i) => {
              const [x, y] = pt(i, REALM_WALLS[anim.from]);
              const out = shards(REALM_WALLS[anim.from], fx.motion, 9 + i)[i * 3 + 1].style;
              return (
                <g key={i} className="radar-motif" style={{ ...out, color: fx.color, ['--em' as string]: 'transparent' }}>
                  <g transform={`translate(${x - 9} ${y - 9}) scale(0.75)`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">{MOTIF[fx.motif] ?? MOTIF.enso}</g>
                </g>
              );
            })}
            <Extras fx={fx} v={REALM_WALLS[anim.from]} />
          </g>
        )}
        {/* 능력치 */}
        <polygon className="radar-stats" points={statPoly} />
        {vals.map((v, i) => { const [x, y] = pt(i, Math.max(v, RADAR_MAX * 0.015)); return <circle key={i} className="radar-dot" cx={x} cy={y} r={2.6} />; })}
        {RADAR_STATS.map((k, i) => {
          const [x, y] = pt(i, RADAR_MAX * 1.15);
          const anchor = Math.abs(x - CX) < 4 ? 'middle' : x > CX ? 'start' : 'end';
          return (
            <text key={k} className="radar-label" x={x} y={y + (i === 0 ? -4 : 4)} textAnchor={anchor}>
              <tspan className="radar-label-name">{STAT_NAMES[k]}</tspan>
              <tspan className="radar-label-val" dx={4}>{Math.round(p.stats[k])}</tspan>
            </text>
          );
        })}
      </svg>
      {anim && phase !== 'idle' && phase !== 'crack' && (
        <div className="radar-seal" aria-hidden><Emblem sectId={p.sectId} size={56} /></div>
      )}
      {anim && phase === 'settle' && (
        <div className="radar-banner" role="status">
          <b>{bigRealm(anim.to, sectName)} 돌파</b>
          <span>{fx.word}</span>
          <span className="muted small">능력치 상한 {Math.floor(statCap(anim.from * 3 + 3))} → {Math.floor(REALM_WALLS[anim.to])}</span>
        </div>
      )}
      </div>
      <div className="radar-legend small">
        <span><i className="sw now" />지금 벽 · {bigRealm(shown, sectName)} {Math.floor(REALM_WALLS[shown])}</span>
        {shown < 8 && <span><i className="sw next" />다음 벽 · {bigRealm(shown + 1, sectName)} {Math.floor(REALM_WALLS[shown + 1])}</span>}
        <span><i className="sw reach" />지금 상한 {Math.floor(capShown)}</span>
      </div>
    </div>
  );
}

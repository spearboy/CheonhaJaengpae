// 디버그(치트) 도구: 브라우저 콘솔에서 경지·나이를 바로 바꾼다. 게임 규칙과 어긋나지 않게 딸린 값도 함께 맞춘다.
import { ART, REALMS, SECT, START_AGE, STEPS, ageOf, effectiveLifespan, masteryCap, realmName, statCap } from './rules';
import { ascend, spawnAscended } from './sim';
import { curMonth } from './state';
import type { GameState } from './types';

export const MAX_STAGE = 27;
export const MAX_DEBUG_AGE = 300;

const VARIANTS = [null, '천마신교', '혈교'] as const;

/** 경지 이름·숫자를 내부 단계(1~27)로. 모르면 null.
 *  받는 꼴: 1~27 숫자, '화경 극'·'화경극', '화경'(→초입), '마왕 2성', '혈마 3환', '화경 3'(→극) */
export function parseRealm(input: string | number): number | null {
  if (typeof input === 'number') return Number.isInteger(input) && input >= 1 && input <= MAX_STAGE ? input : null;
  const t = String(input).replace(/\s+/g, '');
  if (!t) return null;
  if (/^\d+$/.test(t)) return parseRealm(Number(t));
  for (let st = 1; st <= MAX_STAGE; st++) for (const v of VARIANTS) if (realmName(st, v).replace(/\s+/g, '') === t) return st;
  // '화경 3' 처럼 경지 이름 + 단계 번호(1~3)
  const m = t.match(/^(.+?)([1-3])$/);
  if (m) { const r = REALMS.indexOf(m[1] as (typeof REALMS)[number]); if (r >= 0) return r * 3 + Number(m[2]); }
  // 경지 이름만: 그 경지의 첫 단계
  for (let st = 1; st <= MAX_STAGE; st++) for (const v of VARIANTS) if (realmName(st, v).split(' ')[0] === t) return st;
  return null;
}

/** 고를 수 있는 이름 목록 (도움말용) */
export const realmChoices = () => REALMS.map((r) => `${r}(${STEPS.join('/')})`).join(', ');

/** 플레이어 경지를 바꾼다. 실패하면 사유 문자열을, 성공하면 결과 설명을 돌려준다 */
export function debugSetRealm(s: GameState, input: string | number): { ok: boolean; text: string } {
  const st = parseRealm(input);
  if (st == null) return { ok: false, text: `알 수 없는 경지: ${String(input)}` };
  const p = s.player;
  const before = p.stage;
  p.stage = st;
  p.enlightenProgress = 0;
  p.breakthroughReady = false;
  const notes: string[] = [];
  // 낮췄을 때: 능력치 상한과 무공 숙련도 상한을 새 경지에 맞춘다 (정상 진행에서는 넘을 수 없는 값)
  const cap = statCap(st);
  let clipped = false;
  for (const k of ['con', 'str', 'agi', 'int', 'qi'] as const) if (p.stats[k] > cap) { p.stats[k] = cap; clipped = true; }
  if (clipped) notes.push(`능력치를 상한 ${Math.floor(cap)}에 맞춤`);
  for (const k of p.arts) { const a = ART[k.artId]; if (a) k.mastery = Math.min(k.mastery, masteryCap(a, st)); }
  // 등선 아래로 내리면 멈춘 나이를 푼다
  if (st < 25 && p.peakLock) { p.peakLock = undefined; notes.push('등선 상태(늙지 않음) 해제'); }
  // 올렸을 때: 정상 진행과 같은 세계 사건
  if (st >= 22 && !s.world.ascendedSpawned) { spawnAscended(s); notes.push('생사경 도달: 등선 고수 출현'); }
  if (st >= 25 && before < 25) { ascend(s); notes.push('등선: 육신의 나이가 멈춤'); }
  const sectName = p.sectId ? SECT[p.sectId]?.name : null;
  return { ok: true, text: `경지 ${realmName(before, sectName)} → ${realmName(st, sectName)} (단계 ${st}/27)${notes.length ? ` · ${notes.join(' · ')}` : ''}` };
}

/** 플레이어 나이를 바꾼다. 생일 달은 그대로 둔다 */
export function debugSetAge(s: GameState, input: number | string): { ok: boolean; text: string } {
  const a = Number(input);
  if (!Number.isInteger(a) || a < START_AGE || a > MAX_DEBUG_AGE) return { ok: false, text: `나이는 ${START_AGE}~${MAX_DEBUG_AGE} 사이 정수여야 한다: ${String(input)}` };
  const p = s.player;
  const m = curMonth(s);
  const before = ageOf(p, m);
  const phase = (((m - p.birthMonth) % 12) + 12) % 12;
  p.birthMonth = m - (a - START_AGE) * 12 - phase;
  const notes: string[] = [];
  // 노화 전 나이로 돌렸으면 노화로 깎인 몸 능력치를 되돌린다
  if (a < 55 + p.agingShift && p.peakBody) {
    p.stats.con = Math.max(p.stats.con, p.peakBody[0]); p.stats.str = Math.max(p.stats.str, p.peakBody[1]); p.stats.agi = Math.max(p.stats.agi, p.peakBody[2]);
    p.peakBody = undefined;
    notes.push('노화로 줄었던 몸 능력치 복구');
  }
  if (p.peakLock) notes.push(`등선 상태라 몸은 ${p.peakLock}세에 멈춰 있음`);
  const life = effectiveLifespan(p);
  if (a >= life) notes.push(`주의: 수명 ${life}세 이상이라 다음 생일에 죽는다`);
  return { ok: true, text: `나이 ${before}세 → ${a}세${notes.length ? ` · ${notes.join(' · ')}` : ''}` };
}

// 디버그(치트) 도구: 브라우저 콘솔에서 경지·나이를 바로 바꾼다. 게임 규칙과 어긋나지 않게 딸린 값도 함께 맞춘다.
import { ART, REALMS, SECT, START_AGE, STEPS, ageOf, effectiveLifespan, masteryCap, realmName, statCap } from './rules';
import { ascend, spawnAscended } from './sim';
import { LEGEND, LEGENDS, WEAPON_TYPES } from '../data/weapons';
import { moveLegend } from './actions/leader';
import { PLAYER_ID } from './actions/player';
import { curMonth, notify } from './state';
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

// ───────── 전설 병기 ─────────

/** 전설 병기 id·이름(한자 빼도 됨)·번호(1~15)를 id로 */
export function parseLegend(input: string | number): string | null {
  if (typeof input === 'number' || /^\d+$/.test(String(input).trim())) {
    const i = Number(input);
    return Number.isInteger(i) && i >= 1 && i <= LEGENDS.length ? LEGENDS[i - 1].id : null;
  }
  const t = String(input).replace(/\s+/g, '').toLowerCase();
  if (!t) return null;
  const strip = (n: string) => n.replace(/\(.*\)/, '');
  return (
    LEGENDS.find((l) => l.id === t || l.name.replace(/\s+/g, '') === t || strip(l.name) === t)?.id ??
    LEGENDS.find((l) => strip(l.name).startsWith(t))?.id ??
    null
  );
}

/** 지금 누가 들고 있는지 */
export function legendHolderText(s: GameState, id: string): string {
  const o = s.world.legendOwner[id];
  if (!o) return '행방불명';
  if (o === PLAYER_ID) return '플레이어';
  const p = s.world.people[o];
  if (!p) return '행방불명';
  return `${p.sectId ? SECT[p.sectId]?.name + ' ' : ''}${p.name}${p.alive ? '' : '(사망)'}`;
}

/** 전설 병기 목록 (콘솔 표용) */
export function legendRows(s: GameState) {
  return LEGENDS.map((l, i) => ({
    번호: i + 1, 이름: l.name, 종류: WEAPON_TYPES[l.kind].name, 봉인해제: realmName(l.reqStage), 효과: l.effectText, 주인: legendHolderText(s, l.id), 얻는법: l.howTo,
  }));
}

/** 전설 병기를 플레이어 소지품에 넣는다. NPC가 들고 있으면 빼앗아 오고, 그 NPC는 평범한 병기를 든다 */
export function debugGiveLegend(s: GameState, input: string | number): { ok: boolean; text: string } {
  const id = parseLegend(input);
  if (!id) return { ok: false, text: `알 수 없는 전설 병기: ${String(input)} (dev.legends()로 목록 확인)` };
  const l = LEGEND[id];
  const p = s.player;
  const mine = [p.weapon, p.shield, ...p.inventory].some((w) => w?.legendId === id);
  if (mine) { s.world.legendOwner[id] = PLAYER_ID; return { ok: false, text: `${l.name}은(는) 이미 가지고 있다` }; }
  const notes: string[] = [];
  const owner = s.world.legendOwner[id];
  const holder = owner && owner !== PLAYER_ID ? s.world.people[owner] : undefined;
  const moved = holder ? moveLegend(s, holder, id, p) : null;
  if (moved) notes.push(`${holder!.name}에게서 가져옴`);
  else {
    p.inventory.push({ uid: `w${s.world.nextId++}`, kind: l.kind, grade: 4, legendId: id, name: l.name });
    s.world.legendOwner[id] = PLAYER_ID;
    if (!p.legendsSeen.includes(id)) p.legendsSeen.push(id);
  }
  if (!p.legendHeard.includes(id)) p.legendHeard.push(id);
  // 이미 얻었으니 진행 중이던 그 병기의 시련 의뢰는 거둔다
  const before = p.activeQuests.length;
  p.activeQuests = p.activeQuests.filter((q) => q.legendId !== id);
  if (p.activeQuests.length < before) notes.push('진행 중이던 시련 의뢰 정리');
  notes.push('소지품에 넣음(수련 탭 병기·무공 배치에서 장착)');
  if (p.stage < l.reqStage) notes.push(`${realmName(l.reqStage)}부터 봉인 해제`);
  if (l.effect.type === 'demonsword') notes.push('공격력 +8%는 마공 심법을 써야 붙는다');
  notify(s, '전설 병기', `${l.name}을(를) 손에 넣었다. (디버그)`, 'good');
  return { ok: true, text: `${l.name} 획득 · ${notes.join(' · ')}` };
}

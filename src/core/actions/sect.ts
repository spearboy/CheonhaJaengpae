import { FAMILY_WEAPON } from '../../data/weapons';
import { REGION } from '../../data/world';
import { natureConflict } from '../combat';
import { canJoin } from '../discipline';
import { masterWelcome } from '../dialogue';
import { ART, DAYS_PER_MONTH, SECT, artsOfSect, gradeLabel, leaderTitle, realmIndex, realmName, tierOf } from '../rules';
import { chronicle, curMonth, notify, withWorldRng } from '../state';
import { type ArtData, type GameState } from '../types';
import { PLAYER_ID } from './player';
import { applyTags, block, busy, sectMainFamily } from './common';
import { priced, shopMult } from '../power';

// ───────── 문파 ─────────
export function joinCheck(s: GameState, sectId: string) {
  const p = s.player;
  const sect = SECT[sectId];
  const st = s.world.sects[sectId];
  if (st.destroyed) return { ok: false, reason: '이미 봉문한 문파다' };
  const where = sect.name === '소요파' ? s.world.wanderingRegion : st.regionId;
  if (where && where !== p.regionId) return { ok: false, reason: `${REGION[where].name}에 가야 입문할 수 있다` };
  return canJoin(p, sectId, { top10: s.world.top10.includes(PLAYER_ID), secretFound: p.secretFound });
}

export function joinSect(s: GameState, sectId: string): string | null {
  const b = block(s); if (b) return b;
  const c = joinCheck(s, sectId);
  if (!c.ok) return c.reason ?? '입문할 수 없다';
  const p = s.player;
  const sect = SECT[sectId];
  p.membership = { sectId, joinedMonth: curMonth(s), sectFame: 0, learnedCore: false, tags: {}, warnings: 0, missionMonth: curMonth(s) + 3, missionRefused: 0, rank: 0 };
  p.sectId = sectId;
  if (!p.sectsVisited.includes(sectId)) p.sectsVisited.push(sectId);
  // 입문하면 기본 심법을 받는다
  const mind = artsOfSect(sectId).find((a) => a.grade === 'basic' && a.family === 'mind');
  if (mind && !p.arts.some((k) => k.artId === mind.id)) learnRaw(s, mind.id);
  // 첫 기본 공격 무공도 함께 받는다
  const basicAtk = artsOfSect(sectId).find((a) => a.grade === 'basic' && !['mind', 'movement'].includes(a.family));
  if (basicAtk && !p.arts.some((k) => k.artId === basicAtk.id)) learnRaw(s, basicAtk.id);
  // 범철 병기 지급
  const kind = FAMILY_WEAPON[sectMainFamily(sectId)];
  if (kind && !p.weapon) p.weapon = { uid: `w${s.world.nextId++}`, kind, grade: 0, fromSectId: sectId };
  const adapt = p.pastSects.length ? 2 : 0;
  if (adapt) busy(s, adapt * DAYS_PER_MONTH, '새 문파 적응');
  const master = s.world.sects[sectId].leaderId ? s.world.people[s.world.sects[sectId].leaderId!]?.name : null;
  notify(s, '입문', `${sect.name}에 입문했다. ${sect.intro}

${master ?? '장로'}: ${masterWelcome(sectId, s.world.day + p.name.length)}`, 'good', true);
  chronicle(s, `${p.name}이(가) ${sect.name}에 입문했다.`, false, true);
  return null;
}

export function descend(s: GameState): string | null {
  const b = block(s); if (b) return b;
  const p = s.player, m = p.membership;
  if (!m) return '소속 문파가 없다';
  if (m.learnedCore) return '핵심 무공을 배운 뒤에는 스스로 떠날 수 없다. 떠나는 길은 파문뿐이다';
  if (m.rank >= 3) return `${leaderTitle(m.sectId)}은(는) 하산할 수 없다`;
  const sect = SECT[m.sectId];
  p.pastSects.push(m.sectId);
  p.descents++;
  p.membership = null;
  p.sectId = null;
  notify(s, '하산', `${sect.name}을(를) 떠나 하산했다. 문파 명성은 사라졌지만 배운 무공은 그대로다.`, 'info');
  chronicle(s, `${p.name}이(가) ${sect.name}에서 하산했다.`, false, true);
  return null;
}

/** 문파 명성에 따른 해금 */
export function unlockOf(a: ArtData) {
  const t = tierOf(a);
  return { misc: 0, basic: 0, core: 100, coreUp: 300, secret: 700 }[t];
}

export interface LearnInfo {
  ok: boolean;
  reason?: string;
  conflict?: { chance: number };
  closesDescent?: boolean;
  cost?: number;
}

export function learnInfo(s: GameState, artId: string): LearnInfo {
  const p = s.player;
  const a = ART[artId];
  if (p.arts.some((k) => k.artId === artId)) return { ok: false, reason: '이미 익혔다' };
  if (a.grade === 'misc') {
    const cost = priced(20 + realmIndex(p.stage) * 10, shopMult(s));
    if (p.silver < cost) return { ok: false, reason: `수강료 은자 ${cost}냥이 필요하다`, cost };
    return { ok: true, cost, ...conflictOf(s, a) };
  }
  const m = p.membership;
  if (!m || a.sectId !== m.sectId) return { ok: false, reason: '그 문파의 제자만 배울 수 있다' };
  if (m.warnings >= 2) return { ok: false, reason: '근신 중에는 새 무공을 전수받지 못한다' };
  const need = unlockOf(a);
  if (m.sectFame < need) return { ok: false, reason: `문파 명성 ${need} 이상이 필요하다` };
  if (a.leaderOnly && m.rank < 3) return { ok: false, reason: `${leaderTitle(m.sectId)}의 자리에 오른 자만 전수받는다` };
  if (a.requires && !p.arts.some((k) => k.artId === a.requires)) return { ok: false, reason: `${ART[a.requires]?.name ?? '바탕 무공'}을(를) 먼저 익혀야 펼칠 수 있다` };
  if (a.grade === 'secret' && m.rank < 2) return { ok: false, reason: '비전은 장로급 이상에게만 전한다' };
  if (SECT[a.sectId].group === 'clan' && a.grade !== 'basic' && m.rank < 1) return { ok: false, reason: '세가의 핵심 무공은 가문이 인정한 사람(핵심 제자 이상)에게만 전한다' };
  return { ok: true, closesDescent: a.grade !== 'basic' && !m.learnedCore, ...conflictOf(s, a) };
}

function conflictOf(s: GameState, a: ArtData): { conflict?: { chance: number } } {
  if (a.family !== 'mind') return {};
  const p = s.player;
  const minds = p.arts.map((k) => ART[k.artId]).filter((x) => x?.family === 'mind');
  if (!minds.some((x) => natureConflict(x.natures, a.natures))) return {};
  let chance = 0.05 + p.stats.int / 5000 + p.stats.luck / 5000;
  if (p.constitution === 'yinyang') chance += 0.3;
  if (p.items.some((i) => i.id === 'qipill' && i.count > 0)) chance += 0.1;
  return { conflict: { chance: Math.min(0.6, chance) } };
}

export function learnRaw(s: GameState, artId: string, mastery = 0) {
  const p = s.player;
  p.arts.push({ artId, mastery });
  const a = ART[artId];
  if (a.form) { /* 천마강림 같은 변신 무공은 칸에 두지 않는다 */ }
  else if (a.family === 'mind') { if (!p.loadout.mind || ART[p.loadout.mind].power < a.power) p.loadout.mind = artId; }
  else if (a.family === 'movement') { if (!p.loadout.move || ART[p.loadout.move].power < a.power) p.loadout.move = artId; }
  else if (!p.loadout.attack[0]) p.loadout.attack[0] = artId;
  else if (!p.loadout.attack[1]) p.loadout.attack[1] = artId;
  if (!p.masteryTarget) p.masteryTarget = artId;
}

export function learnArt(s: GameState, artId: string): string | null {
  const b = block(s); if (b) return b;
  const info = learnInfo(s, artId);
  if (!info.ok) return info.reason ?? '배울 수 없다';
  const p = s.player;
  const a = ART[artId];
  if (info.cost) p.silver -= info.cost;
  if (info.conflict) {
    // 판정은 시드로 고정 (불러오기로 바꿀 수 없음)
    const pill = p.items.find((i) => i.id === 'qipill' && i.count > 0);
    if (pill) pill.count--;
    const ok = withWorldRng(s, (r) => r.chance(info.conflict!.chance));
    if (!ok) { qiDeviation(s, a.name); return null; }
    notify(s, '상반 심법 성공', `성질이 상반되는 ${a.name}을(를) 몸에 받아들였다.`, 'good', true);
  }
  // 이전에 몰수당했던 무공이면 숙련도를 되찾는다
  const back = Object.values(p.confiscated).flat().find((k) => k.artId === artId);
  learnRaw(s, artId, back?.mastery ?? 0);
  if (p.membership && a.sectId === p.membership.sectId && a.grade !== 'basic') p.membership.learnedCore = true;
  if (a.natures.includes('demonic') && p.membership && SECT[p.membership.sectId].align === 'orthodox') applyTags(s, { demonic_art: 1 });
  busy(s, DAYS_PER_MONTH, `${a.name} 전수`);
  notify(s, '무공 습득', `${a.name}(${gradeLabel(a)})을(를) 배웠다. ${a.desc}`, 'good');
  return null;
}

/** 주화입마: 경상 70%(내상 3개월), 중상 25%(경지 1단계 하락), 폐인 5%(내공 절반 상실) */
export function qiDeviation(s: GameState, artName: string) {
  const p = s.player;
  const roll = withWorldRng(s, (r) => r.next());
  let text: string;
  if (roll < 0.7) { p.injuryUntil = curMonth(s) + 3; text = '내상을 입었다. 석 달 동안 수련과 싸움을 할 수 없다.'; }
  else if (roll < 0.95) { p.stage = Math.max(1, p.stage - 1); p.enlightenProgress = 0; p.injuryUntil = curMonth(s) + 6; text = `경지가 한 단계 떨어졌다. (${realmName(p.stage)})`; }
  else { p.stats.qi = Math.round(p.stats.qi / 2); p.injuryUntil = curMonth(s) + 12; text = '단전이 상해 내공의 절반을 잃었다.'; }
  notify(s, '주화입마', `${artName}을(를) 익히다 기혈이 뒤틀렸다. ${text}`, 'bad', true);
  chronicle(s, `${p.name}이(가) 주화입마에 빠졌다.`, false, true);
}

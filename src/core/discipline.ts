// 기획서 '계율·파문 시스템', '문파 계율 템플릿', '재가입 퀘스트'
import { SECT } from './rules';
import type { Align, Player, SectData, Tag } from './types';

/** [경고, 근신, 파문, 즉시 파문] — null은 해당 단계 없음 */
export type Thresholds = [number | null, number | null, number | null, number | null];

export interface Code {
  encouraged: Tag[];
  forbidden: Partial<Record<Tag, Thresholds>>;
  double?: Tag[]; // 2배로 계산하는 장려 태그
}

const COMMON: Partial<Record<Tag, Thresholds>> = { kill_samesect: [null, null, null, 1] };

const TEMPLATES: Record<Align, Code> = {
  orthodox: {
    encouraged: ['relief', 'chivalry', 'training'],
    forbidden: { kill_civilian: [1, null, null, 3], loot: [2, 4, 6, null], loot_assist: [2, 4, 6, null], demonic_art: [null, null, null, 1], kill_orthodox: [null, 3, 5, null], poison: [3, 6, 9, null] },
  },
  unorthodox: { encouraged: ['loot', 'expand_power'], forbidden: { betray: [null, null, null, 1], gov_inform: [1, 2, 3, null], gov_help: [3, 6, 9, null] } },
  demonic: { encouraged: ['cult_expand', 'hunt_orthodox', 'ritual'], forbidden: { apostasy: [null, null, null, 1], disobey: [1, 2, 3, null], doctrine_leak: [1, null, 2, null] } },
  neutral: { encouraged: ['contract_keep', 'trade'], forbidden: { betray: [1, null, 2, null], contract_break: [2, 4, 6, null] } },
  outland: { encouraged: ['protect_home', 'training'], forbidden: { info_leak: [null, null, null, 1], betray: [1, 2, 3, null] } },
  imperial: { encouraged: ['gov_help', 'contract_keep'], forbidden: { disobey: [1, 2, 3, null], treason: [null, null, null, 1], info_leak: [1, 2, 3, null] } },
};

export function codeOf(sect: SectData): Code {
  const base = TEMPLATES[sect.align];
  const code: Code = { encouraged: [...base.encouraged], forbidden: { ...COMMON, ...base.forbidden }, double: [] };
  // 문파별 예외
  if (sect.name === '소림사') { code.forbidden.kill_evil = [5, null, null, null]; code.forbidden.kill_orthodox = [5, 8, 12, null]; } // 소림은 모든 살생에 경고
  if (sect.name === '사천당가') delete code.forbidden.poison;
  if (sect.name === '개방') code.double = ['relief'];
  if (sect.name === '천기각' || sect.name === '하오문') code.encouraged.push('info_sell');
  if (sect.name === '의선문') code.encouraged.push('relief');
  if (['살막', '혈영문', '흑풍대'].includes(sect.name)) code.encouraged.push('kill_orthodox');
  if (sect.align === 'orthodox' && ['전진교', '산동악가'].includes(sect.name)) code.encouraged.push('protect_home');
  return code;
}

export const TAG_NAMES: Record<Tag, string> = {
  kill_civilian: '양민 살해', kill_samesect: '같은 문파 살해', kill_orthodox: '정파 무인 살생', kill_evil: '사파·마교 무인 살생', loot: '약탈',
  loot_assist: '약탈 공모', relief: '구휼', contract_keep: '계약 이행', contract_break: '계약 파기', chivalry: '협행', betray: '배신', mediate: '중재',
  disobey: '명령 불복', gov_help: '관부 협력', gov_inform: '관부 밀고', treason: '반역', info_sell: '정보 판매', info_leak: '정보 누설',
  false_info: '거짓 정보', duel: '비무', poison: '독 사용', demonic_art: '마공 수련', sorcery: '사술 사용', training: '수련',
  cult_expand: '교 확장', ritual: '의식 참여', doctrine_leak: '교리 누설', expand_power: '세력 확장', trade: '교역', apostasy: '배교',
  protect_home: '고향 수호', hunt_orthodox: '정파 토벌',
};
export const STAGE_NAMES = ['', '경고', '근신', '파문'];

/** 태그 누적에 따른 단계 판정: 0 무사, 1 경고, 2 근신, 3 파문. instant는 즉시 파문 */
export function judge(code: Code, tags: Partial<Record<Tag, number>>): { stage: number; tag: Tag | null; instant: boolean } {
  let worst = { stage: 0, tag: null as Tag | null, instant: false };
  for (const [tag, th] of Object.entries(code.forbidden) as [Tag, Thresholds][]) {
    const c = tags[tag] ?? 0;
    if (!c) continue;
    let st = 0, instant = false;
    if (th[3] != null && c >= th[3]) { st = 3; instant = true; }
    else if (th[2] != null && c >= th[2]) st = 3;
    else if (th[1] != null && c >= th[1]) st = 2;
    else if (th[0] != null && c >= th[0]) st = 1;
    if (st > worst.stage) worst = { stage: st, tag, instant };
  }
  return worst;
}

/** 다음 단계까지 남은 값 (화면 표시용) */
export function nextThreshold(th: Thresholds, count: number): { label: string; remain: number } | null {
  const steps: [number | null, string][] = [[th[0], '경고'], [th[1], '근신'], [th[2], '파문'], [th[3], '즉시 파문']];
  const next = steps.filter(([v]) => v != null && v > count).sort((a, b) => a[0]! - b[0]!)[0];
  return next ? { label: next[1], remain: next[0]! - count } : null;
}

/** 다른 문파가 이 플레이어를 받아줄지 (파문 사유·성향·하산 횟수) */
export function canJoin(p: Player, sectId: string, ctx: { top10: boolean; secretFound: string[] }): { ok: boolean; reason?: string } {
  const sect = SECT[sectId];
  if (p.membership?.sectId === sectId) return { ok: false, reason: '이미 소속된 문파다' };
  if (p.membership) return { ok: false, reason: '지금 문파를 먼저 떠나야 한다' };
  const prev = p.expulsions.filter((e) => e.sectId === sectId);
  if (prev.some((e) => e.permanent) || (p.rejoinCount[sectId] ?? 0) >= 2 && prev.length >= 3) return { ok: false, reason: '영원히 받아주지 않는다' };
  if (prev.length) return { ok: false, reason: '파문한 문파다. 재가입 퀘스트를 마쳐야 한다' };
  if (sect.name === '천외천' && !ctx.top10) return { ok: false, reason: '천하십대고수에게만 초대장이 온다' };
  if (sect.name === '무명곡' && !ctx.secretFound.includes(sectId)) return { ok: false, reason: '이 골짜기를 찾을 길이 없다' };
  if (sect.name === '황실무고' && !p.pastSects.some((id) => ['금의위', '동창'].includes(SECT[id]?.name))) return { ok: false, reason: '금의위·동창 소속이 임무로만 들어갈 수 있다' };
  if (p.descents >= 3 && sect.align === 'orthodox') return { ok: false, reason: '하산을 너무 자주 해서 믿지 못한다' };

  // 파문 사유별 수용
  for (const e of p.expulsions) {
    const severe = ['kill_civilian', 'kill_samesect', 'kill_orthodox', 'betray', 'treason', 'apostasy'].includes(e.tag);
    if (e.tag === 'betray' && sect.align !== 'demonic') return { ok: false, reason: `배신으로 파문된 자는 받지 않는다` };
    if (sect.align === 'orthodox' && severe) return { ok: false, reason: `'${TAG_NAMES[e.tag]}'(으)로 파문된 기록이 있다` };
    if (sect.align === 'imperial' && e.tag === 'treason') return { ok: false, reason: '반역자는 받지 않는다' };
  }
  if (sect.align === 'orthodox' && p.alignment <= -30) return { ok: false, reason: '사악한 소문이 너무 많다' };
  if ((sect.align === 'unorthodox' || sect.align === 'demonic') && p.alignment >= 70) return { ok: false, reason: '정파의 냄새가 너무 짙다' };
  return { ok: true };
}

/** 정/사 성향에 태그가 미치는 영향 */
export const TAG_ALIGN: Partial<Record<Tag, number>> = {
  kill_civilian: -8, loot: -3, loot_assist: -2, relief: 2, chivalry: 2, betray: -5, mediate: 1, gov_inform: -1, treason: -3,
  poison: -1, demonic_art: -3, sorcery: -2, cult_expand: -2, hunt_orthodox: -2, kill_evil: 0.5, contract_break: -1, info_leak: -1, false_info: -1,
};

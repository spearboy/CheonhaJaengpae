// 강호 세력 판도: 문파마다 세력(힘)·영향력(힘 × 미치는 범위)을 셈하고,
// 플레이어가 속한 문파에 따라 다른 문파·저잣거리·의뢰인이 플레이어를 대하는 태도를 정한다.
// 저장 구조를 바꾸지 않도록 모두 세계 상태에서 그때그때 계산한다 (예전 저장도 그대로 쓴다).
import { HIDDEN_SECTS, REGION } from '../data/world';
import { SECT, SECTS } from './rules';
import type { Align, GameState, Player, SectData, World } from './types';

const PLAYER_ID = 'player';

const bare = (s: SectData) => s.name.replace(/\(.*\)/, '');

/** 문도 규모: 문파 인물 6명 밖에 거느린 문도·분타·상단의 크기 (설계 추정, 1 = 구파 평균) */
const SIZE: Record<string, number> = {
  소림사: 1.35, 무당파: 1.25, 개방: 1.4, 천마신교: 1.45, 금의위: 1.1, 동창: 1.0, 녹림: 1.0, 장강수로채: 0.95, 사도련: 1.0, 하오문: 0.85,
  천하표국: 0.8, 홍운상단: 0.75, 조방: 0.8, 남궁세가: 0.95, 제갈세가: 0.85, 사천당가: 0.9, 모용세가: 0.85, 혈교: 0.9, 일월신교: 0.85,
  포달랍궁: 0.8, 북해빙궁: 0.7, 소요파: 0.2, 고묘파: 0.25, 천외천: 0.15, 무명곡: 0.15,
};
const GROUP_SIZE: Record<string, number> = { ninesects: 1, clan: 0.75, orthodox: 0.6, unorthodox: 0.6, demonic: 0.7, neutral: 0.55, outland: 0.6, imperial: 0.7 };

/** 영향력이 미치는 범위: 구파·관부는 천하에, 새외는 제 땅에 머문다 */
const REACH: Record<string, number> = { ninesects: 1, imperial: 1, clan: 0.8, orthodox: 0.7, unorthodox: 0.75, demonic: 0.8, neutral: 0.75, outland: 0.45 };
const REACH_BY_NAME: Record<string, number> = { 천마신교: 0.95, 개방: 1.1, 하오문: 0.9, 천하표국: 0.9, 홍운상단: 0.9, 소요파: 0.3, 고묘파: 0.3 };

export const sizeOf = (s: SectData) => SIZE[bare(s)] ?? GROUP_SIZE[s.group] ?? 0.6;
export const reachOf = (s: SectData) => REACH_BY_NAME[bare(s)] ?? REACH[s.group] ?? 0.7;

/** 세력도에 드러나지 않는 문파 (숨은 세력) */
export const isHiddenSect = (s: SectData) => HIDDEN_SECTS.includes(s.name);

export interface SectPower {
  sectId: string;
  /** 세력: 문도 규모 + 고수 + 위상 + 천하십대고수 + 휘하 문파 */
  power: number;
  /** 영향력 = (세력/500)² × 500 × 범위 (+ 휘하 문파) */
  influence: number;
  /** 천하 영향력 중 차지하는 몫 (0~1) */
  share: number;
  rank: number;
  tier: Tier;
  parts: { size: number; masters: number; prestige: number; top10: number; vassals: number; absorbed: number };
  top10: number;
  /** 이 문파 휘하의 문파 (복속) */
  vassals: string[];
  /** 이 문파가 흡수해 없어진 문파 */
  absorbed: string[];
  /** 이 문파를 쥔 문파 (복속당했으면). 세력도에는 그 문파의 땅·세력으로 잡힌다 */
  lordId: string | null;
  /** 제 힘만의 세력 (휘하·흡수 몫을 뺀 것). 지역 패자를 가릴 때 쓴다 */
  base: number;
  members: number;
}

export type Tier = 'hegemon' | 'great' | 'regional' | 'minor' | 'fallen' | 'vassal';
export const TIER_NAME: Record<Tier, string> = { hegemon: '천하패권', great: '일대 세력', regional: '일방 세력', minor: '군소 문파', fallen: '봉문', vassal: '휘하' };

/** 세력 계산 (설계 추정치: 문도 규모 300 × 규모, 고수 = 경지² 합 ÷ 4 (우두머리 1.5배), 위상 0.3배, 십대고수 1인당 150) */
function rawPower(w: World, p: Player, s: SectData) {
  const st = w.sects[s.id];
  const empty = { size: 0, masters: 0, prestige: 0, top10: 0, vassals: 0, absorbed: 0 };
  if (!st || st.destroyed) return { power: 0, parts: empty, top10: 0, members: 0 };
  const members = Object.values(w.people).filter((x) => x.alive && x.sectId === s.id);
  let masters = 0;
  for (const m of members) masters += (m.stage * m.stage * (st.leaderId === m.id ? 1.5 : 1)) / 4;
  const playerIn = p.alive && p.membership?.sectId === s.id;
  if (playerIn) masters += (p.stage * p.stage * (st.leaderId === PLAYER_ID ? 1.5 : 1)) / 4;
  const top10 = w.top10.filter((id) => (id === PLAYER_ID ? playerIn : w.people[id]?.sectId === s.id)).length;
  const parts = { size: 300 * sizeOf(s) * (st.scale ?? 1), masters, prestige: st.fame * 0.3, top10: top10 * 150, vassals: 0, absorbed: 0 };
  let power = parts.size + parts.masters + parts.prestige + parts.top10;
  if (!st.leaderId) power *= 0.8; // 우두머리 공석
  return { power, parts, top10, members: members.length + (playerIn ? 1 : 0) };
}

/**
 * 흡수해 없어진 문파가 정복한 문파에 남기는 몫: 문도 규모의 80%와 위상의 절반 (추정치).
 * 그 문파의 고수들은 정복한 문파로 옮겨 가므로 '고수' 몫에 이미 들어 있다.
 */
export const absorbedPower = (w: World, s: SectData) => 300 * sizeOf(s) * 0.8 + (w.sects[s.id]?.fame ?? 0) * 0.15;
const absorbedInto = (w: World, s: SectData, lord: string) => {
  const st = w.sects[s.id];
  return !!st?.destroyed && st.conquest?.how === 'absorb' && st.conquest.by === lord;
};
const influenceOf = (power: number, s: SectData) => Math.pow(power / 500, 2) * 500 * reachOf(s);

/**
 * 모든 문파의 세력과 순위. 숨은 세력은 빠진다.
 * 복속한 문파의 세력·영향력은 모두 그 문파를 쥔 문파(lordId)의 것으로 잡힌다: 휘하 문파 자신의 영향력 몫은 0, 등급은 '휘하'.
 * 흡수한 문파는 문도 규모·위상 일부가 흡수한 문파의 세력에 더해진다.
 */
export function powerTable(w: World, p: Player): SectPower[] {
  const raw = new Map(SECTS.map((s) => [s.id, rawPower(w, p, s)]));
  const lordMap = new Map(SECTS.map((s) => [s.id, lordSectOf(w, s.id)]));
  const rows = SECTS.filter((s) => !isHiddenSect(s)).map((s) => {
    const r = raw.get(s.id)!;
    const alive = !w.sects[s.id]?.destroyed;
    const lordId = lordMap.get(s.id) ?? null;
    const vassals = alive ? SECTS.filter((v) => lordMap.get(v.id) === s.id).map((v) => v.id) : [];
    const absorbed = alive ? SECTS.filter((v) => v.id !== s.id && absorbedInto(w, v, s.id)) : [];
    const ab = absorbed.reduce((a, v) => a + absorbedPower(w, v), 0);
    const vp = vassals.reduce((a, v) => a + raw.get(v)!.power, 0);
    const vi = vassals.reduce((a, v) => a + influenceOf(raw.get(v)!.power, SECT[v]), 0);
    // 영향력은 세력에 비례하지 않고 더 가파르게 커진다 (큰 문파에 사람이 몰린다): (세력/500)² × 500 × 범위
    const own = lordId ? 0 : influenceOf(r.power + ab, s);
    return {
      sectId: s.id, power: r.power + ab + (lordId ? 0 : vp), influence: own + (lordId ? 0 : vi), share: 0, rank: 0, tier: 'minor' as Tier,
      parts: { ...r.parts, vassals: vp, absorbed: ab }, top10: r.top10, vassals, absorbed: absorbed.map((v) => v.id), lordId, base: r.power, members: r.members,
    };
  });
  const total = rows.reduce((a, x) => a + x.influence, 0) || 1;
  rows.sort((a, b) => b.influence - a.influence || b.power - a.power);
  rows.forEach((x, i) => {
    x.share = x.influence / total;
    x.rank = i + 1;
    x.tier = w.sects[x.sectId].destroyed ? 'fallen' : x.lordId ? 'vassal' : i < 5 ? 'hegemon' : i < 15 ? 'great' : i < 35 ? 'regional' : 'minor';
  });
  return rows;
}

/** 후속 세계에서 원본 인물의 문파에 복속한 문파의 vassalOf 값 */
export const sectLord = (sectId: string) => `sect:${sectId}`;

/** 플레이어가 우두머리인 문파 (없으면 null) */
export const playerLordSect = (w: World): string | null => SECTS.find((x) => w.sects[x.id]?.leaderId === PLAYER_ID && !w.sects[x.id].destroyed)?.id ?? null;

/**
 * 이 문파를 휘하에 둔 문파 (없으면 null).
 * 공성전 복속(conquest.by: 정복한 문파 id, 우두머리가 바뀌어도 이어진다), 플레이어가 우두머리인 문파('player'), 후속 세계의 원본 문파('sect:id').
 */
export function lordSectOf(w: World, sectId: string): string | null {
  const st = w.sects[sectId];
  if (!st || st.destroyed) return null;
  const v = st.vassalOf;
  const lord = st.conquest?.how === 'vassal' ? st.conquest.by : v === PLAYER_ID ? playerLordSect(w) : v?.startsWith('sect:') ? v.slice(5) : null;
  if (!lord || lord === sectId || !w.sects[lord] || w.sects[lord].destroyed) return null;
  return lord;
}

export const powerOf = (w: World, p: Player, sectId: string) => powerTable(w, p).find((x) => x.sectId === sectId) ?? null;

export type Bloc = 'orthodox' | 'unorthodox' | 'demonic' | 'neutral' | 'outland' | 'imperial';
export const BLOC_NAME: Record<Bloc, string> = { orthodox: '정파', unorthodox: '사파', demonic: '마교', neutral: '중립·상단', outland: '새외', imperial: '관부' };
export const BLOCS: Bloc[] = ['orthodox', 'unorthodox', 'demonic', 'neutral', 'outland', 'imperial'];

/** 진영별 천하 영향력 몫 */
export function blocShares(w: World, p: Player): { bloc: Bloc; share: number; top: string | null }[] {
  const rows = powerTable(w, p);
  return BLOCS.map((b) => {
    const mine = rows.filter((x) => SECT[x.sectId].align === b);
    return { bloc: b, share: mine.reduce((a, x) => a + x.share, 0), top: mine.find((x) => x.influence > 0)?.sectId ?? null };
  });
}

/** 지역 안 문파들의 세력 (본산이 그 지역인 문파). 첫째가 그 지역의 패자 */
export function regionPowers(w: World, p: Player, regionId: string, table = powerTable(w, p)) {
  return table.filter((x) => w.sects[x.sectId].regionId === regionId && x.power > 0).sort((a, b) => b.power - a.power);
}
/**
 * 그 지역을 쥔 문파. 본산이 그 지역인 문파들의 제 힘(base)을 그 문파를 쥔 쪽(복속이면 주인)에게 모으고,
 * 흡수해 없어진 그 지역 문파의 몫도 흡수한 문파에게 더한다. 가장 큰 쪽이 패자다.
 */
export function regionLeader(w: World, p: Player, regionId: string, table = powerTable(w, p)): string | null {
  const weight = new Map<string, number>();
  const add = (id: string, v: number) => weight.set(id, (weight.get(id) ?? 0) + v);
  for (const x of table) if (w.sects[x.sectId].regionId === regionId && x.base > 0) add(x.lordId ?? x.sectId, x.base);
  // 흡수한 문파: 흡수할 때의 제 힘 (그 고수들이 이제 흡수한 문파에 있다)
  for (const x of table) for (const a of x.absorbed) if (w.sects[a].regionId === regionId) add(x.sectId, w.sects[a].conquest?.power ?? absorbedPower(w, SECT[a]));
  let best: string | null = null, bv = 0;
  for (const [id, v] of weight) if (v > bv) { best = id; bv = v; }
  return best;
}

// ───────── 문파 사이의 관계와 플레이어를 대하는 태도 ─────────

/** 진영 사이의 기본 감정 (행 진영 문도가 열 진영 문도를 보는 눈. 설계 추정치) */
const AFFINITY: Record<Align, Record<Align, number>> = {
  orthodox: { orthodox: 20, unorthodox: -35, demonic: -60, neutral: 5, outland: -10, imperial: 5 },
  unorthodox: { orthodox: -30, unorthodox: 5, demonic: -10, neutral: 0, outland: 0, imperial: -25 },
  demonic: { orthodox: -55, unorthodox: -5, demonic: -10, neutral: 0, outland: 0, imperial: -40 },
  neutral: { orthodox: 5, unorthodox: 0, demonic: -10, neutral: 10, outland: 0, imperial: 0 },
  outland: { orthodox: -15, unorthodox: -5, demonic: -5, neutral: 0, outland: 5, imperial: -20 },
  imperial: { orthodox: 5, unorthodox: -25, demonic: -45, neutral: 5, outland: -20, imperial: 10 },
};

/** 이름난 맹우·숙적 (양쪽 같은 값) */
const PAIRS: [string, string, number][] = [
  ['소림사', '무당파', 25], ['화산파', '종남파', -30], ['금의위', '동창', -20], ['개방', '하오문', -20], ['남궁세가', '모용세가', -15],
  ['사천당가', '독문', -25], ['아미파', '청성파', 15], ['소림사', '천마신교', -25], ['장강수로채', '조방', -25], ['녹림', '천하표국', -30],
  ['명교', '천마신교', -20], ['일월신교', '천마신교', -15], ['천기각', '제갈세가', 15], ['의선문', '귀왕곡', -20], ['포달랍궁', '서역마승문', 15],
];
const PAIR = new Map<string, number>();
for (const [a, b, v] of PAIRS) { PAIR.set(`${a}|${b}`, v); PAIR.set(`${b}|${a}`, v); }

/** 두 문파 사이의 감정 (−100~100). 같은 문파면 100 */
export function sectAffinity(w: World, a: string, b: string): number {
  if (a === b) return 100;
  const A = SECT[a], B = SECT[b];
  let v = AFFINITY[A.align][B.align] + (PAIR.get(`${bare(A)}|${bare(B)}`) ?? 0);
  if (A.group === 'ninesects' && B.group === 'ninesects') v += 5; // 구파일방의 연대
  if (w.sects[a]?.vassalOf && w.sects[a].vassalOf === w.sects[b]?.vassalOf) v += 20;
  return Math.max(-100, Math.min(100, v));
}

export type Attitude = 'welcome' | 'friendly' | 'neutral' | 'cold' | 'hostile';
export const ATTITUDE_NAME: Record<Attitude, string> = { welcome: '환대', friendly: '호의', neutral: '보통', cold: '냉대', hostile: '적대' };
export const attitudeOf = (v: number): Attitude => (v >= 40 ? 'welcome' : v >= 15 ? 'friendly' : v > -15 ? 'neutral' : v > -40 ? 'cold' : 'hostile');

export interface Stance {
  value: number;
  attitude: Attitude;
  /** 왜 그런 태도인지 (화면 설명용) */
  reasons: string[];
}

/** 플레이어 소속 문파의 위세 (0~1): 천하 영향력 순위가 높을수록 크다 */
export function cloutOf(w: World, p: Player, table = powerTable(w, p)): number {
  const m = p.membership;
  if (!m) return 0;
  const row = table.find((x) => x.sectId === m.sectId);
  if (!row || row.influence <= 0) return 0;
  return Math.max(0, Math.min(1, 1 - (row.rank - 1) / 30));
}

/** 문파 하나가 플레이어를 대하는 태도 */
export function stanceOf(w: World, p: Player, sectId: string, table = powerTable(w, p)): Stance {
  const st = w.sects[sectId];
  const reasons: string[] = [];
  let v = 0;
  const rel = Math.round(st?.relation ?? 0);
  if (rel) { v += rel; reasons.push(`그대와 쌓인 일 ${rel > 0 ? '+' : ''}${rel}`); }
  const m = p.membership;
  if (m) {
    const mine = SECT[m.sectId];
    if (m.sectId === sectId) {
      const r = 50 + m.rank * 10;
      v += r; reasons.push(`같은 문파 +${r}`);
    } else {
      const aff = sectAffinity(w, sectId, m.sectId);
      if (aff) { v += aff; reasons.push(`${mine.name}과(와)의 사이 ${aff > 0 ? '+' : ''}${aff}`); }
      // 위세: 큰 문파의 이름은 우호적인 쪽에는 존중을, 적대적인 쪽에는 경계(태도는 그대로)를 부른다
      const clout = cloutOf(w, p, table);
      if (aff >= 0 && clout > 0.3) { const c = Math.round(clout * 12); v += c; reasons.push(`${mine.name}의 위세 +${c}`); }
    }
    if (st?.vassalOf === PLAYER_ID && m.rank === 3) { v += 40; reasons.push('그대의 휘하 +40'); }
  } else {
    // 무소속: 명성과 성향이 소속을 대신한다
    const al = SECT[sectId].align;
    if (p.fame >= 200 && p.alignment >= 50) { const x = Math.round(AFFINITY[al].orthodox / 2); if (x) { v += x; reasons.push(`협객이라는 소문 ${x > 0 ? '+' : ''}${x}`); } }
    else if (p.fame >= 200 && p.alignment <= -50) { const x = Math.round(AFFINITY[al].unorthodox / 2); if (x) { v += x; reasons.push(`악명 ${x > 0 ? '+' : ''}${x}`); } }
    else reasons.push('소속 없는 낭인');
  }
  // 그 문파에서 파문당한 자
  const ex = p.expulsions.filter((e) => e.sectId === sectId).length;
  if (ex) { v -= 30 * ex; reasons.push(`이 문파에서 파문 −${30 * ex}`); }
  v = Math.max(-100, Math.min(100, Math.round(v)));
  return { value: v, attitude: attitudeOf(v), reasons };
}

export interface RegionTreatment {
  regionId: string;
  /** 그 지역을 쥔 문파 (없으면 null) */
  leaderId: string | null;
  stance: Stance;
  /** 내 문파의 본거지인가 */
  home: boolean;
  /** 저잣거리 값 배율 (0.75~1.35) */
  priceMult: number;
  /** 의뢰 보수 배율 */
  rewardMult: number;
}

/** 한 지역 사람들(장사치·의뢰인)이 플레이어를 대하는 태도: 그 지역 패자의 태도를 따르고, 내 문파의 위세가 더해진다 */
export function regionTreatment(w: World, p: Player, regionId: string, table = powerTable(w, p)): RegionTreatment {
  const leaderId = regionLeader(w, p, regionId, table);
  const home = !!p.membership && w.sects[p.membership.sectId]?.regionId === regionId && !w.sects[p.membership.sectId].destroyed;
  const base = leaderId ? stanceOf(w, p, leaderId, table) : { value: 0, attitude: 'neutral' as Attitude, reasons: ['이 땅을 쥔 문파가 없다'] };
  let v = base.value * 0.7;
  const reasons = leaderId ? base.reasons.map((x) => `${SECT[leaderId].name}: ${x}`) : [...base.reasons];
  if (home && leaderId !== p.membership?.sectId) { v += 20; reasons.push('내 문파의 본거지 +20'); }
  // 양민은 마교 문도를 두려워해 겉으로는 굽실거리되 값은 올려 부른다 (거래를 꺼림)
  if (p.membership && SECT[p.membership.sectId].align === 'demonic' && !REGION[regionId]?.outland && !home) { v -= 10; reasons.push('마교 문도를 꺼리는 민심 −10'); }
  v = Math.max(-100, Math.min(100, Math.round(v)));
  const stance: Stance = { value: v, attitude: attitudeOf(v), reasons };
  const clout = cloutOf(w, p, table);
  const priceMult = Math.max(0.75, Math.min(1.35, 1 - v / 300 - (v > 0 ? clout * 0.05 : 0)));
  const rewardMult = Math.max(0.8, Math.min(1.25, 1 + v / 400));
  return { regionId, leaderId, stance, home, priceMult: Math.round(priceMult * 100) / 100, rewardMult: Math.round(rewardMult * 100) / 100 };
}

/** 값에 지역 배율을 매긴다 (최소 1냥) */
export const priced = (base: number, mult: number) => Math.max(1, Math.round(base * mult));

/** 지금 있는 지역의 저잣거리 값 배율 */
export const shopMult = (s: GameState) => regionTreatment(s.world, s.player, s.player.regionId).priceMult;

/** 지역 사람들이 건네는 말의 종류 (dialogue.ts SECT_TALK) */
export function talkKindOf(w: World, p: Player, sectId: string, table = powerTable(w, p)): import('./dialogue').TalkKind {
  if (p.membership?.sectId === sectId) return 'same';
  const st = stanceOf(w, p, sectId, table);
  if (!p.membership && st.attitude === 'neutral') return 'loner';
  return st.attitude;
}

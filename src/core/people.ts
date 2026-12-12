// 인물 생성: NPC 무공 생성, NPC 병기, 기본 능력치
import { FAMILY_WEAPON, type WeaponGrade, type WeaponKind } from '../data/weapons';
import { personName, rollGender, uniqueName } from './names';
import type { Rng } from './rng';
import { ART, ARTS, MISC_ARTS, commonArtsOfSect, realmIndex, statCap, tierOf, type Tier } from './rules';
import type { ArtData, Fighter, KnownArt, Loadout, Person, Special, Stats, Talent, Weapon } from './types';

/** 성별·문파를 따지지 않는 평범한 이름 (예전 호출부 호환) */
export const randomName = (r: Rng, gender: 'm' | 'f' = 'm') => personName(r, { sectId: null, role: 'wanderer', gender });

/** 경지별 최고 무공 등급 확률 (기획서 'NPC 무공 생성') */
const TIER_TABLE: [number, [Tier, number][], [number, number]][] = [
  [1, [['misc', 40], ['basic', 55], ['core', 5]], [20, 70]],
  [2, [['misc', 10], ['basic', 55], ['core', 30], ['coreUp', 5]], [40, 90]],
  [4, [['basic', 25], ['core', 50], ['coreUp', 20], ['secret', 5]], [60, 100]],
  [6, [['core', 45], ['coreUp', 35], ['secret', 20]], [80, 100]],
  [7, [['core', 20], ['coreUp', 45], ['secret', 35]], [90, 100]],
  [8, [['coreUp', 30], ['secret', 70]], [100, 100]],
];
function tierRow(stage: number) {
  const r = realmIndex(stage);
  return TIER_TABLE.find(([max]) => r <= max)!;
}

const isAttack = (a: ArtData) => a.family !== 'mind' && a.family !== 'movement';
export const tierRank: Record<Tier, number> = { misc: 0, basic: 1, core: 2, coreUp: 3, secret: 4 };

/** 문파에서 그 등급(없으면 가장 가까운 아래 등급) 무공을 고른다 */
function pickArt(r: Rng, pool: ArtData[], want: Tier, filter: (a: ArtData) => boolean): ArtData | null {
  for (let t = tierRank[want]; t >= 0; t--) {
    const c = pool.filter((a) => filter(a) && tierRank[tierOf(a)] === t);
    if (c.length) return r.pick(c);
  }
  // 등급을 맞출 수 없으면 위로
  const any = pool.filter(filter);
  return any.length ? r.pick(any) : null;
}

/** 무공 생성 옵션 (의뢰 상대용): 최소 등급, 문파 대신 쓸 무공 풀, 바라는 계열 */
export interface ArtOpts { minTier?: Tier; pool?: ArtData[]; family?: ArtData['family'] }

export function npcArts(r: Rng, stage: number, sectId: string | null, role: Person['role'], o: ArtOpts = {}): { arts: KnownArt[]; loadout: Loadout } {
  const row = tierRow(stage);
  let tier: Tier = r.weighted(row[1]);
  let [mMin, mMax] = row[2];
  if (role === 'leader') { tier = r.chance(0.4) ? 'secret' : 'coreUp'; mMin = Math.max(mMin, 90); }
  if (role === 'ascended') { tier = r.chance(0.7) ? 'secret' : 'coreUp'; mMin = mMax = 100; }
  if (o.minTier && tierRank[tier] < tierRank[o.minTier]) { tier = o.minTier; mMin = Math.max(mMin, 70); }
  const pool = o.pool ?? (sectId ? [...commonArtsOfSect(sectId), ...MISC_ARTS] : MISC_ARTS);
  // 바라는 계열에 그 등급 무공이 없으면 계열을 포기하고 등급을 맞춘다
  const byFamily = o.family ? pickArt(r, pool, tier, (a) => isAttack(a) && a.family === o.family) : null;
  const atk = (byFamily && tierRank[tierOf(byFamily)] >= tierRank[tier] - 1 ? byFamily : pickArt(r, pool, tier, isAttack)) ?? MISC_ARTS[0];
  const mind = pickArt(r, pool, tier, (a) => a.family === 'mind') ?? MISC_ARTS.find((a) => a.family === 'mind')!;
  const move = (sectId || o.pool) && r.chance(0.5) ? pickArt(r, pool, tier, (a) => a.family === 'movement') : null;
  const atk2 = r.chance(0.5) ? pickArt(r, pool, 'basic', (a) => isAttack(a) && a.id !== atk.id) : null;
  const m = () => Math.min(100, r.int(mMin, mMax));
  const arts: KnownArt[] = [{ artId: atk.id, mastery: m() }, { artId: mind.id, mastery: m() }];
  if (move) arts.push({ artId: move.id, mastery: m() });
  if (atk2) arts.push({ artId: atk2.id, mastery: m() });
  return {
    arts,
    loadout: { attack: [atk.id, atk2?.id ?? null], move: move?.id ?? null, mind: mind.id, conds: [{ when: 'hp30', act: 'recover' }] },
  };
}

/** NPC 병기 등급 확률 (기획서 'NPC 병기') */
const WEAPON_TABLE: [number, [WeaponGrade, number][]][] = [
  [1, [[0, 80], [1, 20]]],
  [2, [[0, 40], [1, 50], [2, 10]]],
  [4, [[1, 40], [2, 50], [3, 10]]],
  [6, [[2, 50], [3, 50]]],
  [8, [[2, 25], [3, 75]]],
];
let uidSeq = 0;
export const newUid = (r: Rng) => `w${Date.now().toString(36)}${(uidSeq++).toString(36)}${r.int(0, 1e6).toString(36)}`;

export function npcWeapons(r: Rng, f: Fighter, role: Person['role']): { weapon: Weapon | null; shield: Weapon | null } {
  const atk = f.loadout.attack[0] ? ART[f.loadout.attack[0]] : null;
  const kind = atk ? FAMILY_WEAPON[atk.family] : undefined;
  if (!kind) return { weapon: null, shield: null };
  const rIdx = realmIndex(f.stage);
  let grade = r.weighted(WEAPON_TABLE.find(([max]) => rIdx <= max)![1]);
  if (role === 'leader' || role === 'ascended' || role === 'guardian') grade = 3;
  const alt: Partial<Record<WeaponKind, WeaponKind[]>> = { sword: ['sword', 'sword', 'dualsword', 'greatsword'], blade: ['blade', 'blade', 'glaive'], spear: ['spear', 'staff', 'whip'], gauntlet: ['gauntlet', 'tonfa'] };
  const k = alt[kind] ? r.pick(alt[kind]!) : kind;
  const weapon: Weapon = { uid: newUid(r), kind: k, grade };
  const oneHand = ['sword', 'blade', 'spear', 'dagger', 'fan', 'whip'].includes(k);
  const shield: Weapon | null = oneHand && r.chance(0.25) ? { uid: newUid(r), kind: 'shield', grade } : null;
  return { weapon, shield };
}

export const zeroSpecial = (): Special => ({ sense: 0, intuition: 0, aura: 0, alert: 0, bone: 0 });

/**
 * 그 단계 NPC의 평균 능력치 비율(상한 대비). 삼류 초입은 갓 입문한 수준(약 12%), 8단계(일류 완숙)부터 약 85%.
 * 예전 곡선은 10단계에야 ~75%여서, 한 단계 안에서 상한의 95%까지 수련하는 플레이어보다 같은 경지 적이
 * 20~35% 약했다 (balance.test.ts 참고). 의뢰 상대는 여기에 더해 game.ts makeEnemy가 플레이어 수련도에 맞춘다.
 */
export const typicalFill = (stage: number) => Math.min(0.86, 0.015 + 0.105 * stage);

/** 경지에 맞는 NPC 능력치. 같은 경지 안에서도 수련 정도가 ±12%쯤 갈린다 */
export function npcStats(r: Rng, stage: number, focus: 'outer' | 'inner' = r.chance(0.5) ? 'outer' : 'inner'): Stats {
  const cap = statCap(stage) * typicalFill(stage);
  const v = (lo: number, hi: number) => Math.round(Math.min(statCap(stage), cap * r.range(lo, hi)));
  return focus === 'outer'
    ? { con: v(0.92, 1.1), str: v(0.92, 1.1), agi: v(0.88, 1.06), int: v(0.7, 0.95), qi: v(0.82, 1.0), luck: r.int(5, 20) }
    : { con: v(0.86, 1.02), str: v(0.82, 1.0), agi: v(0.88, 1.06), int: v(0.88, 1.06), qi: v(0.95, 1.1), luck: r.int(5, 20) };
}

export function npcSpecial(r: Rng, stage: number, age: number): Special {
  const base = realmIndex(stage) * 12;
  const vet = age >= 50 ? Math.min(80, (age - 49) * 4) : 0;
  const v = () => Math.min(300, Math.max(0, Math.round(base * r.range(0.5, 1.3) + vet)));
  return { sense: v(), intuition: v(), aura: v(), alert: v(), bone: v() };
}

export function makePerson(
  r: Rng, id: string,
  opts: { stage: number; sectId: string | null; role: Person['role']; age: number; month: number; name?: string; alignment?: number; arts?: ArtOpts; gender?: 'm' | 'f'; regionId?: string; taken?: Set<string> },
): Person {
  const { arts, loadout } = npcArts(r, opts.stage, opts.sectId, opts.role, opts.arts);
  const gender = opts.gender ?? (opts.role === 'beast' ? 'm' : rollGender(r, opts.sectId, opts.role));
  const talent: Talent = r.weighted([[1, 60], [1.2, 28], [1.5, 10], [2, 2]] as const);
  const p: Person = {
    id, name: opts.name ?? uniqueName(r, { sectId: opts.sectId, role: opts.role, gender, regionId: opts.regionId }, opts.taken), gender, stage: opts.stage, stats: npcStats(r, opts.stage), special: npcSpecial(r, opts.stage, opts.age),
    arts, loadout, weapon: null, shield: null, sectId: opts.sectId, role: opts.role,
    birthMonth: opts.month - (opts.age - 15) * 12 - r.int(0, 11), lifespan: r.int(60, 80), talent,
    alignment: opts.alignment ?? 0, fame: 0, alive: true, wins: 0, losses: 0, agingShift: 0,
  };
  Object.assign(p, npcWeapons(r, p, opts.role));
  if (opts.role === 'ascended') p.peakLock = 54;
  return p;
}

/** 경지별 그럴듯한 나이 */
export function ageForStage(r: Rng, stage: number) {
  const ri = realmIndex(stage);
  const base = [18, 24, 30, 38, 46, 55, 65, 80, 90][ri];
  return Math.max(16, Math.round(base + r.range(-6, 12)));
}

export const ATTACK_FILTER = isAttack;
export { ARTS };

/**
 * 우두머리 전용 무공을 NPC 우두머리에게 준다 (천마신교 교주: 천마검공·천마강림).
 * 바탕 심법(천마신공)이 없으면 함께 주고, 검공을 주 무공·천마신공을 심법으로 둔다. 숙련도는 90.
 */
export function teachLeaderArts(p: Person) {
  const list = ARTS.filter((a) => a.leaderOnly && a.sectId === p.sectId);
  if (!list.length) return;
  const give = (id: string) => { if (!p.arts.some((k) => k.artId === id)) p.arts.push({ artId: id, mastery: 90 }); };
  for (const a of list) {
    if (a.requires) { give(a.requires); p.loadout.mind = a.requires; }
    give(a.id);
    if (!a.form && a.family !== 'mind' && a.family !== 'movement') p.loadout.attack[0] = a.id;
  }
}

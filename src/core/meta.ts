// 저장, 명예의 전당, 회차·후속 세계, 무한의 탑 (기획서 '회차 플레이와 후속 세계', '캐릭터 슬롯과 명예의 전당', '무한의 탑')
import { LEGEND } from '../data/weapons';
import { REGIONS } from '../data/world';
import { battle } from './combat';
import { ENDINGS } from './endings';
import { PLAYER_ID, createPlayer, rollConstitution } from './game';
import { Rng } from './rng';
import { ART, SECT, SECTS, START_AGE, ageOf, artsOfSect, leaderTitle, monthOf, realmIndex, realmName, sectByName, statCap } from './rules';
import { agePerson } from './sim';
import { hideGuide, initGuide } from './guide';
import { HALL_KEY, readKey, slotKey, writeKey } from './storage';
import { chronicle, notify } from './state';
import type { EndingId, GameState, Person, Player } from './types';
import { computeTop10, createWorld } from './worldgen';
import { isHiddenSect, sectLord } from './power';

export const SAVE_VERSION = 1;
export const SLOTS = 3;
export const HALL_SIZE = 10;

export interface HallEntry {
  id: string;
  name: string;
  nickname: string | null;
  title: string | null;
  age: number;
  stage: number;
  sectName: string | null;
  arts: { name: string; mastery: number }[];
  titles: string[];
  endings: EndingId[];
  alignment: number;
  fame: number;
  generation: 1 | 2;
  worldOf?: string; // "○○의 세계에서 활동"
  registeredAt: string; // 게임 날짜
  person: Person; // 후속 세계에 NPC로 넣을 스냅숏
  history: string[];
  legends: string[];
  alive: boolean;
  tower: number;
  /** 원본 세계가 끝날 때의 강호 판도 (예전 기록에는 없다) */
  realm?: RealmLegacy;
}

/** 후속 세계로 이어지는 원본 세계의 판도 */
export interface RealmLegacy {
  /** 기록을 남긴 해 (후속 세계는 이 해로부터 30년 뒤) */
  endYear: number;
  /** 원본 인물이 이끌던(또는 속했던) 문파. 휘하 문파는 후속 세계에서 이 문파 밑에 남는다 */
  lordSectId: string | null;
  /** 봉문한 문파 */
  destroyed: string[];
  /** 원본 인물에게 복속한 문파 */
  vassals: string[];
  /** 문파 위상 (0~1000) */
  fame: Record<string, number>;
  /** 공성전으로 흡수돼 없어진 문파 → 흡수한 문파 (destroyed에도 들어 있다. 예전 기록에는 없다) */
  absorbed?: Record<string, string>;
}

/** 후속 세계까지 흐르는 세월 */
export const SEQUEL_YEARS = 30;

export interface SlotMeta {
  slot: number;
  name: string;
  stage: number;
  age: number;
  date: string;
  alive: boolean;
  savedAt: number;
}


/** 저장할 모양으로 바꾼다. 한 번 뿐인 알림과 직전 전투는 남기지 않는다 */
export function toSaveData(s: GameState): GameState {
  return JSON.parse(JSON.stringify({ ...s, version: SAVE_VERSION, notices: [], lastBattle: null }));
}

/** 저장 데이터(브라우저 저장소나 내보낸 파일)를 검사하고 지금 판으로 올린다. 못 쓰는 데이터면 이유를 담아 던진다 */
export function fromSaveData(raw: unknown): GameState {
  const g = raw as Partial<GameState> | null;
  if (!g || typeof g !== 'object' || !g.player || typeof g.player !== 'object' || !g.world || typeof g.world !== 'object') throw new Error('천하쟁패 세이브 형식이 아니다');
  const v = typeof g.version === 'number' ? g.version : 0;
  if (v > SAVE_VERSION) throw new Error(`더 새 버전 게임의 세이브다 (세이브 ${v}판, 게임 ${SAVE_VERSION}판)`);
  return migrate(g as GameState);
}

/** 내보내기 파일 내용 */
export const exportSaveText = (s: GameState) => JSON.stringify(toSaveData(s));
/** 내보낸 파일을 읽는다. 슬롯 번호는 넣을 자리에 맞춘다 */
export function importSaveText(text: string, slot: number): GameState {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('JSON 파일이 아니다'); }
  const g = fromSaveData(raw);
  g.slot = slot;
  return g;
}

export async function saveGame(s: GameState) {
  await writeKey(slotKey(s.slot), toSaveData(s));
}
export async function loadGame(slot: number): Promise<GameState | null> {
  const g = await readKey(slotKey(slot));
  return g ? fromSaveData(g) : null;
}
export async function deleteSlot(slot: number) { await writeKey(slotKey(slot), null); }
export async function slotList(): Promise<(SlotMeta | null)[]> {
  const out: (SlotMeta | null)[] = [];
  for (let i = 0; i < SLOTS; i++) {
    const g = (await readKey(slotKey(i))) as GameState | undefined;
    out.push(g ? slotMetaOf(g, i) : null);
  }
  return out;
}
/** 슬롯 목록·충돌 창에 보일 요약 */
export function slotMetaOf(g: GameState, slot = g.slot): SlotMeta {
  return { slot, name: g.player.name, stage: g.player.stage, age: ageOf(g.player, monthOf(g.world.day)), date: `${g.world.startYear + Math.floor(monthOf(g.world.day) / 12)}년`, alive: g.player.alive && !g.player.retired, savedAt: g.playMs };
}

/**
 * 판 올리기. MIGRATIONS[n]은 n판 세이브를 n+1판으로 바꾼다.
 * 저장 구조를 바꿀 때는 SAVE_VERSION을 올리고 여기에 한 단계를 더한다.
 * (0판 = version이 없던 세이브)
 */
const MIGRATIONS: Record<number, (g: GameState) => void> = {
  0: () => {},
};

function migrate(g: GameState): GameState {
  let v = typeof g.version === 'number' ? g.version : 0;
  for (; v < SAVE_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`${v}판 세이브를 올리는 방법이 없다`);
    step(g);
  }
  g.version = SAVE_VERSION;
  // 판을 올리지 않고 덧붙인 필드의 기본값 (같은 1판 안에서 생긴 것들이라 늘 채운다)
  g.notices ??= [];
  g.log ??= [];
  g.player.beatStrongest ??= [];
  g.player.secretFound ??= [];
  g.player.gender ??= 'm';
  return g;
}

export async function hallList(): Promise<HallEntry[]> { return ((await readKey(HALL_KEY)) as HallEntry[] | undefined) ?? []; }
async function saveHall(h: HallEntry[]) { await writeKey(HALL_KEY, h); }

/** 진행 중인 후속 세계가 있는 원본은 지우거나 덮어쓸 수 없다 */
export async function sequelActive(hallId: string) {
  for (let i = 0; i < SLOTS; i++) {
    const g = (await readKey(slotKey(i))) as GameState | undefined;
    if (g?.player.sequelOf === hallId) return true;
  }
  return false;
}

export function snapshot(s: GameState): Omit<HallEntry, 'id'> {
  const p = s.player;
  const m = monthOf(s.world.day);
  return {
    name: p.name, nickname: p.nickname, title: p.mainTitle, age: ageOf(p, m), stage: p.stage, sectName: p.sectId ? SECT[p.sectId].name : p.pastSects.length ? `${SECT[p.pastSects[p.pastSects.length - 1]].name} 출신` : null,
    arts: p.arts.map((k) => ({ name: ART[k.artId]?.name ?? k.artId, mastery: Math.round(k.mastery) })), titles: [...p.titles], endings: [...p.endings], alignment: Math.round(p.alignment),
    fame: p.fame, generation: p.generation, worldOf: p.originWorldName, registeredAt: `${s.world.startYear + Math.floor(m / 12)}년 ${(m % 12) + 1}월`,
    person: JSON.parse(JSON.stringify({ ...p, activeQuests: [], inventory: [] })) as Person,
    history: s.world.chronicle.filter((c) => c.player || c.major).slice(0, 40).map((c) => `${s.world.startYear + Math.floor(c.month / 12)}년: ${c.text}`),
    legends: Object.entries(s.world.legendOwner).filter(([, o]) => o === PLAYER_ID).map(([id]) => id), alive: p.alive, tower: p.tower.best,
    realm: realmOf(s),
  };
}

/** 지금 강호 판도를 후속 세계에 넘길 모양으로 적는다 */
function realmOf(s: GameState): RealmLegacy {
  const w = s.world, p = s.player;
  const led = SECTS.find((x) => w.sects[x.id].leaderId === PLAYER_ID && !w.sects[x.id].destroyed)?.id ?? null;
  const ids = SECTS.map((x) => x.id);
  return {
    endYear: w.startYear + Math.floor(monthOf(w.day) / 12),
    lordSectId: led ?? (p.membership && !w.sects[p.membership.sectId].destroyed ? p.membership.sectId : null),
    destroyed: ids.filter((id) => w.sects[id].destroyed),
    vassals: ids.filter((id) => w.sects[id].vassalOf === PLAYER_ID && !w.sects[id].destroyed),
    fame: Object.fromEntries(ids.map((id) => [id, Math.round(w.sects[id].fame)])),
    absorbed: Object.fromEntries(ids.flatMap((id) => { const c = w.sects[id].conquest; return c?.how === 'absorb' && w.sects[id].destroyed ? [[id, c.by]] : []; })),
  };
}

/** 원본 세계가 천하를 모두 손에 넣었는가: 숨은 세력을 뺀 모든 문파가 원본의 문파이거나, 그 휘하이거나, 봉문했다 */
export function realmUnified(realm: RealmLegacy | undefined): boolean {
  if (!realm?.lordSectId) return false;
  const gone = new Set([...realm.destroyed, ...realm.vassals, realm.lordSectId]);
  return SECTS.filter((x) => !isHiddenSect(x)).every((x) => gone.has(x.id));
}

/** 후속 세계에서 이 문파는 어떤 처지로 시작하나 (새 인물 화면에 보여 준다) */
export function sequelSectState(entry: HallEntry, sectId: string): 'free' | 'lord' | 'vassal' | 'sealed' | 'remnant' {
  const r = entry.realm;
  if (!r) return 'free';
  if (sectId === r.lordSectId) return 'lord';
  const unified = realmUnified(r);
  if (r.destroyed.includes(sectId)) return unified ? 'remnant' : 'sealed';
  if (r.vassals.includes(sectId)) return unified ? 'remnant' : 'vassal';
  return 'free';
}

/** 원본이 기록을 남긴 해. 예전 기록은 '1380년 3월' 같은 글에서 읽는다 */
function endYearOf(entry: HallEntry): number | null {
  if (entry.realm) return entry.realm.endYear;
  const m = /^(\d+)년/.exec(entry.registeredAt ?? '');
  return m ? Number(m[1]) : null;
}

/** 전당 등록. replaceId가 있으면 그 기록을 갱신 */
export async function registerHall(s: GameState, replaceId?: string): Promise<string | null> {
  const hall = await hallList();
  const entry: HallEntry = { id: replaceId ?? `h${Date.now().toString(36)}`, ...snapshot(s) };
  if (replaceId) {
    if (await sequelActive(replaceId)) return '이 기록의 후속 세계가 진행 중이라 덮어쓸 수 없다';
    const i = hall.findIndex((h) => h.id === replaceId);
    if (i < 0) return '그런 기록이 없다';
    hall[i] = entry;
  } else {
    if (hall.length >= HALL_SIZE) return '명예의 전당이 가득 찼다. 기록 하나를 지우거나 덮어써야 한다';
    hall.push(entry);
  }
  await saveHall(hall);
  s.player.hallId = entry.id;
  notify(s, '명예의 전당', `${s.player.name}의 지금 모습을 명예의 전당에 새겼다.`, 'good');
  return null;
}

export async function deleteHall(id: string): Promise<string | null> {
  if (await sequelActive(id)) return '이 기록의 후속 세계가 진행 중이라 지울 수 없다';
  await saveHall((await hallList()).filter((h) => h.id !== id));
  return null;
}

// ───────── 새 게임 ─────────
export function newGame(slot: number, opts: { name: string; origin: Player['origin']; constitution?: string; seed?: number; regionId?: string }): GameState {
  const seed = opts.seed ?? (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  const world = createWorld(seed);
  const r = new Rng(seed ^ 0x9e3779b9);
  const player = createPlayer(r, { name: opts.name, origin: opts.origin, constitution: opts.constitution ?? rollConstitution(r), regionId: opts.regionId ?? 'henan', month: 0 });
  world.rng = r.state;
  const s: GameState = { version: SAVE_VERSION, slot, player, world, notices: [], log: [], settings: { speed: 1, paused: false }, playMs: 0 };
  chronicle(s, `${player.name}이(가) 열다섯 나이로 강호에 첫발을 디뎠다.`, false, true);
  initGuide(s);
  return s;
}

/** A. 같은 캐릭터로 이어하기: 무공 2개(핵심 1, 기본 1), 경지 절반, 능력치 30%. 명성·관계·파문 기록·성향 초기화 */
export function newGamePlus(prev: GameState, slot: number, keepArtIds: string[]): GameState {
  const s = newGame(slot, { name: prev.player.name, origin: prev.player.origin, constitution: prev.player.constitution ?? 'none', regionId: 'henan' });
  hideGuide(s); // 엔딩을 본 사람에게는 첫 플레이 가이드를 띄우지 않는다
  const p = s.player, o = prev.player;
  p.gender = o.gender;
  p.constitutionRevealed = o.constitutionRevealed; // 같은 사람이니 이미 아는 체질은 그대로 안다
  p.stage = Math.max(1, Math.floor(o.stage / 2));
  for (const k of ['con', 'str', 'agi', 'int', 'qi'] as const) p.stats[k] = Math.max(p.stats[k], Math.round(o.stats[k] * 0.3));
  p.stats.luck = o.stats.luck;
  p.talent = o.talent;
  p.endings = [...o.endings];
  p.titles = o.titles.filter((t) => ['무림대회 우승', '천하제일인', '천하십대고수', '등선자'].includes(t));
  p.ngPlus = o.ngPlus + 1;
  p.tower = { ...o.tower };
  p.silver += 100;
  for (const id of keepArtIds.slice(0, 2)) {
    const k = o.arts.find((a) => a.artId === id);
    if (k) p.arts.push({ artId: id, mastery: k.mastery });
  }
  for (const k of p.arts) {
    const a = ART[k.artId];
    if (a.family === 'mind') { if (!a.form) p.loadout.mind = k.artId; }
    else if (a.family === 'movement') p.loadout.move = k.artId;
    else p.loadout.attack[0] ??= k.artId;
  }
  chronicle(s, `${p.name}이(가) ${p.ngPlus + 1}번째 삶을 시작했다.`, false, true);
  return s;
}

/** B. 후속 세계: 원본이 기록을 남긴 때로부터 30년 뒤. 원본은 30살 더 먹은 NPC로 등장하고, 강호 판도(봉문·복속)는 그대로 이어진다.
 *  sectId: 새 인물이 고른 시작 문파. 원본이 천하를 모두 손에 넣은 세계라면 그 문파는 명맥만 남은 채 다시 일어선다 */
export function newSequel(entry: HallEntry, slot: number, opts: { name: string; origin: Player['origin']; constitution?: string; sectId?: string | null }): GameState {
  const s = newGame(slot, { name: opts.name, origin: opts.origin, constitution: opts.constitution });
  hideGuide(s);
  const w = s.world;
  const p = s.player;
  p.generation = 2;
  p.sequelOf = entry.id;
  p.originWorldName = `${entry.name}의 세계`;
  const endYear = endYearOf(entry);
  w.startYear = (endYear ?? w.startYear) + SEQUEL_YEARS;
  // 원본을 NPC로 넣는다
  const o: Person = JSON.parse(JSON.stringify(entry.person));
  o.id = `n${w.nextId++}`;
  o.role = 'origin';
  const sect = entry.sectName ? sectByName(entry.sectName.replace(/ 출신$/, '')) : null;
  o.sectId = sect && entry.sectName && !entry.sectName.endsWith('출신') ? sect.id : null;
  // 원본이 기록을 남길 때의 나이 + 30살. 예전 기록(나이 없음)은 스냅숏의 출생 달로 셈한다
  const baseAge = typeof entry.age === 'number' ? entry.age : ageOf(o, 0);
  o.birthMonth = -(baseAge + SEQUEL_YEARS - START_AGE) * 12;
  o.lifespan = Math.max(o.lifespan, ageOf(o, 0) + 10); // 살아서 등장한다
  if (!entry.alive) { o.alive = false; o.deathMonth = -1; }
  for (let y = ageOf(o, -SEQUEL_YEARS * 12); y < ageOf(o, 0); y++) agePerson(o, y + 1);
  const ends = entry.endings;
  if (ends.includes('villain')) { o.alignment = -95; o.title = '마두'; }
  else if (ends.includes('hero') || ends.includes('peace')) { o.alignment = Math.max(o.alignment, 80); o.title = '강호의 원로'; }
  w.people[o.id] = o;
  w.origin = { hallId: entry.id, name: entry.name, personId: o.id, endings: ends, history: entry.history };
  for (const lid of entry.legends) {
    const prevOwner = w.legendOwner[lid];
    if (prevOwner && w.people[prevOwner]) w.people[prevOwner].weapon = null;
    w.legendOwner[lid] = o.id;
    // 가방에만 있던 전설 병기도 손에 들려 준다 (스냅숏은 가방을 비운다)
    const l = LEGEND[lid];
    if (l && o.weapon?.legendId !== lid && o.shield?.legendId !== lid) {
      const wpn = { uid: `w${w.nextId++}`, kind: l.kind, grade: 4 as const, legendId: lid, name: l.name };
      if (l.kind === 'shield') { if (!o.shield?.legendId) o.shield = wpn; }
      else if (!o.weapon?.legendId) o.weapon = wpn;
    }
  }
  // 원본이 문파의 우두머리였다면 살아 있는 한 그 자리를 지킨다
  const wasLeader = (entry.person as Partial<Player>).membership?.rank === 3;
  if (o.sectId && wasLeader && o.alive) {
    const st = w.sects[o.sectId];
    const prev = st.leaderId ? w.people[st.leaderId] : null;
    if (prev && prev.id !== o.id) {
      prev.role = 'elder';
      // 원래 우두머리가 신물(천마검 등)을 들고 있었다면 원본에게 넘어간다
      for (const slot of ['weapon', 'shield'] as const) {
        const wpn = prev[slot];
        if (!wpn?.legendId || w.legendOwner[wpn.legendId] === o.id) continue;
        if (slot === 'weapon' ? o.weapon?.legendId : o.shield?.legendId) continue;
        o[slot] = wpn; prev[slot] = slot === 'weapon' ? { uid: `w${w.nextId++}`, kind: wpn.kind, grade: 3 } : null;
        w.legendOwner[wpn.legendId] = o.id;
      }
    }
    st.leaderId = o.id;
    o.title = `${SECT[o.sectId].name} ${leaderTitle(o.sectId)}`;
  }
  if (ends.includes('villain')) w.tension = Math.min(100, w.tension + 30);
  if (ends.includes('peace')) w.tension = 0;
  if (entry.realm) inheritRealm(s, entry.realm, opts.sectId ?? null);
  w.top10 = computeTop10(w);
  for (const h of entry.history.slice(0, 10)) w.chronicle.push({ month: -360, text: `(30년 전) ${h}`, major: true });
  const where = o.sectId ? w.sects[o.sectId].regionId : REGIONS[0].id;
  notify(s, '후속 세계', `${entry.name}의 시대로부터 30년. ${o.alive ? `${entry.name}은(는) ${where ? REGIONS.find((r) => r.id === where)?.name : '어딘가'}에 ${ageOf(o, 0)}세의 ${o.title ?? '고수'}로 살아 있다.` : `${entry.name}은(는) 이미 세상을 떠났다.`}`, 'event', true);
  return s;
}

/** 후속 세계 문파가 명맥만 남았을 때의 문도 규모 배율·위상 (설계 추정치) */
export const REMNANT_SCALE = 0.1;
export const REMNANT_FAME = 30;

/** 원본 세계의 판도를 후속 세계에 옮긴다 */
function inheritRealm(s: GameState, realm: RealmLegacy, chosen: string | null) {
  const w = s.world;
  for (const [id, f] of Object.entries(realm.fame)) if (w.sects[id]) w.sects[id].fame = Math.max(0, Math.min(1000, f));
  for (const id of realm.destroyed) if (w.sects[id]) w.sects[id].destroyed = true;
  const lord = realm.lordSectId && w.sects[realm.lordSectId] && !w.sects[realm.lordSectId].destroyed ? realm.lordSectId : null;
  if (lord) for (const id of realm.vassals) if (w.sects[id] && id !== lord) w.sects[id].vassalOf = sectLord(lord);
  // 흡수된 문파: 그 땅과 (새로 생긴) 문도는 흡수한 문파의 것으로 남는다
  for (const [id, by] of Object.entries(realm.absorbed ?? {})) {
    if (!w.sects[id] || !w.sects[by] || w.sects[by].destroyed || id === chosen) continue;
    w.sects[id].conquest = { how: 'absorb', by, byName: w.origin?.name ?? '', month: -SEQUEL_YEARS * 12 };
    w.sects[id].leaderId = null;
    for (const x of Object.values(w.people)) if (x.alive && x.sectId === id) { x.sectId = by; if (x.role === 'leader') x.role = 'elder'; }
  }
  // 천하가 모두 원본의 손에 들어갔다면, 새 인물이 고른 문파는 겨우 명맥만 남은 채 홀로 다시 일어선다
  if (chosen && chosen !== lord && realmUnified(realm) && w.sects[chosen]) {
    const st = w.sects[chosen];
    st.destroyed = false;
    st.vassalOf = undefined;
    st.fame = REMNANT_FAME;
    st.scale = REMNANT_SCALE;
    // 장문인과 제자 하나만 남고 나머지 문도는 흩어졌다
    const members = Object.values(w.people).filter((x) => x.alive && x.sectId === chosen && x.id !== st.leaderId).sort((a, b) => a.stage - b.stage);
    for (const m of members.slice(1)) { m.sectId = null; m.role = 'wanderer'; }
    chronicle(s, `${SECT[chosen].name}이(가) 몇 안 남은 문도로 다시 문을 열었다.`, true);
  }
  const vassals = lord ? SECTS.filter((x) => w.sects[x.id].vassalOf === sectLord(lord)).length : 0;
  const sealed = SECTS.filter((x) => w.sects[x.id].destroyed).length;
  const parts = [lord && vassals ? `${SECT[lord].name}이(가) 여전히 ${vassals}개 문파를 휘하에 두고 있다` : '', sealed ? `${sealed}개 문파는 봉문한 채다` : ''].filter(Boolean);
  const remnant = chosen && w.sects[chosen]?.scale !== undefined;
  if (parts.length || remnant) notify(s, '강호 판도', `${parts.join('. ')}${parts.length ? '.' : ''}${remnant ? ` 천하가 한 깃발 아래 모인 지금, ${SECT[chosen!].name}은(는) 장문인과 제자 하나만 남은 채 다시 일어서려 한다.` : ''}`.trim(), 'event', true);
}

/** 원본 NPC를 사부로 모시기 */
export function becomeDisciple(s: GameState): string | null {
  const w = s.world, p = s.player;
  if (!w.origin) return '후속 세계가 아니다';
  const o = w.people[w.origin.personId];
  if (!o?.alive) return '이미 세상을 떠났다';
  // 같은 문파 사람이면 성향을 따지지 않는다. 아니면 정파 문하(또는 협객 성향)와 마두는 서로 받지 않는다
  const mySect = p.membership ? SECT[p.membership.sectId] : null;
  const sameSect = !!o.sectId && p.membership?.sectId === o.sectId;
  const righteous = mySect ? mySect.align === 'orthodox' : p.alignment >= 30;
  if (!sameSect && o.alignment < 0 && righteous) return '마두는 정파의 젊은이를 제자로 받지 않는다';
  if (!sameSect && o.alignment >= 0 && p.alignment < -20) return '사악한 자는 제자로 받지 않는다';
  if (p.fame < 100) return '강호 명성 100 이상이어야 만나 준다';
  p.masterId = o.id;
  notify(s, '사부', `${o.name}을(를) 사부로 모셨다. 해마다 한 가지씩 무공을 직접 전수받을 수 있다.`, 'good', true);
  chronicle(s, `${p.name}이(가) ${o.name}의 제자가 되었다.`, true, true);
  return null;
}

export function learnFromMaster(s: GameState, artId: string): string | null {
  const p = s.player, w = s.world;
  const o = p.masterId ? w.people[p.masterId] : null;
  if (!o?.alive) return '사부가 없다';
  if (!o.arts.some((k) => k.artId === artId)) return '사부가 익힌 무공이 아니다';
  if (p.arts.some((k) => k.artId === artId)) return '이미 익혔다';
  const last = (p as Player & { masterLearnMonth?: number }).masterLearnMonth ?? -99;
  const m = monthOf(w.day);
  if (m - last < 12) return '사부는 해마다 한 가지만 가르친다';
  (p as Player & { masterLearnMonth?: number }).masterLearnMonth = m;
  p.arts.push({ artId, mastery: 0 });
  notify(s, '전수', `사부 ${o.name}에게서 ${ART[artId].name}을(를) 전수받았다.`, 'good');
  return null;
}

// ───────── 무한의 탑 ─────────
export const towerCondition = (floor: number) => (floor % 10 === 0 ? (['독 면역', '내공 봉인', '음기 강화'] as const)[(floor / 10 - 1) % 3] : null);

export function towerEnemy(floor: number, seed: number): Person {
  const r = new Rng(seed + floor * 7919);
  const stage = Math.min(27, Math.floor(floor / 3) + 1);
  const sect = artsOfSect; void sect;
  const sects = Object.keys(SECT);
  const e = createTowerPerson(r, stage, r.pick(sects));
  if (floor / 3 + 1 > 27) {
    const boost = Math.pow(1.03, Math.floor(floor / 3 + 1 - 27));
    for (const k of ['con', 'str', 'agi', 'int', 'qi'] as const) e.stats[k] *= boost;
  }
  e.name = `${floor}층 수호자`;
  return e;
}

import { makePerson } from './people';
function createTowerPerson(r: Rng, stage: number, sectId: string) {
  return makePerson(r, `tower`, { stage, sectId, role: 'guardian', age: 40, month: 0 });
}

/** 한 층 도전. 탑 안에서는 나이를 먹지 않는다 */
export function towerFight(s: GameState, floor: number) {
  const p = s.player;
  const cond = towerCondition(floor);
  const me: Player = JSON.parse(JSON.stringify(p));
  if (cond === '내공 봉인') me.loadout.mind = null;
  if (cond === '음기 강화') me.stats.qi *= me.arts.some((k) => ART[k.artId]?.natures.includes('yin')) ? 1.2 : 0.9;
  const enemy = towerEnemy(floor, s.world.seed);
  const r = new Rng(s.world.seed ^ (floor * 104729) ^ (s.world.day * 31));
  const result = battle(me, enemy, r);
  const won = result.winner === 0;
  if (won && floor > p.tower.best) { p.tower.best = floor; p.tower.bestDays = s.world.day; }
  return { result, enemy, won, cond };
}

export const canEnterTower = (p: Player) => p.endings.length > 0 || !!p.hallId;
export const endingName = (e: EndingId) => ENDINGS[e].name;
export { realmIndex, realmName, statCap };

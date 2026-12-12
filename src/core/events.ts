// 기획서 '퀘스트 생성 > 무작위 월드 이벤트', '세계 사건'
import { REGIONS } from '../data/world';
import { takenNames } from './names';
import { GENERATED_MAX, bandStage } from './foeRealm';
import { makePerson } from './people';
import type { Rng } from './rng';
import { DAYS_PER_MONTH, SECT, SECTS, ageOf, realmName } from './rules';
import { chronicle, curMonth, notify } from './state';
import type { ActiveEvent, GameState, Quest, QuestChoice } from './types';

export type EventSize = 'major' | 'medium' | 'minor';
export interface EventDef {
  id: string;
  name: string;
  size: EventSize;
  base: number; // 연간 기본 확률
  cond: (s: GameState) => boolean;
  years: [number, number]; // 진행 기간 (년, 소수 가능)
  start: string;
  roles: { text: string; tags: QuestChoice['tags']; align: number; fight?: boolean; lethal?: boolean; check?: QuestChoice['check']; peace?: boolean; side?: string }[];
}

const sectNamed = (n: string) => SECTS.find((s) => s.name === n)!;
const leaderOf = (s: GameState, name: string) => {
  const id = s.world.sects[sectNamed(name).id].leaderId;
  return id ? s.world.people[id] : null;
};

export const EVENT_DEFS: EventDef[] = [
  {
    id: 'demon_war', name: '무림 대 천마신교 대전', size: 'major', base: 0.03, years: [2, 5],
    cond: (s) => (leaderOf(s, '천마신교')?.stage ?? 0) >= 19 || s.world.tension >= 60,
    start: '천산의 검은 깃발이 중원을 향해 내려오고 있다. 무림맹이 결사대를 모으고 있다.',
    roles: [
      { text: '무림맹 결사대로 싸운다', tags: { kill_evil: 3, chivalry: 2 }, align: 3, fight: true, lethal: true, side: 'orthodox' },
      { text: '천마신교 침공군에 선다', tags: { hunt_orthodox: 2, kill_orthodox: 3 }, align: -5, fight: true, lethal: true, side: 'demonic' },
      { text: '양쪽을 오가며 화친을 주선한다', tags: { mediate: 2 }, align: 2, check: 'int', peace: true },
    ],
  },
  {
    id: 'righteous_war', name: '정사대전', size: 'major', base: 0.04, years: [2, 4],
    cond: (s) => s.world.tension >= 50,
    start: '{지역}에서 두 세력의 피가 강을 물들였다. 강호가 둘로 갈라진다.',
    roles: [
      { text: '정파 편에서 참전한다', tags: { kill_evil: 3 }, align: 2, fight: true, side: 'orthodox' },
      { text: '사도련 편에서 참전한다', tags: { kill_orthodox: 3, expand_power: 1 }, align: -3, fight: true, side: 'unorthodox' },
      { text: '중재에 나선다', tags: { mediate: 2 }, align: 2, check: 'int', peace: true },
    ],
  },
  {
    id: 'hunt_top', name: '천하제일고수 토벌', size: 'major', base: 0.3, years: [1, 2],
    cond: (s) => { const top = s.world.top10[0]; const p = top === 'player' ? s.player : s.world.people[top]; return !!p && p.alignment <= -60; },
    start: '무림맹이 {대상}에 대한 토벌령을 내렸다. 동참하는 문파가 늘고 있다.',
    roles: [
      { text: '토벌대에 가담한다', tags: { chivalry: 2, kill_evil: 1 }, align: 3, fight: true, lethal: true, side: 'orthodox' },
      { text: '토벌 대상의 편을 든다', tags: { kill_orthodox: 2 }, align: -4, fight: true, side: 'evil' },
    ],
  },
  {
    id: 'check_orthodox', name: '정파 독주 견제', size: 'medium', base: 0.2, years: [1, 1],
    cond: (s) => {
      const count: Record<string, number> = {};
      for (const id of s.world.top10) { const p = id === 'player' ? s.player : s.world.people[id]; if (p?.sectId && SECT[p.sectId].align === 'orthodox') count[p.sectId] = (count[p.sectId] ?? 0) + 1; }
      return Object.values(count).some((c) => c >= 4);
    },
    start: '정파 한 문파가 강호를 독차지하자, 사파와 살수 집단이 연쇄 암살을 시작했다.',
    roles: [
      { text: '표적이 된 고수를 호위한다', tags: { chivalry: 1, contract_keep: 1 }, align: 2, fight: true },
      { text: '암살 청부를 받는다', tags: { kill_orthodox: 1, loot: 1 }, align: -6, fight: true },
    ],
  },
  {
    id: 'demon_civil', name: '마교 내란', size: 'medium', base: 0.04, years: [1, 2],
    cond: (s) => { const l = leaderOf(s, '천마신교'); return !l || ageOf(l, curMonth(s)) >= 70; },
    start: '천마신교 교주의 자리를 두고 피바람이 분다.',
    roles: [
      { text: '한 후계자의 편에 선다', tags: { cult_expand: 1 }, align: -1, fight: true },
      { text: '틈을 타 마교의 분타를 친다', tags: { kill_evil: 2, chivalry: 1 }, align: 2, fight: true },
    ],
  },
  {
    id: 'blood_revival', name: '혈교 부활', size: 'major', base: 0.01, years: [2, 3],
    cond: (s) => s.world.tension >= 70,
    start: '서장의 혈교 유적이 열렸다. 정·사·마가 처음으로 한편이 된다.',
    roles: [
      { text: '연합군에 합류해 혈교와 싸운다', tags: { kill_evil: 3, chivalry: 2 }, align: 3, fight: true, lethal: true, side: 'all', peace: true },
      { text: '혈교에 투신한다', tags: { demonic_art: 1, kill_orthodox: 2 }, align: -10, fight: true },
    ],
  },
  {
    id: 'gov_clash', name: '관무 충돌', size: 'medium', base: 0.03, years: [1, 2],
    cond: (s) => (s.player.tagTotals.treason ?? 0) + (s.player.tagTotals.gov_inform ?? 0) >= 2 || s.world.tension >= 40,
    start: '금의위와 동창이 무림 문파를 탄압하기 시작했다.',
    roles: [
      { text: '관부를 도와 진압한다', tags: { gov_help: 2 }, align: 0, fight: true },
      { text: '문파를 지키며 관병과 싸운다', tags: { treason: 1, chivalry: 1 }, align: 1, fight: true },
    ],
  },
  {
    id: 'outland', name: '새외 침공', size: 'medium', base: 0.03, years: [1, 2],
    cond: () => true,
    start: '북해·남만·초원의 세력이 국경을 넘었다. 국경 지역에 토벌 의뢰가 쏟아진다.',
    roles: [{ text: '국경으로 가서 싸운다', tags: { protect_home: 1, chivalry: 2, kill_evil: 2 }, align: 2, fight: true }],
  },
  {
    id: 'sect_crisis', name: '문파 멸문 위기', size: 'medium', base: 0.05, years: [0.5, 1],
    cond: (s) => Object.values(s.world.sects).some((x) => !x.destroyed && (!x.leaderId || x.fame < 300)),
    start: '{문파}가 멸문 위기에 몰렸다.',
    roles: [
      { text: '그 문파를 지킨다', tags: { chivalry: 2 }, align: 2, fight: true },
      { text: '모른 척한다', tags: {}, align: 0 },
    ],
  },
  {
    id: 'manual', name: '비급 쟁탈전', size: 'minor', base: 0.08, years: [0.25, 0.5],
    cond: () => true,
    start: '{지역}에 고인의 비급이 나타나 여러 세력이 다투고 있다.',
    roles: [
      { text: '쟁탈전에 뛰어든다', tags: { kill_evil: 1 }, align: 0, fight: true },
      { text: '구경만 한다', tags: {}, align: 0 },
    ],
  },
  {
    id: 'hidden_master', name: '숨은 고수 출현', size: 'minor', base: 0.05, years: [0.25, 0.5],
    cond: () => true,
    start: '{지역}에서 이름 없는 고수가 한 경지 높은 고수들을 연파하고 있다. 경지는 {경지}라는데, 아무도 그 초식을 알아보지 못했다.',
    roles: [
      { text: '찾아가 겨룬다', tags: { duel: 1 }, align: 0, fight: true },
      { text: '찾아가 친분을 쌓는다', tags: {}, align: 1, check: 'int' },
    ],
  },
  {
    id: 'assassins', name: '연쇄 암살', size: 'minor', base: 0.05, years: [0.25, 0.5],
    cond: (s) => ['살막', '혈영문'].some((n) => !s.world.sects[sectNamed(n).id].destroyed),
    start: '살수들이 {지역}의 이름난 인물들을 차례로 노리고 있다.',
    roles: [
      { text: '범인을 추적한다', tags: { gov_help: 1, chivalry: 1 }, align: 1, fight: true },
      { text: '살수 쪽에 가담한다', tags: { kill_civilian: 1, loot: 1 }, align: -6, fight: true },
    ],
  },
  {
    id: 'disaster', name: '천재지변', size: 'minor', base: 0.06, years: [0.5, 1],
    cond: () => true,
    start: '{지역}에 홍수와 지진이 닥쳤다. 구휼과 도적 의뢰가 늘어난다.',
    roles: [{ text: '구휼에 나선다', tags: { relief: 2 }, align: 3 }],
  },
];
export const EVENT = Object.fromEntries(EVENT_DEFS.map((e) => [e.id, e])) as Record<string, EventDef>;

const inWar = (s: GameState) => s.world.events.some((e) => EVENT[e.id].size === 'major');

/** 해마다 한 번: 발생 확률 = 기본 확률 × (1 + 긴장도 ÷ 50) */
export function rollEvents(s: GameState, r: Rng) {
  const m = curMonth(s);
  for (const def of EVENT_DEFS) {
    if (s.world.events.some((e) => e.id === def.id)) continue;
    if (def.size === 'major' && (inWar(s) || m - s.world.lastMajorEnd < 36)) continue;
    if (!def.cond(s)) continue;
    if (!r.chance(def.base * (1 + s.world.tension / 50))) continue;
    startEvent(s, r, def);
  }
}

export function startEvent(s: GameState, r: Rng, def: EventDef) {
  const m = curMonth(s);
  const months = Math.max(2, Math.round(r.range(def.years[0], def.years[1]) * 12));
  const region = r.pick(REGIONS);
  const ev: ActiveEvent = { id: def.id, uid: `e${s.world.nextId++}`, startMonth: m, endMonth: m + months, regionId: region.id, data: {} };
  let text = def.start.replace('{지역}', region.name);
  if (def.id === 'hunt_top') {
    const top = s.world.top10[0];
    const name = top === 'player' ? s.player.name : s.world.people[top]?.name ?? '';
    text = text.replace('{대상}', name);
    ev.data!.target = top;
  }
  if (def.id === 'sect_crisis') {
    const weak = Object.entries(s.world.sects).filter(([, x]) => !x.destroyed && (!x.leaderId || x.fame < 300));
    const [sid] = r.pick(weak);
    ev.data!.sectId = sid;
    text = text.replace('{문파}', SECT[sid].name);
  }
  if (def.id === 'hidden_master') {
    const stage = Math.min(GENERATED_MAX, Math.max(4, s.player.stage + r.int(-2, 1))); // 새로 지어낸 인물이라 현경 극을 넘지 않는다 (foeRealm.ts)
    const id = `n${s.world.nextId++}`;
    const p = makePerson(r, id, { stage, sectId: null, role: 'hidden', age: r.int(25, 60), month: m, regionId: region.id, taken: takenNames(s.world.people) });
    // 경지는 낮지만 비전 무공을 극성으로 익혔다
    p.arts.forEach((a) => (a.mastery = 100));
    p.stats = Object.fromEntries(Object.entries(p.stats).map(([k, v]) => [k, Math.round(v * 1.12)])) as typeof p.stats;
    s.world.people[id] = p;
    ev.data!.personId = id;
    text = text.replace('{경지}', realmName(stage));
  }
  s.world.events.push(ev);
  notify(s, `강호 대사: ${def.name}`, text, 'event', true);
  chronicle(s, `${def.name}: ${text}`, def.size === 'major');
  if (def.size === 'major') s.world.tension = Math.min(100, s.world.tension + 10);
}

/** 기간이 끝난 이벤트의 결과를 세계에 남긴다 */
export function endEvents(s: GameState, r: Rng) {
  const m = curMonth(s);
  const done = s.world.events.filter((e) => e.endMonth <= m);
  for (const ev of done) {
    const def = EVENT[ev.id];
    s.world.events = s.world.events.filter((x) => x !== ev);
    let text = `${def.name}이(가) 끝났다.`;
    if (def.size === 'major') s.world.lastMajorEnd = m;
    if (ev.resolvedPeacefully && (def.id === 'demon_war' || def.id === 'righteous_war')) {
      s.world.peacefulEnds++;
      s.world.tension = Math.max(0, s.world.tension - 25);
      text = `${def.name}이(가) 큰 싸움 없이 화친으로 끝났다.`;
    } else if (def.id === 'demon_war' || def.id === 'righteous_war') {
      // 패한 쪽 문파 일부 멸문·봉문, 전쟁 중 인물 사망
      const loserAlign = ev.joined === 'demonic' || ev.joined === 'unorthodox' ? (r.chance(0.6) ? 'orthodox' : ev.joined) : r.chance(ev.joined === 'orthodox' ? 0.7 : 0.5) ? (def.id === 'demon_war' ? 'demonic' : 'unorthodox') : 'orthodox';
      const losers = SECTS.filter((x) => x.align === loserAlign && !s.world.sects[x.id].destroyed);
      const fallen = r.shuffle([...losers]).slice(0, r.int(1, 2));
      for (const f of fallen) {
        if (['소림사', '무당파', '천마신교'].includes(f.name)) continue;
        s.world.sects[f.id].destroyed = true;
        chronicle(s, `${f.name}이(가) ${def.name}에서 패해 봉문했다.`, true);
      }
      killRandom(s, r, 3, (p) => !!p.sectId && [loserAlign].includes(SECT[p.sectId].align));
      s.world.tension = Math.max(0, s.world.tension - 15);
      text = `${def.name}이(가) 끝났다. ${loserAlign === 'orthodox' ? '정파' : loserAlign === 'demonic' ? '마교' : '사파'} 쪽이 큰 피해를 입었다.`;
    } else if (def.id === 'blood_revival') {
      s.world.tension = Math.max(0, s.world.tension - (ev.resolvedPeacefully ? 35 : 10));
    } else if (def.id === 'sect_crisis' && ev.data?.sectId && !ev.data.saved) {
      if (r.chance(0.6)) { s.world.sects[ev.data.sectId as string].destroyed = true; text = `${SECT[ev.data.sectId as string].name}이(가) 끝내 멸문했다.`; }
    }
    if (ev.data?.personId) {
      const hp = s.world.people[ev.data.personId as string];
      if (hp) hp.role = 'wanderer';
    }
    notify(s, `강호 대사 종결`, text, 'event', def.size === 'major');
    chronicle(s, text, def.size === 'major');
  }
}

function killRandom(s: GameState, r: Rng, n: number, filter: (p: import('./types').Person) => boolean) {
  const pool = Object.values(s.world.people).filter((p) => p.alive && filter(p));
  for (const p of r.shuffle(pool).slice(0, n)) {
    p.alive = false;
    p.deathMonth = curMonth(s);
    chronicle(s, `${p.name}(${p.sectId ? SECT[p.sectId].name : '무소속'})이(가) 전장에서 쓰러졌다.`);
  }
}

/** 진행 중인 이벤트의 참여 퀘스트 */
export function eventQuests(s: GameState, r: Rng): Quest[] {
  const out: Quest[] = [];
  for (const ev of s.world.events) {
    if (ev.joined) continue;
    const def = EVENT[ev.id];
    if (def.id === 'hunt_top' && ev.data?.target === 'player') continue;
    const enemyStage = def.id === 'hidden_master' && ev.data?.personId ? s.world.people[ev.data.personId as string]?.stage ?? s.player.stage : def.size === 'major' ? bandStage(s.player.stage, r.int(0, 2), 'majorEvent') : bandStage(s.player.stage, r.int(-1, 1), 'minorEvent');
    out.push({
      id: `q${s.world.nextId++}`, type: 'event', title: `강호 대사: ${def.name}`, text: def.start.replace('{지역}', ev.regionId ? REGIONS.find((x) => x.id === ev.regionId)!.name : '강호').replace(/\{.+?\}/g, '…'),
      regionId: s.player.regionId, client: '강호', target: def.name, enemyStage, enemyFamily: 'sword', enemySectId: null, enemyKind: 'evil',
      deadline: ev.endMonth * DAYS_PER_MONTH, silver: Math.round(10 * Math.pow(1.15, enemyStage) * (def.size === 'major' ? 3 : 1.5)), fame: def.size === 'major' ? 150 : 50,
      days: def.size === 'major' ? 30 : 10, eventId: ev.uid,
      choices: [...def.roles.map((ro) => ({ text: ro.text, tags: ro.tags, align: ro.align, fight: ro.fight, lethal: ro.lethal, check: ro.check, reward: 1 })), { text: '관여하지 않는다', tags: {}, align: 0, reward: 0 }],
    });
  }
  return out;
}

/** 이벤트 퀘스트 결과를 이벤트에 반영 */
export function applyEventChoice(s: GameState, uid: string, choiceIdx: number, success: boolean) {
  const ev = s.world.events.find((e) => e.uid === uid);
  if (!ev) return;
  const def = EVENT[ev.id];
  const role = def.roles[choiceIdx];
  ev.joined = role?.side ?? role?.text ?? 'none';
  if (role?.peace && success) ev.resolvedPeacefully = true;
  if (def.id === 'sect_crisis' && success && choiceIdx === 0) {
    ev.data!.saved = 1;
    const sid = ev.data!.sectId as string;
    s.world.sects[sid].fame += 200;
    s.world.sects[sid].relation += 60;
    notify(s, '은인', `${SECT[sid].name}을(를) 지켜냈다. 그 문파의 은인이 되었다.`, 'good');
  }
  if (def.id === 'hidden_master' && success) s.player.special.sense = Math.min(300, s.player.special.sense + 15);
}

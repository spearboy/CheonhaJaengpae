// 시간 흐름: 일·월·년 단위 처리
import { LEGEND } from '../data/weapons';
import { REGION, REGIONS } from '../data/world';
import { OLD_AGE, arrivalLine, realmNarration } from './dialogue';
import { checkEndings, grantEndings } from './endings';
import { rollEncounter } from './encounters';
import { endEvents, eventQuests, rollEvents } from './events';
import {
  PLAYER_ID, age, installLeader, offerSuccession, fortune, grantTitle, isInjured, killPlayer, makeEnemy, refreshTop10,
} from './game';
import { CONSTITUTION, enlightenMult, masteryMult, mindTrainMult, revealCheck } from './constitution';
import { makeAffair } from './actions/affairs';
import { makeAlias, takenNames } from './names';
import { makePerson } from './people';
import { makeBoard, makeMission } from './quests';
import { bandStage } from './foeRealm';
import {
  ART, BODY, DAYS_PER_MONTH, MASTERY_MONTHS, affinity, SECT, SECTS, STAGE_MONTHS, agingCoef, ageOf, effectiveLifespan, enlightenChance, masteryCap, masteryFactor,
  leaderTitle, monthOf, realmIndex, realmName, statCap, tierOf,
} from './rules';
import { chronicle, curMonth, notify, withWorldRng } from './state';
import type { GameState, Person, Player, Quest } from './types';
import { populateSect } from './worldgen';

/** 실시간 → 게임 시간. 1배에서 현실 10분 = 게임 1개월 → 게임 하루 20초 */
export const REAL_SECONDS_PER_DAY = 20;

export function advance(s: GameState, days: number) {
  for (let i = 0; i < days; i++) {
    if (s.settings.paused) return;
    stepDay(s);
  }
}

/** 시간 건너뛰기(폐관수련 등): 사건이 생기면 멈춘다 */
export function skipDays(s: GameState, days: number) {
  const wasPaused = s.settings.paused;
  s.settings.paused = false;
  for (let i = 0; i < days && !s.settings.paused; i++) stepDay(s);
  if (!s.settings.paused) s.settings.paused = wasPaused;
}

/** 조건이 맞거나 멈춰야 할 알림이 뜰 때까지 시간을 넘긴다. 넘긴 일수를 돌려준다 */
export function skipUntil(s: GameState, done: (s: GameState) => boolean, maxDays: number): number {
  let n = 0;
  s.settings.paused = false;
  while (n < maxDays && !done(s) && s.player.alive && !s.player.retired) {
    stepDay(s);
    n++;
    if (s.settings.paused || s.notices.some((x) => x.pause) || s.player.succession || s.player.encounter || s.player.aftermath) break;
  }
  return n;
}

export function stepDay(s: GameState) {
  const before = monthOf(s.world.day);
  s.world.day++;
  dayTravel(s);
  dayQuests(s);
  if (monthOf(s.world.day) !== before) {
    stepMonth(s);
    if (monthOf(s.world.day) % 12 === 0) stepYear(s);
  }
}

// ───────── 일 ─────────
function dayTravel(s: GameState) {
  const p = s.player;
  const t = p.travel;
  if (!t || !p.alive) return;
  if (s.world.day >= t.arriveDay) {
    p.regionId = t.to;
    p.travel = null;
    const r = REGION[t.to];
    notify(s, '도착', `${r.name}에 도착했다. ${withWorldRng(s, (x) => arrivalLine(t.to, x, curMonth(s)))}`, 'info', true);
    return;
  }
  // 이동 중 사건: 하루마다 중원 2%, 새외 4%
  const progress = (s.world.day - t.fromDay) / Math.max(1, t.arriveDay - t.fromDay);
  const cur = t.path[Math.min(t.path.length - 1, Math.floor(progress * t.path.length))];
  const chance = REGION[cur].outland ? 0.04 : 0.02;
  if (!withWorldRng(s, (r) => r.chance(chance))) return;
  const luckShare = Math.min(0.4, 0.1 + p.stats.luck / 200);
  if (withWorldRng(s, (r) => r.chance(luckShare))) {
    notify(s, '이동 중 기연', fortune(s), 'good', true);
    return;
  }
  // 그 밖에는 길 위의 조우: 산적·맹수·쓰러진 무인·상단 습격·떠도는 고수·검문·날씨 등 (src/core/encounters.ts)
  if (p.encounter || p.aftermath) return;
  rollEncounter(s, cur);
}

function dayQuests(s: GameState) {
  const p = s.player;
  const expired = p.activeQuests.filter((q) => q.deadline <= s.world.day);
  for (const q of expired) {
    p.activeQuests = p.activeQuests.filter((x) => x !== q);
    const rumor = q.type === 'escort' ? `${q.client}의 수레가 도적에게 털렸다는 소문이 돈다.` : q.type === 'relief' ? `${q.target}으로 많은 사람이 죽었다는 소문이 돈다.` : `${q.title} 의뢰는 다른 이가 해결했다는 소문이 돈다.`;
    notify(s, '기한 만료', `${q.title}의 기한이 지났다. ${rumor}`, 'warn');
    if (q.type === 'mission' && p.membership) { p.membership.missionRefused++; p.membership.sectFame = Math.max(0, p.membership.sectFame - 20); }
  }
}

// ───────── 월 ─────────
function stepMonth(s: GameState) {
  const p = s.player;
  const m = curMonth(s);
  if (p.alive && !p.retired) {
    const factor = p.seclusion ? 1.2 : p.travel || s.world.day < p.busyUntilDay ? 0.35 : 1;
    if (!isInjured(s)) trainMonth(s, factor);
    else if (p.injuryUntil === m) notify(s, '회복', '부상에서 회복했다.', 'good');
    if (p.seclusion && m >= p.seclusion.untilMonth) { p.seclusion = null; notify(s, '출관', '폐관수련을 마치고 세상으로 나왔다.', 'good', true); }
    if ((m - p.birthMonth) % 12 === 0) birthday(s);
    const revealed = revealCheck(p, age(s), (id) => ART[id]);
    if (revealed) { notify(s, '히든 체질', revealed, 'event', true); chronicle(s, `${p.name}의 숨은 체질 ${CONSTITUTION[p.constitution!].name}이(가) 드러났다.`, false, true); }
    if (p.membership && m >= p.membership.missionMonth) {
      p.membership.missionMonth = m + 3;
      // 우두머리는 명을 받지 않고, 문파 대사를 직접 처리한다
      const q = p.membership.rank === 3 ? makeAffair(s) : withWorldRng(s, (r) => makeMission(s.world, r, p));
      if (q && p.activeQuests.length < 6) { p.activeQuests.push(q); notify(s, q.type === 'affair' ? q.title : '문파 임무', q.text, q.type === 'affair' ? 'event' : 'info', q.type === 'affair'); }
    }
    if (p.membership?.warnings === 2 && m - p.membership.joinedMonth > 0 && m % 6 === 0) p.membership.warnings = 1; // 근신은 반년 뒤 풀린다
    legendQuest(s);
    tournament(s);
    grantEndings(s, checkEndings(s));
  }
  withWorldRng(s, (r) => endEvents(s, r));
  // 오래된 의뢰판은 다음에 볼 때 새로 만든다
}


export function trainMonth(s: GameState, factor: number) {
  const p = s.player;
  const mind = p.loadout.mind ? p.arts.find((a) => a.artId === p.loadout.mind) : null;
  const mindArt = mind ? ART[mind.artId] : null;
  let mindMult = mindArt ? mindArt.power * masteryFactor(mind!.mastery, true) : 0.6;
  mindMult *= mindTrainMult(p, mindArt);
  if (mindArt) mindMult *= affinity(p.gender, mindArt);
  const realm = realmIndex(p.stage);
  if (p.stage < 27) {
    p.enlightenProgress += (factor * p.talent * mindMult) / STAGE_MONTHS[realm];
    if (p.enlightenProgress >= 1) {
      const crossing = p.stage % 3 === 0; // 다음 단계가 새 경지의 초입
      if (!crossing) stageUp(s, false);
      else {
        if (!p.breakthroughReady) { p.breakthroughReady = true; notify(s, '벽', `${realmName(p.stage + 1)}의 문턱에 닿았다. 깨달음이 오면 경지가 오른다.`, 'info'); }
        if (withWorldRng(s, (r) => r.chance(Math.min(1, enlightenChance(p.stats.int, p.stage) * enlightenMult(p))))) stageUp(s, true);
        else p.enlightenProgress = Math.min(p.enlightenProgress, 1.5);
      }
    }
  }
  // 능력치: 집중 수련한 능력치가 빨리 오른다. 평소엔 상한의 95%까지(나머지는 다음 단계에서 상한이 오르며 채워진다).
  // 마지막 단계(등선 극)는 더 오를 단계가 없으니 수련만으로 상한까지 채울 수 있다
  const cap = statCap(p.stage);
  const fill = p.stage >= 27 ? 1 : 0.95;
  const focus: Record<Player['trainingFocus'], (keyof Player['stats'])[]> = { body: ['con', 'str'], inner: ['qi', 'int'], agility: ['agi'], mastery: [], study: ['int'] };
  for (const k of ['con', 'str', 'agi', 'int', 'qi'] as const) {
    const rate = (focus[p.trainingFocus].includes(k) ? 0.07 : 0.025) * factor;
    const target = cap * fill;
    if (p.stats[k] < target) p.stats[k] = Math.min(cap, p.stats[k] + Math.max(0.3, (target - p.stats[k]) * rate));
  }
  // 숙련도: 지식 100 기준으로 기본 2년, 핵심 4년, 핵심 상위 5년, 비전 7년이면 극성
  const speed = (0.5 + p.stats.int / 200) * factor;
  const equipped = new Set([p.loadout.attack[0], p.loadout.attack[1], p.loadout.mind, p.loadout.move]);
  for (const k of p.arts) {
    const a = ART[k.artId];
    if (!a) continue;
    const target = k.artId === p.masteryTarget;
    const mult = target ? (p.trainingFocus === 'mastery' ? 1.6 : 1) : equipped.has(k.artId) ? 0.5 : 0.15;
    k.mastery = Math.min(masteryCap(a, p.stage), k.mastery + (100 / MASTERY_MONTHS[tierOf(a)]) * speed * mult * affinity(p.gender, a) * masteryMult(p, a));
  }
  if (p.membership && factor >= 1 && p.membership.warnings < 2) p.membership.sectFame = Math.min(1000, p.membership.sectFame + 2);
}

function stageUp(s: GameState, realmCross: boolean) {
  const p = s.player;
  p.stage++;
  p.enlightenProgress = 0;
  p.breakthroughReady = false;
  const gain = realmCross ? withWorldRng(s, (r) => r.int(10, 20)) : 2;
  const keys = ['sense', 'intuition', 'aura', 'alert', 'bone'] as const;
  if (realmCross) { const k = withWorldRng(s, (r) => r.pick(keys)); p.special[k] = Math.min(300, p.special[k] + gain); for (const x of keys) p.special[x] = Math.min(300, p.special[x] + 3); }
  else for (const x of keys) p.special[x] = Math.min(300, p.special[x] + 1);
  p.fame = Math.min(10000, p.fame + (realmCross ? p.stage * 8 : 0));
  const sectName = p.sectId ? SECT[p.sectId].name : null;
  notify(s, realmCross ? '깨달음' : '경지 상승', `${realmName(p.stage, sectName)}에 올랐다.${realmCross ? ` ${realmNarration(p.stage)}` : ''}`, 'good', realmCross);
  if (realmCross) chronicle(s, `${p.name}이(가) ${realmName(p.stage, sectName)}의 경지에 올랐다.`, realmIndex(p.stage) >= 5, true);
  if (p.stage === 22 && !s.world.ascendedSpawned) spawnAscended(s);
  if (p.stage === 25) ascend(s);
}

/** 플레이어가 생사경에 오르면 소속 문파를 뺀 5~10개 문파에 등선 경지 인물이 생긴다 */
export function spawnAscended(s: GameState) {
  s.world.ascendedSpawned = true;
  const p = s.player;
  const exclude = p.membership?.sectId ?? p.pastSects[p.pastSects.length - 1] ?? null;
  const pool = SECTS.filter((x) => x.id !== exclude && !s.world.sects[x.id].destroyed);
  // 등선은 천하에 손꼽을 만큼만: 한두 명 (예전 5~10명은 생사경보다 많았다)
  const n = Math.min(pool.length, withWorldRng(s, (r) => r.int(1, 2)));
  const chosen = withWorldRng(s, (r) => r.shuffle([...pool]).slice(0, n));
  for (const sect of chosen) {
    const id = `n${s.world.nextId++}`;
    const person = withWorldRng(s, (r) => makePerson(r, id, { stage: r.int(25, 27), sectId: sect.id, role: 'ascended', age: r.int(90, 160), month: curMonth(s), alignment: 0, taken: takenNames(s.world.people) }));
    person.fame = 9000;
    person.alias = withWorldRng(s, (r) => makeAlias(r, person, s.world.people));
    s.world.people[id] = person;
  }
  notify(s, '등선 인물 출현', `천지의 기운이 요동친다. ${chosen.map((x) => x.name).join(', ')}에 등선의 경지에 이른 노괴${chosen.length > 1 ? '들이' : '가'} 모습을 드러냈다.`, 'event', true);
  chronicle(s, `등선 경지의 고수가 ${chosen.map((x) => x.name).join(', ')}에 나타났다.`, true);
  refreshTop10(s);
}

/** 등선: 몸의 나이가 가장 강한 나이에서 멈추고, 깎였던 몸 능력치가 전성기 값으로 돌아온다 */
export function ascend(s: GameState) {
  const p = s.player;
  const a = age(s);
  p.peakLock = Math.min(a, 54 + p.agingShift);
  if (p.peakBody) { p.stats.con = Math.max(p.stats.con, p.peakBody[0]); p.stats.str = Math.max(p.stats.str, p.peakBody[1]); p.stats.agi = Math.max(p.stats.agi, p.peakBody[2]); }
  grantTitle(s, '등선자');
  notify(s, '등선', '육신의 시간이 멈췄다. 더는 늙지 않는다.', 'good', true);
}

function birthday(s: GameState) {
  const p = s.player;
  const a = age(s);
  agePerson(p, a);
  const start = 55 + p.agingShift;
  if (a === start && !p.peakLock) notify(s, '노년기', `${a}세. ${OLD_AGE[a % OLD_AGE.length]} 해마다 체력·근력·민첩이 줄어든다.`, 'warn', true);
  const life = effectiveLifespan(p);
  if (life !== Infinity && a === life - 1) notify(s, '수명', '남은 날이 1년 남짓이다. 명예의 전당에 기록을 남겨 두는 것이 좋다.', 'warn', true);
  if (life !== Infinity && a >= life) killPlayer(s, '천수를 다하고 눈을 감았다.', false);
}

/** 노화와 노련함 */
export function agePerson(p: Person, a: number) {
  const start = 55 + p.agingShift;
  if (a >= 50 && a <= 69) for (const k of ['sense', 'intuition', 'aura', 'alert', 'bone'] as const) p.special[k] = Math.min(300, p.special[k] + 4);
  if (p.peakLock || p.role === 'ascended' || a < start) return;
  if (!p.peakBody) p.peakBody = [p.stats.con, p.stats.str, p.stats.agi];
  const rate = (0.01 + 0.001 * (a - start)) * agingCoef(p.stage);
  for (const k of BODY) p.stats[k] = p.stats[k] * (1 - rate);
}

/**
 * 세상 인물이 큰 경지의 벽을 넘을 때 붙는 배율. 생사경은 강호에 손꼽을 만큼만 있어야 해서 문턱을 크게 높인다 (추정치).
 * 측정(시드 2개, 60년): 배율 없이 살아 있는 생사경이 1명에서 14명까지 늘었다.
 */
export const NPC_WALL: Record<number, number> = { 21: 0.08 };
const npcWall = (stage: number) => NPC_WALL[stage] ?? 1;

// ───────── 년 ─────────
function stepYear(s: GameState) {
  const w = s.world;
  const m = curMonth(s);
  w.tension = Math.min(100, w.tension + 2);
  w.wanderingRegion = withWorldRng(s, (r) => r.pick(REGIONS).id);
  for (const p of Object.values(w.people)) {
    if (!p.alive) continue;
    const a = ageOf(p, m);
    agePerson(p, a);
    if (a >= effectiveLifespan(p)) {
      p.alive = false; p.deathMonth = m;
      if (p.role === 'leader' || w.top10.includes(p.id)) chronicle(s, `${p.sectId ? SECT[p.sectId].name + '의 ' : ''}${p.name}이(가) ${a}세로 세상을 떠났다.`, p.role === 'leader');
      continue;
    }
    // NPC 성장: 젊을수록, 재능이 있을수록
    if (p.stage < 24 && a < 65 && p.role !== 'ascended' && withWorldRng(s, (r) => r.chance(Math.min(0.9, (12 * p.talent) / STAGE_MONTHS[realmIndex(p.stage)] * 0.6) * npcWall(p.stage)))) {
      p.stage++;
      const cap = statCap(p.stage);
      for (const k of ['con', 'str', 'agi', 'int', 'qi'] as const) p.stats[k] = Math.min(cap, p.stats[k] * 1.02);
      for (const k of p.arts) k.mastery = Math.min(100, k.mastery + 5);
    }
  }
  succession(s);
  // 죽은 자의 전설 병기는 행방불명이 되어 다시 단서로 찾을 수 있다
  for (const [lid, owner] of Object.entries(w.legendOwner)) {
    if (owner && owner !== PLAYER_ID && owner !== s.player.succession?.prevId && w.people[owner] && !w.people[owner].alive) w.legendOwner[lid] = null;
  }
  refreshTop10(s);
  withWorldRng(s, (r) => rollEvents(s, r));
}

/** 노쇠한 우두머리가 후계를 지명하는 나이와 해마다의 확률 (설계 추정치) */
export const ABDICATE_AGE = 70;
export const ABDICATE_CHANCE = 0.35;

function succession(s: GameState) {
  const w = s.world;
  const p = s.player;
  for (const sect of SECTS) {
    const st = w.sects[sect.id];
    if (st.destroyed) continue;
    const members = Object.values(w.people).filter((x) => x.alive && x.sectId === sect.id);
    if (p.succession?.sectId === sect.id) continue; // 플레이어의 답을 기다리는 중
    const old = st.leaderId && st.leaderId !== PLAYER_ID ? w.people[st.leaderId] : null;
    const leaderAlive = st.leaderId === PLAYER_ID || !!old?.alive;
    const lt = leaderTitle(sect.id);
    const best = members.filter((x) => x.role === 'elder').sort((a, b) => b.stage - a.stage)[0];
    const eligible = p.membership?.sectId === sect.id && p.alive && p.membership.rank >= 2;
    const playerHeir = eligible && (!best || p.stage >= best.stage);
    if (!leaderAlive) {
      st.fame = Math.max(0, st.fame - 100);
      if (playerHeir) {
        st.leaderId = null;
        notify(s, `${lt} 계승`, `${sect.name}의 ${lt}${old ? ` ${old.name}` : ''}이(가) 세상을 떠났다. 장로들이 그대를 후계로 추대했다.`, 'event');
        offerSuccession(s, { sectId: sect.id, kind: 'heir', reason: 'death', prevId: old?.id ?? null, rivalId: best?.id ?? null });
      } else if (best) {
        installLeader(s, sect.id, best, old);
        if (eligible) {
          notify(s, `${lt} 계승`, `${sect.name}의 새 ${lt}으로 ${best.name}이(가) 올랐다. 따를지, 힘으로 자리를 빼앗을지 정해야 한다.`, 'event');
          offerSuccession(s, { sectId: sect.id, kind: 'rival', reason: 'death', prevId: old?.id ?? null, rivalId: best.id });
        } else if (p.membership?.sectId === sect.id) notify(s, `${lt} 교체`, `${sect.name}의 새 ${lt}으로 ${best.name}이(가) 올랐다.`, 'event');
      } else st.leaderId = null;
    } else if (old && playerHeir && curMonth(s) >= (p.successionCooldown ?? 0) && ageOf(old, curMonth(s)) >= ABDICATE_AGE && withWorldRng(s, (r) => r.chance(ABDICATE_CHANCE))) {
      // 노쇠한 우두머리가 살아서 자리를 물려주려 한다
      notify(s, `${lt} 계승`, `늙은 ${lt} ${old.name}이(가) 그대를 후계로 지명했다.`, 'event');
      offerSuccession(s, { sectId: sect.id, kind: 'heir', reason: 'abdicate', prevId: old.id, rivalId: null });
    }
    // 세대교체: 인원이 줄면 새 제자를 받는다
    if (members.length < 5) {
      withWorldRng(s, (r) => {
        const id = `n${w.nextId++}`;
        const np = makePerson(r, id, { stage: r.int(3, 9), sectId: sect.id, role: 'disciple', age: r.int(18, 28), month: curMonth(s), regionId: st.regionId ?? undefined, taken: takenNames(w.people) });
        w.people[id] = np;
      });
      if (members.length === 0) withWorldRng(s, (r) => populateSect(w, r, sect, curMonth(s)));
    }
    st.fame = Math.min(1000, st.fame + 10);
    // 명맥만 남은 문파(후속 세계)는 해마다 조금씩 문도를 다시 모은다. 플레이어가 몸담으면 더 빠르다 (설계 추정치)
    if (st.scale !== undefined && st.scale < 1) st.scale = Math.min(1, st.scale + (p.membership?.sectId === sect.id ? 0.06 : 0.03));
  }
}

// ───────── 전설 병기 시련, 무림대회 ─────────
function legendQuest(s: GameState) {
  const p = s.player;
  for (const [id, n] of Object.entries(p.legendClues)) {
    if (n < 3 || s.world.legendOwner[id] || p.activeQuests.some((q) => q.legendId === id)) continue;
    const l = LEGEND[id];
    if (l.id === 'yellowdragon' && p.legendsSeen.filter((x) => LEGEND[x]?.fourSymbol).length < 2) continue;
    const q: Quest = {
      id: `q${s.world.nextId++}`, type: 'legend', title: `전설: ${l.name}`, text: `단서 세 개가 한 장소를 가리킨다. ${l.howTo}`, regionId: p.regionId, client: '전설', target: l.name,
      enemyStage: Math.max(p.stage, l.reqStage + 1), enemyFamily: 'sword', enemySectId: null, enemyKind: 'beast', deadline: s.world.day + 10 * 12 * DAYS_PER_MONTH,
      silver: 0, fame: 500, days: 30, legendId: id,
      choices: [{ text: '시련에 도전한다 (수호자와 싸운다)', tags: {}, align: 0, fight: true, reward: 1 }, { text: '아직 때가 아니다', tags: {}, align: 0, reward: 0 }],
    };
    p.activeQuests.push(q);
    notify(s, '전설의 장소', `${l.name}이(가) 잠든 곳을 알아냈다. 의뢰 목록에서 시련에 도전할 수 있다.`, 'event', true);
  }
}

function tournament(s: GameState) {
  const m = curMonth(s);
  if (m % 60 !== 4) return; // 5년마다 5월
  const p = s.player;
  const q: Quest = {
    id: `q${s.world.nextId++}`, type: 'event', title: '무림대회', text: '5년에 한 번 열리는 무림대회가 하남에서 열린다. 세 번을 연달아 이기면 우승이다.', regionId: 'henan', client: '무림맹', target: '무림대회',
    enemyStage: bandStage(p.stage, 0, 'tournament'), enemyFamily: 'sword', enemySectId: null, enemyKind: 'evil', deadline: s.world.day + DAYS_PER_MONTH, silver: 300, fame: 500, days: 20, eventId: 'tournament',
    choices: [{ text: '대회에 나간다 (비무 3연전)', tags: { duel: 3 }, align: 0, fight: true, reward: 1 }, { text: '이번엔 나가지 않는다', tags: {}, align: 0, reward: 0 }],
  };
  p.activeQuests.push(q);
  notify(s, '무림대회', '5년 만의 무림대회가 열린다. 한 달 안에 하남으로 가면 참가할 수 있다.', 'event', true);
  chronicle(s, '무림대회가 열렸다.');
}

/** 지역 의뢰판 (매달 갱신) + 진행 중인 강호 대사 */
export function boardOf(s: GameState, regionId: string): Quest[] {
  const m = curMonth(s);
  const b = s.world.boards[regionId];
  if (!b || b.month !== m) s.world.boards[regionId] = { month: m, quests: withWorldRng(s, (r) => makeBoard(s.world, r, s.player, regionId)) };
  return s.world.boards[regionId].quests;
}
export function eventBoard(s: GameState): Quest[] {
  const key = `__events_${curMonth(s)}`;
  const b = s.world.boards[key];
  if (b) return b.quests.filter((q) => s.world.events.some((e) => e.uid === q.eventId && !e.joined));
  for (const k of Object.keys(s.world.boards)) if (k.startsWith('__events_')) delete s.world.boards[k];
  const quests = withWorldRng(s, (r) => eventQuests(s, r));
  s.world.boards[key] = { month: curMonth(s), quests };
  return quests;
}

export function startSeclusion(s: GameState, months: number): string | null {
  const p = s.player;
  if (p.travel || s.world.day < p.busyUntilDay) return '지금은 할 수 없다';
  p.seclusion = { untilMonth: curMonth(s) + months };
  notify(s, '폐관', `${months}개월 동안 폐관수련에 들어간다. 세상의 큰일이 생기면 알린다.`, 'info');
  return null;
}
/** 조기 출관 */
export function endSeclusion(s: GameState): string | null {
  if (!s.player.seclusion) return '폐관 중이 아니다';
  s.player.seclusion = null;
  notify(s, '출관', '폐관을 일찍 마치고 세상으로 나왔다.', 'info');
  return null;
}
export { makeEnemy };

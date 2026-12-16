// 승리 뒤 처분: 쓰러진 상대를 어떻게 대할지 고른다 (예우·살려 보냄·굴욕·근맥·단전·포박/볼모·축출·숨통).
// 고른 처분은 성향·명성·문파 관계·상대의 상태(경지 하락, 죽음)와 나중의 복수·보은 조우로 남는다.
// 고를 때까지 시간이 멈춘다 (계승 제안·조우와 같은 방식). 수치는 모두 설계 추정치.
import { addFame, applyTags } from './actions/common';
import { SECT, leaderTitle, statCap } from './rules';
import { chronicle, curMonth, withWorldRng } from './state';
import type { GameState, Person, Tag } from './types';

/** 싸움의 성격 */
export type AfterKind = 'duel' | 'lethal' | 'fight' | 'usurp' | 'conquer';
/** 상대의 성격 */
export type FoeKind = 'evil' | 'righteous' | 'neutral' | 'civilian' | 'samesect';
export type Fate = 'respect' | 'spare' | 'humiliate' | 'sever' | 'cripple' | 'capture' | 'exile' | 'kill';

/** 싸움을 거는 쪽이 fight()에 넘기는 처분 정보 */
export interface AfterSpec {
  kind: AfterKind;
  foeKind?: FoeKind;
  title?: string;
  /** 싸우기 전에 이미 정한 처분 (예: '모두 처단한다'). 있으면 창을 띄우지 않고 바로 적용하되, 성향·명성·은자는 의뢰 쪽이 이미 셈했으므로 건드리지 않는다 */
  fate?: Fate;
  /** 다대일이면 상대 수 */
  group?: number;
  /** 공성전의 마지막 판: 우두머리 처분과 함께 이 문파를 복속·흡수·봉문한다 (conquest.ts) */
  siegeOf?: string;
}

export interface PendingAftermath {
  kind: AfterKind;
  foeKind: FoeKind;
  title: string;
  /** 세상 인물이면 그 id (world.people) */
  worldId?: string;
  /** 일회성 상대면 그 모습 그대로 */
  foe?: Person;
  /** 의뢰가 미뤄 둔 살생 태그: 숨통을 끊을 때만 붙는다 */
  killTags?: Partial<Record<Tag, number>>;
  group?: number;
  /** 공성전으로 정복한 문파 id: 처분과 함께 문파의 처리를 고른다 */
  siegeOf?: string;
  month: number;
}

/** 원한(grudge)·은혜(debt) 기록. 나중에 길에서 찾아온다 */
export interface FoeMark {
  kind: 'grudge' | 'debt';
  fate: Fate;
  /** self: 당사자가 직접, kin: 피붙이·제자가 대신 */
  who: 'self' | 'kin';
  foe: Person;
  worldId?: string;
  month: number;
}

const MAX_MARKS = 8;
/** 표식이 생긴 뒤 찾아오기까지 최소 개월 (추정치) */
export const MARK_DELAY = 3;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

export function foeKindOf(s: GameState, foe: Person): FoeKind {
  if (!foe.sectId || !SECT[foe.sectId]) return 'neutral';
  if (s.player.membership?.sectId === foe.sectId) return 'samesect';
  const al = SECT[foe.sectId].align;
  return al === 'orthodox' ? 'righteous' : al === 'unorthodox' || al === 'demonic' ? 'evil' : 'neutral';
}

/** fight()가 이겼을 때 부른다. 처분 창을 띄우거나(정한 처분이 있으면) 바로 적용해 한 줄을 돌려준다 */
export function beginAftermath(s: GameState, foe: Person, spec: AfterSpec): string | null {
  if (foe.role === 'beast' || foe.role === 'guardian' || !s.player.alive) return null;
  const world = s.world.people[foe.id] === foe;
  const pend: PendingAftermath = {
    kind: spec.kind, foeKind: spec.foeKind ?? foeKindOf(s, foe), title: spec.title ?? '승부의 끝',
    worldId: world ? foe.id : undefined, foe: world ? undefined : copy(foe), group: spec.group, siegeOf: spec.siegeOf, month: curMonth(s),
  };
  if (spec.fate) return applyFate(s, pend, spec.fate, { fixed: true });
  s.player.aftermath = pend;
  s.settings.paused = true;
  return null;
}

export const aftermathFoe = (s: GameState, a: PendingAftermath): Person | null => (a.worldId ? s.world.people[a.worldId] ?? null : a.foe ?? null);

export interface FateOption { id: Fate; label: string; desc: string; tone: 'good' | 'bad' | 'plain' }

/** 지금 고를 수 있는 처분 */
export function aftermathOptions(s: GameState): FateOption[] {
  const a = s.player.aftermath;
  const foe = a && aftermathFoe(s, a);
  if (!a || !foe) return [];
  return fatesFor(s, a, foe).map((id) => ({ id, label: labelOf(s, a, foe, id), desc: descOf(s, a, foe, id), tone: TONE[id] }));
}

const TONE: Record<Fate, FateOption['tone']> = { respect: 'good', spare: 'good', humiliate: 'bad', sever: 'bad', cripple: 'bad', capture: 'plain', exile: 'plain', kill: 'bad' };

function fatesFor(s: GameState, a: PendingAftermath, foe: Person): Fate[] {
  const evil = a.foeKind === 'evil';
  const inSect = !!foe.sectId;
  const myAlign = s.player.membership ? SECT[s.player.membership.sectId].align : null;
  switch (a.kind) {
    case 'duel': return ['respect', 'spare', 'humiliate', 'cripple'];
    case 'usurp': return ['respect', 'humiliate', 'exile', 'cripple', ...(myAlign && myAlign !== 'orthodox' ? (['kill'] as Fate[]) : [])];
    case 'conquer': return ['respect', 'humiliate', 'capture', 'cripple', 'kill'];
    default: {
      const out: Fate[] = [];
      if (!evil) out.push('respect');
      out.push('spare', 'humiliate', 'sever', 'cripple');
      if (a.foeKind !== 'samesect' && (!inSect || !a.worldId || foe.role !== 'leader')) out.push('capture');
      out.push('kill');
      return out;
    }
  }
}

const captureIsBounty = (a: PendingAftermath, foe: Person) => a.kind !== 'conquer' && (!foe.sectId || a.foeKind === 'evil' && !a.worldId);

function labelOf(_s: GameState, a: PendingAftermath, foe: Person, f: Fate): string {
  const sect = foe.sectId ? SECT[foe.sectId]?.name : null;
  switch (f) {
    case 'respect': return a.kind === 'duel' ? '포권하고 예를 갖춘다' : a.kind === 'usurp' ? '장로로 예우한다' : a.kind === 'conquer' ? `${leaderTitle(foe.sectId ?? '')} 자리를 지켜 준다` : '손을 내밀어 일으켜 세운다';
    case 'spare': return a.kind === 'duel' ? '말없이 검을 거둔다' : a.foeKind === 'evil' ? '꾸짖고 놓아준다' : a.kind === 'lethal' ? '목숨만은 살려 보낸다' : '그대로 보내 준다';
    case 'humiliate': return a.kind === 'duel' ? '뭇사람 앞에서 망신을 준다' : a.kind === 'usurp' || a.kind === 'conquer' ? `${sect ?? '문도'} 사람들 앞에서 무릎 꿇린다` : '무릎을 꿇리고 굴욕을 준다';
    case 'sever': return '근맥을 끊어 둔다';
    case 'cripple': return '단전을 파한다';
    case 'capture': return a.kind === 'conquer' ? '볼모로 데려간다' : captureIsBounty(a, foe) ? '포박해 관부에 넘긴다' : `볼모로 잡아 ${sect ?? '그쪽'}에 몸값을 받는다`;
    case 'exile': return '문파에서 내쫓는다';
    case 'kill': return '숨통을 끊는다';
  }
}

function descOf(s: GameState, a: PendingAftermath, foe: Person, f: Fate): string {
  const sect = foe.sectId ? SECT[foe.sectId]?.name : null;
  const rel = sect && a.kind !== 'usurp' && a.foeKind !== 'samesect' ? ` ${sect}${batchim(sect) ? '과' : '와'}의 사이` : '';
  const big = !!a.worldId;
  switch (f) {
    case 'respect': return `성향이 정 쪽으로 조금 기운다.${rel ? `${rel}가 좋아진다.` : ''} 언젠가 은혜를 갚으러 올 수 있다.`;
    case 'spare': return a.foeKind === 'evil' ? '자비를 베푼다. 다시 나쁜 짓을 하거나 앙심을 품을 수도 있다.' : `원한을 남기지 않는다.${a.kind === 'lethal' ? ' 생사결에서 베푼 자비라 이름이 난다.' : ''}`;
    case 'humiliate': return `위명이 퍼지지만 성향이 사 쪽으로 기운다.${rel ? `${rel}가 나빠진다.` : ''} 반드시 앙갚음하러 온다.`;
    case 'sever': return `${big ? '상대의 경지가 크게 떨어진다. ' : ''}무공 일부를 영영 잃는다. 원한이 깊게 남는다.${a.foeKind === 'evil' ? '' : ' 성향이 사 쪽으로 크게 기운다.'}`;
    case 'cripple': return `${big ? '상대는 무공을 모두 잃고 강호에서 물러난다. ' : '무공을 모두 잃는다. '}${a.kind === 'duel' ? '비무의 도의를 저버리는 짓이라 악명이 따른다.' : a.foeKind === 'evil' ? '악인이 다시는 해를 끼치지 못하게 한다.' : '성향이 사 쪽으로 크게 기운다.'} 제자나 피붙이가 복수하러 올 수 있다.`;
    case 'capture': return a.kind === 'conquer' ? '복속이 단단해지지만 원망을 산다.' : captureIsBounty(a, foe) ? `현상금 은자 약 ${bounty(s, foe)}냥. 관부와 가까워진다.` : `몸값 은자 약 ${ransom(s, foe)}냥.${rel}가 크게 나빠지고 구하러 올 수 있다.`;
    case 'exile': return '문파에서 이름을 지운다. 앙심을 품고 떠난다.';
    case 'kill': {
      const why = a.foeKind === 'evil' ? '악인을 벤 것이라 성향은 크게 흔들리지 않는다.' : a.foeKind === 'samesect' ? '동문 살해다. 계율에 크게 어긋난다.' : a.foeKind === 'righteous' ? '정파 무인 살생으로 기록된다.' : '살생으로 기록된다.';
      return `${big && foe.role === 'leader' ? `${sect}의 ${leaderTitle(foe.sectId!)}이(가) 죽는다. ` : ''}${why} 피붙이나 문파가 원수를 갚으러 올 수 있다.`;
    }
  }
}

/** 마지막 글자에 받침이 있는가 (조사 고르기) */
const batchim = (w: string) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 !== 0; };
const unit = (foe: Person) => 2 + foe.stage;
const bounty = (s: GameState, foe: Person) => Math.round(6 * Math.pow(1.15, Math.max(foe.stage, s.player.stage - 3)));
const ransom = (s: GameState, foe: Person) => Math.round(bounty(s, foe) * (foe.role === 'leader' ? 5 : foe.role === 'elder' ? 3 : 2));

/** 처분 확정. 창에서 고르면 fixed=false */
export function resolveAftermath(s: GameState, fate: Fate): { title: string; text: string } | string {
  const a = s.player.aftermath;
  if (!a) return '이미 끝난 일이다';
  const foe = aftermathFoe(s, a);
  s.player.aftermath = null;
  if (!foe) return '상대가 사라졌다';
  if (!fatesFor(s, a, foe).includes(fate)) { s.player.aftermath = a; return '지금은 그렇게 할 수 없다'; }
  return { title: a.title, text: applyFate(s, a, fate, { fixed: false }) };
}

/** 화면 없이 넘길 때 (자동 진행·테스트): 상황에 맞는 무난한 처분 */
export function defaultFate(a: PendingAftermath): Fate {
  if (a.kind === 'lethal' && a.foeKind === 'evil') return 'kill';
  return a.kind === 'fight' || a.kind === 'lethal' ? 'spare' : 'respect';
}
export function autoResolveAftermath(s: GameState) {
  const a = s.player.aftermath;
  if (a) resolveAftermath(s, defaultFate(a));
}

// ───────── 결과 ─────────
const REACT: Record<Fate, (n: string, a: PendingAftermath, x: Record<string, string>) => string[]> = {
  respect: (n, a) => a.kind === 'usurp'
    ? [`"자리는 그대의 것이오. 남은 힘은 문파를 위해 쓰겠소." ${n}이(가) 무겁게 고개를 숙였다.`]
    : a.kind === 'conquer'
      ? [`${n}이(가) 이를 악물었다가, 끝내 포권했다. "이 은의는… 기억하겠소."`]
      : [`${n}이(가) 포권으로 답했다. "오늘의 가르침, 잊지 않겠소."`, `"졌소. 깨끗이 인정하오." ${n}이(가) 내민 손을 잡고 일어섰다.`, `${n}의 눈에서 적의가 가셨다. "언젠가 이 빚을 갚겠소."`],
  spare: (n, a) => a.foeKind === 'evil'
    ? [`"…다음은 없을 줄 알아라!" ${n}이(가) 침을 뱉고 달아났다.`, `${n}이(가) 연신 머리를 조아리며 물러났다. "은혜는… 잊지 않겠습니다."`, `"다시 양민을 괴롭히면 그땐 목숨이 없다." ${n}이(가) 고개도 들지 못하고 사라졌다.`]
    : [`${n}이(가) 입가를 훔치며 말없이 물러났다.`, `"…살려 준 것을 후회하게 해 주마." ${n}의 목소리에는 힘이 없었다.`, `검을 거두자 ${n}이(가) 한참 그대를 바라보다 등을 돌렸다.`],
  humiliate: (n) => [`${n}의 병기를 꺾어 발밑에 던졌다. 구경꾼들 사이로 웃음이 번졌다. ${n}은(는) 고개를 들지 못했다.`, `"이것이 네 무공의 전부냐." 무릎 꿇은 ${n}의 어깨가 떨렸다. 눈빛만은 꺼지지 않았다.`, `${n}에게 큰절을 세 번 시키고서야 놓아주었다. 등 뒤로 이 가는 소리가 들렸다.`],
  sever: (n) => [`손끝으로 ${n}의 맥문 몇 곳을 짚었다. 다시는 예전처럼 병기를 들지 못할 것이다.`, `${n}의 팔목 근맥을 끊어 두었다. ${n}은(는) 신음 한 번 없이 그대를 노려볼 뿐이었다.`],
  cripple: (n) => [`장심을 ${n}의 단전에 얹고 내력을 밀어 넣었다. 평생 쌓은 내공이 흩어지는 것을 ${n}은(는) 멍하니 느꼈다.`, `단전이 깨지는 둔한 소리. ${n}은(는) 무너지듯 주저앉았다. 이제 더는 무인이 아니다.`],
  capture: (n, a, x) => a.kind === 'conquer'
    ? [`${n}을(를) 볼모로 데려왔다. ${x.sect}은(는) 감히 다른 마음을 품지 못할 것이다.`]
    : x.bounty
      ? [`${n}을(를) 포박해 관아에 넘겼다. 포두가 현상금 은자 ${x.silver}냥을 세어 내밀었다.`]
      : [`${n}을(를) 묶어 두고 ${x.sect}에 서신을 보냈다. 며칠 뒤 몸값 은자 ${x.silver}냥이 도착했다.`],
  exile: (n, _a, x) => [`"오늘부로 너는 ${x.sect}의 사람이 아니다." ${n}이(가) 산문을 나서며 한 번 뒤를 돌아보았다.`],
  kill: (n) => [`마지막 일격으로 ${n}의 숨을 끊었다. 강호에서 이름 하나가 지워졌다.`, `${n}이(가) 무언가 말하려다 끝내 눈을 감았다.`, `망설이지 않았다. ${n}은(는) 다시 일어나지 못했다.`],
};

function applyFate(s: GameState, a: PendingAftermath, fate: Fate, o: { fixed: boolean }): string {
  const p = s.player;
  const foe = aftermathFoe(s, a);
  if (!foe) return '';
  const world = a.worldId ? s.world.people[a.worldId] : null;
  const sectId = foe.sectId && s.world.sects[foe.sectId] && !s.world.sects[foe.sectId].destroyed ? foe.sectId : null;
  const sectName = sectId ? SECT[sectId].name : '';
  const own = !!sectId && p.membership?.sectId === sectId;
  const myAlign = p.membership ? SECT[p.membership.sectId].align : null;
  const evil = a.foeKind === 'evil';
  const duel = a.kind === 'duel';
  const u = unit(foe);
  const notes: string[] = [];
  let align = 0, fame = 0, rel = 0, myFame = 0, silver = 0, grudge = 0, debt = 0;
  let who: FoeMark['who'] = 'self';
  let tags: Partial<Record<Tag, number>> = {};
  const x: Record<string, string> = { sect: sectName || '그쪽' };

  switch (fate) {
    case 'respect':
      align = duel ? 1 : 2; fame = u; rel = a.kind === 'conquer' ? 15 : 8; debt = 0.6;
      if (own) myFame = 30;
      break;
    case 'spare':
      align = duel ? 0 : a.kind === 'lethal' ? 3 : evil ? 1 : 2; fame = a.kind === 'lethal' ? Math.round(u / 2) : 0; rel = 4;
      debt = evil ? 0.25 : 0.45; grudge = evil ? 0.2 : 0;
      break;
    case 'humiliate':
      align = evil ? -1 : duel ? -4 : -3; fame = u; rel = -12; grudge = 0.9;
      myFame = myAlign === 'unorthodox' || myAlign === 'demonic' ? u : myAlign === 'orthodox' ? -u : 0;
      if (own) myFame += myAlign === 'orthodox' ? -20 : 10;
      break;
    case 'sever':
      align = evil ? -1 : -5; fame = Math.round(u / 2); rel = -18; grudge = 0.7; who = withWorldRng(s, (r) => (r.chance(0.5) ? 'self' : 'kin'));
      if (world) { world.stage = Math.max(1, world.stage - 3); for (const k of ['con', 'str', 'agi'] as const) world.stats[k] = Math.round(world.stats[k] * 0.85); world.injuryUntil = curMonth(s) + 12; }
      break;
    case 'cripple':
      align = duel ? -12 : evil ? 0 : -8; fame = Math.round(u / 2); rel = -30; grudge = 0.6; who = 'kin';
      if (duel) fame = -u; // 비무에서 단전을 파하면 악명이 따른다
      if (own) myFame = myAlign === 'orthodox' ? -80 : 0;
      if (world) cripplePerson(s, world);
      break;
    case 'capture':
      if (a.kind === 'conquer') { align = -2; rel = -15; grudge = 0.4; who = 'kin'; }
      else if (captureIsBounty(a, foe)) { align = 1; tags = { gov_help: 1 }; silver = bounty(s, foe); grudge = 0.15; x.bounty = '1'; }
      else { align = -4; rel = -20; silver = ransom(s, foe); grudge = 0.5; who = 'kin'; }
      x.silver = String(silver);
      break;
    case 'exile':
      align = -2; grudge = 0.8;
      if (world) { world.sectId = null; world.role = 'wanderer'; }
      break;
    case 'kill': {
      const derived: Partial<Record<Tag, number>> = a.foeKind === 'evil' ? { kill_evil: 1 } : a.foeKind === 'righteous' ? { kill_orthodox: 1 } : a.foeKind === 'samesect' ? { kill_samesect: 1 } : a.foeKind === 'civilian' ? { kill_civilian: 1 } : {};
      tags = a.killTags ?? derived;
      if (a.foeKind === 'neutral' && !a.killTags) align = -3;
      rel = world && (foe.role === 'leader' || foe.role === 'elder') ? -40 : -25; grudge = world ? 0.6 : 0.4; who = 'kin';
      if (myAlign === 'demonic') myFame = Math.round(u / 2);
      if (own) myFame += myAlign === 'orthodox' ? -80 : 20;
      if (world) killPerson(s, world);
      if (a.kind === 'conquer') s.world.tension = Math.min(100, s.world.tension + 2);
      break;
    }
  }
  if (a.kind === 'usurp' || own) rel = 0; // 같은 문파 안의 일: 대외 관계가 아니라 문파 명성으로 셈한다

  // 정해 둔 처분(의뢰 선택지)은 성향·명성·은자·태그를 의뢰가 이미 셈했다
  if (!o.fixed) {
    if (align || Object.keys(tags).length) applyTags(s, tags, align);
    if (fame) addFame(s, fame, false);
    if (silver) p.silver += silver;
    if (myFame && p.membership) p.membership.sectFame = clamp(p.membership.sectFame + myFame, 0, 1000);
  }
  if (rel && sectId) s.world.sects[sectId].relation = clamp(s.world.sects[sectId].relation + rel, -100, 100);

  // 원한·은혜
  const roll = (c: number) => c > 0 && withWorldRng(s, (r) => r.chance(c));
  const kind: FoeMark['kind'] | null = roll(grudge) ? 'grudge' : roll(debt) ? 'debt' : null;
  if (kind) addMark(s, { kind, fate, who: kind === 'debt' ? 'self' : who, foe: copy(world ?? foe), worldId: a.worldId, month: curMonth(s) });

  // 기록
  const lines = REACT[fate](foe.name, a, x);
  const line = withWorldRng(s, (r) => r.pick(lines));
  if (a.group && a.group > 1) notes.push(fate === 'spare' || fate === 'respect' ? `남은 ${a.group - 1}명이 우두머리를 부축해 물러났다.` : `남은 ${a.group - 1}명은 우두머리의 꼴을 보고 뿔뿔이 흩어졌다.`);
  if (!o.fixed && p.membership && myAlign === 'orthodox' && !evil && ['humiliate', 'sever', 'cripple'].includes(fate)) notes.push('문파 어른들이 이 일을 들으면 눈살을 찌푸릴 것이다.');
  if (kind === 'grudge') notes.push(who === 'kin' ? '누군가 이 일을 잊지 않을 것이다.' : `${foe.name}의 눈에 원한이 새겨졌다.`);
  if (kind === 'debt') notes.push(`${foe.name}은(는) 이 일을 마음에 새겼다.`);
  if (world && (fate === 'kill' || fate === 'cripple') && (foe.role === 'leader' || s.world.top10.includes(foe.id) || foe.alias)) {
    chronicle(s, `${p.name}이(가) ${sectName ? sectName + '의 ' : ''}${foe.alias ? `「${foe.alias}」 ` : ''}${foe.name}${fate === 'kill' ? '을(를) 베었다' : '의 단전을 파했다'}.`, foe.role === 'leader', true);
  }
  const sum = o.fixed ? [] : summary({ align, fame, rel: sectId && rel ? `${sectName} ${sign(rel)}` : '', silver, myFame: p.membership && myFame ? myFame : 0, tags });
  return [line, ...notes, sum.length ? `(${sum.join(', ')})` : ''].filter(Boolean).join(' ');
}

const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`);
function summary(v: { align: number; fame: number; rel: string; silver: number; myFame: number; tags: Partial<Record<Tag, number>> }) {
  const out: string[] = [];
  if (v.align) out.push(`성향 ${sign(v.align)}`);
  if (v.fame) out.push(`명성 ${sign(v.fame)}`);
  if (v.myFame) out.push(`문파 명성 ${sign(v.myFame)}`);
  if (v.rel) out.push(`관계 ${v.rel}`);
  if (v.silver) out.push(`은자 +${v.silver}`);
  if (Object.keys(v.tags).some((t) => t.startsWith('kill_'))) out.push('살생 기록');
  return out;
}

/** 세상 인물의 단전을 파한다: 경지와 내공을 잃고 자리에서 물러난다 */
function cripplePerson(s: GameState, x: Person) {
  x.stage = 1;
  const cap = statCap(1);
  for (const k of ['con', 'str', 'agi', 'qi'] as const) x.stats[k] = Math.round(Math.min(x.stats[k], cap * 0.6));
  for (const k of x.arts) k.mastery = Math.min(k.mastery, 20);
  x.injuryUntil = curMonth(s) + 12;
  vacate(s, x);
  if (x.role === 'elder' || x.role === 'leader') x.role = 'disciple';
  s.world.top10 = s.world.top10.filter((id) => id !== x.id);
}

function killPerson(s: GameState, x: Person) {
  x.alive = false;
  x.deathMonth = curMonth(s);
  vacate(s, x);
  s.world.top10 = s.world.top10.filter((id) => id !== x.id);
}

/** 우두머리가 쓰러지면 가장 높은 장로가 바로 자리를 잇는다 (플레이어 문파는 계승 규칙이 따로 처리) */
function vacate(s: GameState, x: Person) {
  if (!x.sectId || x.role !== 'leader') return;
  const st = s.world.sects[x.sectId];
  if (!st || st.leaderId !== x.id || s.player.membership?.sectId === x.sectId) return;
  const heir = Object.values(s.world.people).filter((y) => y.alive && y.sectId === x.sectId && y.role === 'elder' && y.id !== x.id).sort((a, b) => b.stage - a.stage)[0];
  if (!heir) { st.leaderId = null; return; }
  st.leaderId = heir.id; heir.role = 'leader';
  st.fame = Math.max(0, st.fame - 100);
  chronicle(s, `${SECT[x.sectId].name}의 새 ${leaderTitle(x.sectId)}으로 ${heir.name}이(가) 올랐다.`);
}

function addMark(s: GameState, m: FoeMark) {
  const list = (s.player.marks ??= []);
  list.push(m);
  if (list.length > MAX_MARKS) list.splice(0, list.length - MAX_MARKS);
}

/** 지금 찾아올 수 있는 표식 (오래된 것부터) */
export function dueMarks(s: GameState, kind: FoeMark['kind']): FoeMark[] {
  const m = curMonth(s);
  return (s.player.marks ?? []).filter((x) => x.kind === kind && m >= x.month + MARK_DELAY && !(x.who === 'self' && x.worldId && !s.world.people[x.worldId]?.alive));
}
export function dropMark(s: GameState, mk: FoeMark) {
  s.player.marks = (s.player.marks ?? []).filter((x) => x !== mk && !(x.month === mk.month && x.foe.id === mk.foe.id && x.kind === mk.kind));
}

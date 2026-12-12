// 기획서 '퀘스트 생성' 탭
import { REGION } from '../data/world';
import { codeOf } from './discipline';
import { regionTreatment, sectAffinity } from './power';
import type { Rng } from './rng';
import { type FoeBandKey, bandStage, FOE_BAND, worldChallenger } from './foeRealm';
import { DAYS_PER_MONTH, SECT, SECTS, realmIndex, realmName } from './rules';
import type { Family, Player, Quest, QuestChoice, QuestType, Tag, World } from './types';

export const QUEST_NAMES: Record<QuestType, string> = {
  subdue: '퇴치', escort: '호위', relief: '구휼', intel: '정보', bounty: '현상금', duel: '비무', explore: '탐색', mediate: '중재', contract: '청부',
  cult: '교 임무', mission: '문파 임무', event: '강호 대사', rejoin: '재가입', legend: '전설', affair: '문파 대사',
};

const TYPE_OFFSET: Record<QuestType, () => number> = {
  relief: () => -2, intel: () => -2, subdue: () => 0, escort: () => 0, bounty: () => 1, contract: () => 1, duel: () => 0, explore: () => 0, mediate: () => 0,
  cult: () => 0, mission: () => 0, event: () => 1, rejoin: () => 0, legend: () => 3, affair: () => 0,
};
const SILVER_MULT: Partial<Record<QuestType, number>> = { escort: 1.5, bounty: 1.5, contract: 1.5, relief: 0.3, mission: 0.5 };

/** 유형에 붙기 쉬운 태그 (문파 장려·금지 가중치에 씀) */
const TYPE_TAGS: Record<string, Tag[]> = {
  subdue: ['chivalry', 'kill_evil'], escort: ['contract_keep'], relief: ['relief'], intel: ['info_sell'], bounty: ['gov_help', 'kill_evil'],
  duel: ['duel'], explore: [], mediate: ['mediate'], contract: ['loot', 'kill_civilian'], cult: ['cult_expand'],
};

const BIG_CITY = new Set(['henan', 'hebei', 'jiangnan', 'hubei', 'shaanxi']);

const BANDITS = ['산적 떼', '흑풍채 무리', '떠돌이 도적', '수적 일당', '마적 패거리', '파락호 무리'];
const BEASTS = ['식인 호랑이', '흑곰', '이리 떼', '독사 떼', '거대한 멧돼지'];
const CLIENTS = ['마을 촌장', '객잔 주인', '포목점 왕씨', '표국 국주', '관아의 포두', '이름 모를 노인', '상단 행수', '약방 주인', '과부 이씨', '서당 훈장'];
const DISASTERS = ['역병', '기근', '홍수', '메뚜기 떼'];
const PLACES = ['흑림', '청석령', '백운곡', '낙양 외곽', '귀문협', '홍엽촌', '쌍룡교', '파군산', '취월루', '무명 동굴'];
const WANTED = ['독수(毒手) 장삼', '흑면귀 조팔', '피의 손 마오', '쌍도귀 전칠', '야차 소씨', '무영도 갈육'];

const TEMPLATES: Record<string, string[]> = {
  subdue: ['{장소} 고개에 {대상}이 자리를 잡아 행인들이 다니지 못한다. {기한} 안에 물리쳐 주시면 {보상}을 드리겠소. — {의뢰인}', '밤마다 {대상}이 {장소}에 나타나 가축을 해친다. 솜씨 있는 분을 찾소. — {의뢰인}', '{지역} 관도에 {대상}이 출몰한다. 관병은 손을 놓았다. 보상은 {보상}.'],
  escort: ['{의뢰인}의 수레가 {기한} 뒤 {지역}으로 떠난다. 길이 험하니 솜씨 있는 분을 찾는다. 사례는 {보상}.', '귀한 물건을 {장소}까지 옮겨야 하오. 노리는 자가 있다는 소문이 있소. — {의뢰인}'],
  relief: ['{지역}에 {대상}이 돌아 굶는 이가 늘고 있습니다. 손을 보태주실 분은 {의뢰인}을 찾아주십시오.', '{장소}에 {대상}이 덮쳤다. 사람 손이 모자라다.'],
  intel: ['{대상}에 대한 소문의 출처를 알고 싶다. 누가 허언을 퍼뜨리는지 알아내면 {보상}. — 이름을 밝히지 않는 이', '{장소}에 드나드는 자들의 정체를 알아봐 주시오. 사례는 {보상}.'],
  bounty: ['수배: {대상}. {지역}에서 마지막으로 목격. 산 채로 잡으면 {보상}, 수급만 가져오면 그 절반. — {지역} 관아'],
  duel: ['{대상}이(가) {플레이어}에게 비무를 청한다. {기한} 뒤 {장소}에서 기다리겠다.', '{대상}이(가) {지역}의 고수들에게 도전장을 돌리고 있다. 이번엔 {플레이어} 차례다.'],
  explore: ['낡은 지도 한 장이 기루에 나돌고 있다. {장소} 어딘가에 옛 고수의 동부가 있다는 표시가 있다.', '{장소} 깊은 곳에서 밤마다 기이한 빛이 보인다는 소문이 돈다.'],
  mediate: ['{문파}와 {대상} 사이에 피가 흐르기 직전이다. 양쪽이 모두 인정할 만한 사람이 나서 주길 바란다. — {의뢰인}'],
  contract: ['돈은 넘치도록 준비했다. {대상}이 {기한} 안에 사라지면 된다. 물어보는 것은 없는 것으로.', '{장소}를 지나는 상단의 짐을 털 사람을 구한다. 몫은 {보상}.'],
  cult: ['천마의 뜻이 내렸다. {지역}의 {대상}을 교의 발아래 두라. 기한은 {기한}.', '교의 의식에 쓸 제물을 {장소}에서 모아 오라.'],
};

/** 다대일 의뢰 글 */
const HORDE_TEMPLATES: Record<NonNullable<Quest['hordeKind']>, string[]> = {
  bandits: ['{장소}에 {대상}이 들어섰다. 채주와 졸개 {인원}명이 버티고 있어 관병도 손을 놓았다. 혼자 쳐들어갈 배짱이 있다면 {보상}. — {의뢰인}', '{지역} 관도를 막은 {대상}을 소탕해 주시오. 놈들은 {인원}명이 한꺼번에 덤빈다. — {의뢰인}'],
  ambush: ['{의뢰인}의 {대상}이 {기한} 뒤 {지역}으로 떠난다. {장소}에서 복면인 {인원}명이 길목을 노린다는 첩보가 있다. 사례는 {보상}.'],
  wolves: ['{장소}에 {대상}가 내려와 사람을 문다. 우두머리를 비롯해 {인원}마리가 한꺼번에 달려든다. — {의뢰인}'],
  siege: ['{대상}'],
};

const fill = (t: string, v: Record<string, string>) => t.replace(/\{(.+?)\}/g, (_, k) => v[k] ?? k);
const ch = (text: string, tags: Partial<Record<Tag, number>>, o: Partial<QuestChoice> = {}): QuestChoice => ({ text, tags, align: 0, reward: 1, ...o });

/** 의뢰 상대 경지: 플레이어 경지 근처에서 고르되, 그 일에 어울리는 경지 범위(foeRealm.ts FOE_BAND)를 넘지 않는다 */
export const enemyStageFor = (p: Player, type: QuestType, r: Rng, band: FoeBandKey = 'wanderer') => bandStage(p.stage, TYPE_OFFSET[type]() + r.int(-1, 1) + (type === 'duel' ? r.int(-1, 3) : 0), band);

/** 의뢰 종류·상대에 맞는 경지 범위 */
function bandOf(type: QuestType, kind: Quest['enemyKind'], hordeKind: Quest['hordeKind']): FoeBandKey {
  switch (type) {
    case 'subdue': return kind === 'beast' ? 'beast' : 'bandits';
    case 'escort': return hordeKind === 'ambush' ? 'ambush' : 'escort';
    case 'relief': case 'intel': case 'explore': return 'errand';
    case 'bounty': return 'bounty';
    case 'duel': return 'duel';
    case 'mediate': return 'mediate';
    case 'contract': case 'cult': return kind === 'civilian' ? 'civilian' : 'youngHero';
    default: return 'wanderer';
  }
}

/** 초절정부터는 비무 의뢰 일부(40%, 추정치)가 세상에 실제로 있는 비슷한 경지 인물의 도전이 된다 */
const WORLD_DUEL_FROM = 13;
const WORLD_DUEL_CHANCE = 0.4;

export const difficultyOf = (playerStage: number, enemyStage: number) => {
  const d = enemyStage - playerStage;
  return d <= -1 ? 1 : d === 0 ? 2 : d <= 2 ? 3 : 4; // 쉬움, 보통, 위험, 생사결
};
export const DIFF_NAMES = ['', '쉬움', '보통', '위험', '생사결'];

function choicesFor(type: QuestType, kind: Quest['enemyKind']): QuestChoice[] {
  const kill: Tag = kind === 'civilian' ? 'kill_civilian' : kind === 'orthodox' ? 'kill_orthodox' : kind === 'samesect' ? 'kill_samesect' : 'kill_evil';
  switch (type) {
    case 'subdue':
      if (kind === 'beast') return [ch('정면으로 맞서 퇴치한다', { chivalry: 1 }, { fight: true }), ch('기척을 죽이고 쫓아낸다', { chivalry: 1 }, { check: 'agi', reward: 0.8 })];
      return [
        ch('모두 처단한다', { chivalry: 1, [kill]: 3 }, { fight: true, align: 1, fate: 'kill' }),
        ch('두목만 제압하고 나머지는 관부에 넘긴다', { chivalry: 2, gov_help: 1 }, { fight: true, align: 2, reward: 1.1, fate: 'capture' }),
        ch('거래해서 통행세를 나눠 갖는다', { loot_assist: 1 }, { align: -5, reward: 0.7 }),
        ch('산적이 된 사정을 캐본다', {}, { twist: true }),
      ];
    case 'escort':
      return [ch('끝까지 호위한다', { contract_keep: 1 }, { fight: true, align: 1 }), ch('도중에 표물을 빼돌린다', { contract_break: 1, betray: 1, loot: 1 }, { align: -6, reward: 2.2 }), ch('위험하니 포기한다', { contract_break: 1 }, { reward: 0 })];
    case 'relief':
      return [ch('재물을 풀어 돕는다 (보상 대신 은자를 쓴다)', { relief: 2 }, { align: 3, reward: -1 }), ch('직접 몸으로 돕는다 (시간이 더 걸린다)', { relief: 1 }, { align: 2, reward: 0.5 }), ch('외면한다', {}, { reward: 0 })];
    case 'intel':
      return [ch('잠입해서 알아낸다', {}, { check: 'int' }), ch('알아낸 정보를 더 비싸게 팔아넘긴다', { info_sell: 1, betray: 1 }, { check: 'int', align: -2, reward: 1.8 }), ch('거짓 정보를 흘린다', { false_info: 1 }, { align: -1, reward: 0.6 })];
    case 'bounty':
      return [ch('산 채로 잡는다', { gov_help: 1 }, { fight: true, align: 1, fate: 'capture' }), ch('그 자리에서 처단한다', { [kill]: 1, gov_help: 1 }, { fight: true, reward: 0.5, fate: 'kill' }), ch('사연을 듣고 놓아준다', { chivalry: 1, gov_inform: 0 }, { align: 1, reward: 0 })];
    case 'duel':
      return [ch('정식 비무로 겨룬다', { duel: 1 }, { fight: true }), ch('정중히 거절한다', {}, { reward: 0 })];
    case 'explore':
      return [ch('끝까지 뒤진다', {}, { check: 'luck', reward: 1 }), ch('입구만 살피고 돌아온다', {}, { reward: 0.3 })];
    case 'mediate':
      return [ch('양쪽을 설득한다', { mediate: 1 }, { check: 'int', align: 2 }), ch('힘으로 한쪽을 누른다', { [kill]: 1 }, { fight: true }), ch('이간질해서 둘 다에게 돈을 받는다', { betray: 1, false_info: 1 }, { align: -5, reward: 2 })];
    case 'contract':
      return [ch('청부를 수행한다', { [kill]: 1, loot: 1 }, { fight: true, align: -6, reward: 1.5, fate: 'kill' }), ch('의뢰인을 관부에 넘긴다', { gov_inform: 1, gov_help: 1 }, { align: 2, reward: 0.4 }), ch('못 들은 것으로 한다', {}, { reward: 0 })];
    case 'cult':
      return [ch('교의 이름으로 굴복시킨다', { cult_expand: 1, hunt_orthodox: 1 }, { fight: true, align: -3 }), ch('의식만 치르고 돌아온다', { ritual: 1 }, { align: -2, reward: 0.6 }), ch('명을 거부한다', { disobey: 1 }, { reward: 0 })];
    default:
      return [ch('수행한다', {}, { fight: true })];
  }
}

/** 반전: 산적이 굶주린 농민이었다 */
export const TWIST_CHOICES: QuestChoice[] = [
  ch('곡식을 나눠 주고 돌려보낸다', { relief: 2, chivalry: 1 }, { align: 4, reward: 0.3 }),
  ch('그래도 법대로 관부에 넘긴다', { gov_help: 1 }, { align: -1, reward: 0.8 }),
  ch('사정은 딱하나 처단한다', { kill_civilian: 3 }, { fight: true, align: -8, reward: 1, fate: 'kill' }),
];

export function makeQuest(w: World, r: Rng, p: Player, regionId: string, type: QuestType): Quest {
  const day = w.day;
  const region = REGION[regionId];
  let kind: Quest['enemyKind'] = 'evil';
  let target = r.pick(BANDITS);
  let enemySectId: string | null = null;
  let enemyFamily: Family = r.pick(['blade', 'sword', 'fist', 'spear'] as Family[]);
  const localSects = region.sects.map((n) => SECTS.find((s) => s.name === n)).filter(Boolean).map((s) => s!.id).filter((id) => id !== p.membership?.sectId && !w.sects[id].destroyed);
  if (type === 'subdue' && r.chance(0.35)) { kind = 'beast'; target = r.pick(BEASTS); enemyFamily = 'fist'; }
  if (type === 'relief') { kind = 'civilian'; target = r.pick(DISASTERS); }
  if (type === 'intel') target = r.pick(['흑룡방의 밀거래', '관아의 비리', '사라진 비급', '수상한 상단', '마교의 첩자']);
  if (type === 'bounty') target = r.pick(WANTED);
  if (type === 'duel' || type === 'mediate') {
    const pool = SECTS.filter((s) => s.id !== p.membership?.sectId && !w.sects[s.id].destroyed);
    const sect = localSects.length && r.chance(0.6) ? SECT[r.pick(localSects)] : r.pick(pool);
    enemySectId = sect.id;
    kind = sect.align === 'orthodox' ? 'orthodox' : sect.align === 'unorthodox' || sect.align === 'demonic' ? 'evil' : 'evil';
    target = type === 'duel' ? `${sect.name}의 젊은 고수` : `${r.pick(SECTS.filter((s) => s.id !== sect.id)).name}`;
  }
  if (type === 'contract') { kind = r.chance(0.5) ? 'civilian' : 'orthodox'; target = kind === 'civilian' ? r.pick(['고리대금업자 황씨', '지방 토호의 아들', '빚쟁이 상인']) : '정파의 젊은 협객'; }
  if (type === 'cult') { kind = r.chance(0.5) ? 'civilian' : 'orthodox'; target = kind === 'civilian' ? '마을 사람들' : '정파 분타'; }
  if (type === 'escort') target = r.pick(['비단 수레', '약재 상자', '관인 서신', '혼례 가마']);
  if (type === 'explore') target = '옛 고수의 동부';

  // 다대일 변형 (추정치): 산채 소탕(퇴치 도적의 35%), 이리 떼, 호위 길 매복(30%). 보수·명성을 더 준다
  let hordeSize = 0;
  let hordeKind: Quest['hordeKind'];
  if (type === 'subdue' && kind === 'beast' && target === '이리 떼') { hordeSize = r.int(3, 5); hordeKind = 'wolves'; }
  else if (type === 'subdue' && kind === 'evil' && r.chance(0.35)) { hordeSize = r.int(3, 4); hordeKind = 'bandits'; target = `${target} 산채`; }
  else if (type === 'escort' && r.chance(0.3)) { hordeSize = r.int(2, 4); hordeKind = 'ambush'; }
  const hordeMult = hordeSize ? 1 + 0.25 * (hordeSize - 1) : 1;

  let enemyStage = enemyStageFor(p, type, r, bandOf(type, kind, hordeKind));
  // 높은 경지의 비무 상대는 지어내지 않고 세상 인물 중에서 찾는다. 생사경이 드물면 생사경의 도전도 드물다
  let enemyId: string | undefined;
  let duelText: string | undefined;
  if (type === 'duel' && p.stage >= WORLD_DUEL_FROM && r.chance(WORLD_DUEL_CHANCE)) {
    const c = worldChallenger(w, r, p.stage, p.membership?.sectId);
    if (c) {
      enemyId = c.id; enemyStage = c.stage; enemySectId = c.sectId;
      const cs = c.sectId ? SECT[c.sectId] : null;
      kind = cs ? (cs.align === 'orthodox' ? 'orthodox' : 'evil') : c.alignment >= 0 ? 'orthodox' : 'evil';
      const who = `${c.alias ? `'${c.alias}' ` : ''}${c.name}`;
      target = `${realmName(c.stage, cs?.name)}의 ${who}`;
      duelText = `${cs ? `${cs.name}의 ` : ''}${realmName(c.stage, cs?.name)} 고수 ${who}이(가) {플레이어}에게 비무를 청해 왔다. {기한} 뒤 {장소}에서 기다리겠다고 한다.`;
    }
  }

  const silverBase = 10 * Math.pow(1.15, enemyStage) * (SILVER_MULT[type] ?? 1) * hordeMult;
  const diff = difficultyOf(p.stage, enemyStage);
  const fame = Math.round(5 * diff * (BIG_CITY.has(regionId) ? 2 : 1) * hordeMult);
  const deadline = day + r.int(1, 6) * DAYS_PER_MONTH;
  const silver = Math.round(silverBase);
  const vars: Record<string, string> = {
    장소: r.pick(PLACES), 지역: region.name, 대상: target, 의뢰인: r.pick(CLIENTS), 기한: `${Math.round((deadline - day) / DAYS_PER_MONTH)}개월`,
    보상: `은자 ${silver}냥`, 문파: enemySectId ? SECT[enemySectId].name : '', 플레이어: p.nickname ?? p.name,
  };
  const tpl = duelText ? [duelText] : hordeKind ? HORDE_TEMPLATES[hordeKind] : TEMPLATES[type] ?? ['{대상}'];
  vars.인원 = `${hordeSize}`;
  return {
    id: `q${w.nextId++}`, type, title: `${QUEST_NAMES[type]}: ${target}`, text: fill(r.pick(tpl), vars), regionId, client: vars.의뢰인, target,
    enemyStage, enemyFamily, enemySectId, enemyKind: kind, deadline, silver, fame, days: r.int(3, 12), choices: choicesFor(type, kind),
    ...(hordeSize ? { hordeSize, hordeKind } : {}),
    ...(enemyId ? { enemyId } : {}),
  };
}

/** 그 지역 의뢰판: 3~6개, 매달 갱신 */
export function makeBoard(w: World, r: Rng, p: Player, regionId: string): Quest[] {
  const region = REGION[regionId];
  // 그 땅을 쥔 문파가 그대를 어떻게 보느냐 (power.ts): 적대하면 믿고 맡기는 의뢰(호위·정보·중재)가 끊기고 판이 얇아진다
  const treat = regionTreatment(w, p, regionId);
  const att = treat.stance.attitude;
  const TRUST: QuestType[] = ['escort', 'intel', 'mediate'];
  const code = p.membership ? codeOf(SECT[p.membership.sectId]) : null;
  const types: [QuestType, number][] = (['subdue', 'escort', 'relief', 'intel', 'bounty', 'duel', 'explore', 'mediate'] as QuestType[]).map((t) => {
    let wgt = 10;
    if (code && TYPE_TAGS[t]?.some((g) => code.encouraged.includes(g))) wgt *= 2;
    if (code && TYPE_TAGS[t]?.some((g) => g in code.forbidden)) wgt *= 0.5;
    if (t === 'explore' && (region.outland || /산|설|밀림/.test(region.feature))) wgt *= 2;
    if (t === 'escort' && /상업|교통|항구|운하/.test(region.feature)) wgt *= 2;
    if (t === 'subdue' && /산채|험한|변방/.test(region.feature)) wgt *= 2;
    if (t === 'intel' && BIG_CITY.has(regionId)) wgt *= 1.5;
    if (TRUST.includes(t)) wgt *= att === 'hostile' ? 0 : att === 'cold' ? 0.4 : att === 'welcome' ? 1.5 : 1;
    return [t, wgt];
  });
  if (p.alignment <= -30 || r.chance(0.1)) types.push(['contract', p.alignment <= -30 ? 15 : 5]);
  if (p.membership && SECT[p.membership.sectId].align === 'demonic') types.push(['cult', 15]);
  // 천재지변 등 진행 중인 이벤트가 있으면 구휼·퇴치 증가
  if (w.events.some((e) => e.id === 'disaster' && e.regionId === regionId)) types.push(['relief', 30], ['subdue', 15]);
  const n = Math.max(2, r.int(3, 6) + (att === 'hostile' ? -2 : att === 'cold' ? -1 : att === 'welcome' ? 1 : 0));
  const out: Quest[] = [];
  for (let i = 0; i < n; i++) out.push(makeQuest(w, r, p, regionId, r.weighted(types)));
  // 우호적인 패자 문파는 남에게 맡기지 않는 부탁(숙적과의 비무)을 직접 청한다
  const L = treat.leaderId ? SECT[treat.leaderId] : null;
  if (L && L.id !== p.membership?.sectId && (att === 'welcome' || (att === 'friendly' && r.chance(0.5)))) {
    const foes = SECTS.filter((x) => x.id !== L.id && x.id !== p.membership?.sectId && !w.sects[x.id].destroyed && !REGION_HIDDEN.has(x.name) && sectAffinity(w, L.id, x.id) <= -20);
    if (foes.length) {
      const E = r.pick(foes);
      const q = makeQuest(w, r, p, regionId, 'duel');
      q.enemySectId = E.id;
      q.enemyKind = E.align === 'orthodox' ? 'orthodox' : 'evil';
      delete q.enemyId; // 부탁 상대는 그 문파의 이름 없는 고수다
      q.enemyStage = Math.min(FOE_BAND.duel[1], q.enemyStage + 1);
      q.title = `${L.name}의 부탁: ${E.name}`;
      q.target = `${E.name}의 고수`;
      q.client = `${L.name} 장로`;
      q.text = `${L.name}에서 사람을 보내 은밀히 청했다. "${E.name}의 고수가 우리 땅을 넘보고 있소. 문파의 이름으로 나서기엔 일이 커지니, 귀하가 꺾어 주시오." 보수는 넉넉하다.`;
      q.silver = Math.round(q.silver * 1.4);
      q.fame = Math.round(q.fame * 1.3);
      q.choices = choicesFor('duel', q.enemyKind);
      q.patronId = L.id;
      out.push(q);
    }
  }
  // 보수: 환대받는 땅에선 의뢰인이 웃돈을 얹고, 적대하는 땅에선 깎는다
  for (const q of out) q.silver = Math.round(q.silver * treat.rewardMult);
  return out;
}
const REGION_HIDDEN = new Set(['천외천', '무명곡', '소요파']);

/** 문파 임무: 순찰, 후배 지도, 타 문파 사절, 토벌, 문파 보물 호위 */
export function makeMission(w: World, r: Rng, p: Player): Quest {
  const sect = SECT[p.membership!.sectId];
  const kinds: [string, QuestChoice[], boolean][] = [
    ['순찰', [ch('성실히 순찰을 돈다', { training: 1 }, { fight: true })], true],
    ['후배 지도', [ch('후배들을 가르친다', { training: 1 }, { reward: 1 })], false],
    ['타 문파 사절', [ch('예를 갖춰 다녀온다', { mediate: 1 }, { check: 'int' })], false],
    ['토벌', [ch('앞장서서 토벌한다', sect.align === 'orthodox' ? { kill_evil: 2, chivalry: 1 } : sect.align === 'demonic' ? { hunt_orthodox: 1, kill_orthodox: 2 } : { expand_power: 1, kill_evil: 2 }, { fight: true })], true],
    ['문파 보물 호위', [ch('목숨을 걸고 지킨다', { contract_keep: 1 }, { fight: true })], true],
  ];
  const [name, choices] = r.pick(kinds);
  const enemyStage = bandStage(p.stage, r.int(-1, 1), 'mission');
  return {
    id: `q${w.nextId++}`, type: 'mission', title: `문파 임무: ${name}`, text: `${sect.name}에서 명이 내려왔다. ${name} 임무를 맡아라. 두 번 연속 거절하면 태만으로 경고를 받는다.`,
    regionId: p.regionId, client: `${sect.name} 장로`, target: name, enemyStage, enemyFamily: 'sword', enemySectId: null, enemyKind: 'evil',
    deadline: w.day + 2 * DAYS_PER_MONTH, silver: Math.round(10 * Math.pow(1.15, enemyStage) * 0.5), fame: 10, days: r.int(5, 15),
    choices: [...choices, ch('이번 임무는 거절한다', {}, { reward: 0 })],
  };
}

export const isRefusal = (c: QuestChoice) => c.reward === 0 && !c.fight && !c.check;
export const lethalQuest = (q: Quest, playerStage: number) => difficultyOf(playerStage, q.enemyStage) === 4;
export const realmGap = (a: number, b: number) => realmIndex(b) - realmIndex(a);

// 대사와 서술. 기획서 '별호·성향에 따른 NPC 반응' 표를 바탕으로 넓혔다
import type { Rng } from './rng';
import { SECT, realmIndex } from './rules';
import type { Person, Player } from './types';
import { BY_FLAVOR, FLAVOR_SECTS, type Flavor } from '../data/barks';

export type Rep = 'nameless' | 'hero' | 'villain' | 'top10' | 'expelled' | 'known';
export type Speaker = 'civilian' | 'orthodox' | 'evil' | 'demonic' | 'beast' | 'leader' | 'top10' | 'hidden' | 'guardian' | 'origin' | 'ascended' | 'imperial' | 'neutral' | 'outland';

const pick = <T,>(arr: readonly T[], seed: number) => arr[Math.abs(seed) % arr.length];
const seedOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 17);

export function repOf(p: Player, inTop10: boolean, month: number): Rep {
  if (inTop10) return 'top10';
  const lastEx = p.expulsions[p.expulsions.length - 1];
  if (lastEx && month - lastEx.month < 60) return 'expelled';
  if (p.alignment <= -50 && p.fame >= 200) return 'villain';
  if (p.alignment >= 50 && p.fame >= 200) return 'hero';
  if (p.fame >= 500) return 'known';
  return 'nameless';
}

export function speakerOf(e: Person, topIds: string[]): Speaker {
  if (e.role === 'beast') return 'beast';
  if (e.role === 'guardian') return 'guardian';
  if (e.role === 'origin') return 'origin';
  if (e.role === 'ascended') return 'ascended';
  if (e.role === 'hidden') return 'hidden';
  if (topIds.includes(e.id)) return 'top10';
  if (e.role === 'leader') return 'leader';
  const al = e.sectId ? SECT[e.sectId].align : null;
  if (al === 'orthodox') return 'orthodox';
  if (al === 'demonic') return 'demonic';
  if (al === 'unorthodox') return 'evil';
  if (al === 'imperial') return 'imperial';
  if (al === 'neutral') return 'neutral';
  if (al === 'outland') return 'outland';
  return e.alignment < -10 ? 'evil' : 'orthodox';
}

// ───────── 길에서 만난 사람들의 반응 (지역 화면) ─────────
export const REACTIONS: Record<Rep, { civilian: string[]; orthodox: string[]; evil: string[] }> = {
  nameless: {
    civilian: ['처음 보는 얼굴이구려.', '어디서 오셨소? 이 동네는 밤길이 험하오.', '무림인이신가? 칼 찬 사람은 다 똑같아 보여서.'],
    orthodox: ['어느 문하인가?', '젊은 친구, 강호는 보기보다 깊다네.', '무공을 배운 티가 나는군. 어디서 배웠나?'],
    evil: ['길 비켜, 애송이.', '돈 냄새도 안 나는 놈이군.', '눈 깔아라. 여긴 우리 구역이다.'],
  },
  known: {
    civilian: ['혹시 그 소문의…? 아이고, 몰라뵈었습니다.', '요즘 장터에서 이름을 자주 듣습니다.'],
    orthodox: ['이름은 들었소. 생각보다 젊구려.', '한번 겨뤄 보고 싶었소.'],
    evil: ['요즘 좀 유명하다며? 조심해, 이름값은 칼끝에서 치른다.', '흥, 얼굴 알려진 놈은 오래 못 가.'],
  },
  hero: {
    civilian: ['{호칭}께서 오셨다!', '대협, 지난번 일은 평생 잊지 않겠습니다.', '애들아, 대협 오셨다! 물 떠 오너라!'],
    orthodox: ['소문은 들었소. 한번 겨루고 싶었다.', '정도의 귀감이시오. 무림이 아직 살아 있구려.', '{호칭}, 언제 저희 문파에도 한번 들러 주시오.'],
    evil: ['체, 정파의 개가 왔군.', '착한 척하는 놈들이 제일 역겹지.', '저 자 앞에선 조용히 해. 괜히 엮이지 말고.'],
  },
  villain: {
    civilian: ['(문을 닫고 숨는다)', '(아이의 입을 틀어막고 골목으로 사라진다)', '제, 제발… 가진 건 이것뿐입니다…'],
    orthodox: ['네 놈이 {호칭}로구나. 검을 뽑아라.', '마두가 감히 대로를 활보하는가!', '오늘 이 자리에서 그 악행을 끝내 주마.'],
    evil: ['형님, 모시겠습니다.', '{호칭}의 이름만 대면 장강 어디든 통하지요.', '필요한 게 있으면 말씀만 하십쇼.'],
  },
  top10: {
    civilian: ['(거리가 조용해진다)', '저, 저분이 천하십대고수…', '(사람들이 저절로 길을 비킨다)'],
    orthodox: ['가르침을 청합니다.', '살아서 뵙게 될 줄은 몰랐습니다.', '한 수만 봐 주십시오. 평생의 영광으로 삼겠습니다.'],
    evil: ['살아서 만날 줄이야…', '(침을 삼키며 뒷걸음질친다)', '저 사람한텐 손대지 마라. 목숨이 아깝거든.'],
  },
  expelled: {
    civilian: ['쫓겨난 사람이래.', '저 사람, 문파에서 파문당했다며?', '(수군거리며 힐끔댄다)'],
    orthodox: ['{문파}의 수치를 어찌 낯을 들고 다니는가.', '파문당한 자와는 말을 섞지 않소.', '사문을 저버린 자에게 강호의 길은 좁다네.'],
    evil: ['갈 데 없으면 우리한테 와.', '정파에서 쫓겨났다고? 잘됐네, 이제 우리 편이군.', '규율 따위 개나 주라지. 우리랑 한잔하자고.'],
  },
};

export function reaction(p: Player, rep: Rep, who: 'civilian' | 'orthodox' | 'evil', seed: number) {
  const lastEx = p.expulsions[p.expulsions.length - 1];
  return pick(REACTIONS[rep][who], seed)
    .replace('{호칭}', p.nickname ?? p.name)
    .replace('{문파}', lastEx ? SECT[lastEx.sectId].name : '사문');
}

// ───────── 전투 대사 ─────────
const OPEN: Record<Speaker, Partial<Record<Rep | 'any', string[]>>> = {
  civilian: { any: ['살, 살려 주시오!', '우린 아무 잘못도 없소!'] },
  beast: { any: ['(으르렁거리며 이빨을 드러낸다)', '(낮게 몸을 웅크리고 노려본다)', '(울음소리가 산을 울린다)'] },
  evil: {
    nameless: ['가진 거 다 내놓고 꺼져라!', '애송이 하나가 길을 막는군. 운이 나빴다.', '킬킬, 오늘 술값은 네놈 주머니에서 나오겠군.'],
    hero: ['정의의 사도께서 납셨군. 그 잘난 얼굴부터 뭉개 주지.', '대협이고 뭐고, 칼 앞에선 다 똑같다!'],
    villain: ['혀, 형님이 여기 왜…! 저희는 그냥…', '같은 물에서 노는 처지끼리 이러지 맙시다.'],
    top10: ['처, 천하십대고수…! 어차피 죽을 거, 덤벼라!'],
    any: ['죽고 싶어 환장했구나!', '여기가 누구 땅인 줄 알고!'],
  },
  orthodox: {
    nameless: ['한 수 가르쳐 주겠다.', '젊은 패기는 좋다만, 실력이 따라 줄지 보자.'],
    villain: ['마두! 오늘 네 명이 다했다.', '네가 저지른 피의 값을 치러라!', '사파의 마귀를 베는 데 망설임은 없다.'],
    hero: ['소문의 실력을 직접 보고 싶었소. 실례하겠소.', '정중히 비무를 청하오.'],
    expelled: ['파문당한 자가 아직도 그 무공을 쓰는가. 부끄러운 줄 알라.'],
    any: ['선공은 양보하지.', '무림의 도리로 겨루자.', '검을 뽑아라. 정정당당히.'],
  },
  demonic: {
    hero: ['정파의 영웅이라… 피가 맛있겠군.', '천마의 이름으로, 네 협의를 짓밟아 주마.'],
    villain: ['같은 어둠 속에 있어도 왕은 하나다.'],
    any: ['천마께서 보고 계신다!', '마의 길에 들어선 자는 뒤를 돌아보지 않는다.', '네 피로 교의 제단을 적시리라.'],
  },
  leader: { any: ['문파의 주인으로서 직접 상대해 주지.', '이 자리까지 올라온 것만으로도 칭찬받을 만하다. 허나 여기까지다.', '문파의 이름을 걸고 물러서지 않겠다.'] },
  top10: { any: ['천하십대고수의 이름은 거저 얻은 게 아니다.', '오랜만에 손이 근질거리는군.', '덤벼라. 강호의 높이를 보여 주마.'] },
  hidden: { any: ['…이름은 묻지 마라. 검이 대신 답할 테니.', '경지로 강함을 재는 자는 내 초식을 알아보지 못한다.', '(아무 말 없이 검을 뽑는다)'] },
  guardian: { any: ['백 년을 기다렸다. 자격이 있는지 보자.', '이 병기는 주인을 가린다. 증명해라.', '(돌처럼 굳어 있던 수호자가 눈을 뜬다)'] },
  origin: {
    hero: ['허허, 나를 꺾겠다고? 젊음이 부럽구나.', '그 눈빛, 옛날의 나를 보는 것 같구나.'],
    villain: ['네가 나를 토벌하러 왔다고? 30년 전에도 그렇게 말한 놈들이 있었지.'],
    any: ['오래 살다 보니 별일을 다 겪는군.', '강호는 여전하구나. 와라.'],
  },
  ascended: { any: ['…천 년 만에 바람이 이는구나.', '인간의 몸으로 여기까지 왔단 말인가.', '등선의 문 앞에 선 자여, 한 걸음 더 와 보거라.'] },
  imperial: { any: ['황명이다. 순순히 따르라.', '금의위 앞에서 칼을 뽑는 것은 반역이다.', '관과 무림의 경계를 넘은 대가를 치러라.'] },
  neutral: { any: ['돈 받은 만큼만 일하지. 미안하게 됐어.', '계약은 계약이다.', '개인적인 감정은 없소.'] },
  outland: { any: ['중원 놈들의 무공이 얼마나 대단한지 보자!', '초원의 바람이 너를 쓸어가리라!', '바다를 건너온 칼을 받아 봐라.'] },
};

const REPLY: Record<'good' | 'evil' | 'neutral', string[]> = {
  good: ['물러서면 다치지 않을 것이오.', '죄 없는 이들을 위해, 검을 뽑겠다.', '도리에 따라 상대하겠소.', '한 수 부탁드립니다.'],
  evil: ['시끄럽다. 곧 조용해질 테니.', '피를 보는 게 싫진 않거든.', '네 목숨 값이 얼마나 하는지 보자.', '살려 달라는 말은 미리 연습해 둬라.'],
  neutral: ['길을 비켜 주면 좋겠는데.', '어쩔 수 없군.', '빨리 끝내자.', '덤벼라.'],
};

const WIN_FOE: Record<string, string[]> = {
  beast: ['(비명을 지르며 숲속으로 쓰러진다)', '(마지막 숨을 몰아쉬고 잠잠해진다)'],
  evil: ['크윽… 이 원한, 잊지 않겠다…', '살, 살려 주시오! 다시는 안 그러겠소!', '빌어먹을… 재수가 없었어…'],
  orthodox: ['…졌소. 훌륭한 무공이오.', '내 수련이 부족했구려. 가르침에 감사하오.', '다음엔 지지 않겠소.'],
  demonic: ['천마여… 용서하소서…', '크흐흐… 마의 길은 끝나지 않는다…'],
  leader: ['이 나이에 이런 패배를 맛보다니… 강호는 넓구나.', '문파의 이름에 먹칠을 했군…'],
  top10: ['…세월이 흐르는구나. 자리를 내주마.', '이 자리, 오래 지켜 봐라. 생각보다 무거울 것이다.'],
  hidden: ['…좋은 눈을 가졌군. 이름 정도는 기억해 두지.', '내 초식을 꺾다니. 강호에 아직 볼 것이 남았구나.'],
  guardian: ['…자격을 인정한다. 가져가라.', '(수호자가 무릎을 꿇고 길을 연다)'],
  any: ['크윽…!', '말도 안 돼…', '이, 이럴 수가…'],
};
const LOSE_FOE: Record<string, string[]> = {
  evil: ['킬킬, 꼴좋다.', '다음엔 목숨까지 가져가 주마.'],
  orthodox: ['아직 멀었소. 정진하시오.', '좋은 승부였소. 다음을 기약하지.'],
  demonic: ['약하다. 마의 제물로도 쓸모가 없군.'],
  top10: ['아직은 이르다. 십 년 뒤에 다시 와라.'],
  any: ['이것이 실력 차이다.', '돌아가라. 오늘은 살려 주지.'],
};

export function battleLines(enemy: Person, p: Player, rep: Rep, top: string[], seed: number) {
  const sp = speakerOf(enemy, top);
  const table = OPEN[sp];
  const pool = table[rep] ?? table.any ?? OPEN.evil.any!;
  const tone = p.alignment >= 30 ? 'good' : p.alignment <= -30 ? 'evil' : 'neutral';
  // 문파 기풍(소림·무당·당가·녹림 등)이 있으면 그 말투를 섞는다
  const f = sp === 'beast' || sp === 'guardian' ? null : flavorOf(enemy.sectId);
  const fl = f ? BY_FLAVOR[f] : undefined;
  const mix = (base: readonly string[], extra: readonly string[] | undefined, s: number) => pick(extra?.length ? [...extra, ...extra, ...base] : base, s);
  return {
    speaker: sp,
    open: mix(pool, fl?.open, seed),
    reply: pick(REPLY[tone], seed >> 3),
    foeLose: mix(WIN_FOE[sp] ?? WIN_FOE.any, fl?.defeat, seed >> 5),
    foeWin: mix(LOSE_FOE[sp] ?? LOSE_FOE.any, fl?.victory, seed >> 7),
  };
}

/** 문파 이름으로 말투 기풍을 찾는다 (없으면 null) */
export function flavorOf(sectId: string | null | undefined): Flavor | null {
  const name = sectId ? SECT[sectId]?.name : undefined;
  if (!name) return null;
  return (Object.keys(FLAVOR_SECTS) as Flavor[]).find((k) => FLAVOR_SECTS[k].some((n) => name.includes(n))) ?? null;
}

const SHOUT = ['받아라, {m}!', '{m}!', '이것이 나의 {m}이다!', '보아라 — {m}!', '마지막이다. {m}!', '{m}… 끝을 보자!'];
export const ultimateShout = (move: string, seed: number) => pick(SHOUT, seed).replace('{m}', `「${move}」`);

// ───────── 진행 서술 ─────────
const REALM_LINES = [
  '몸 안에 처음으로 기가 흐르는 길이 열렸다. 삼류라 해도 이제는 무인이다.',
  '기혈이 막힘없이 돌기 시작했다. 이류의 문턱을 넘었다.',
  '한 초식 한 초식이 몸에 붙는다. 일류 고수의 반열에 들었다.',
  '검끝에서 기운이 뻗어 나간다. 절정. 강호가 이름을 기억하기 시작하는 경지다.',
  '초식을 버리자 초식이 따라온다. 초절정의 경지에 올랐다.',
  '내외의 기운이 하나로 돌아간다. 화경 — 반로환동의 경지. 세월이 그대를 비껴간다.',
  '하늘과 땅의 이치가 손끝에 닿는다. 현경. 강호에서 이 경지를 본 자는 손에 꼽는다.',
  '삶과 죽음의 경계가 흐려진다. 생사경. 천지의 기운이 요동친다.',
  '육신의 굴레가 풀린다. 등선. 이제 그대는 전설 그 자체다.',
];
export const realmNarration = (stage: number) => REALM_LINES[realmIndex(stage)];

const ARRIVAL: Record<string, string[]> = {
  henan: ['사방에서 모인 관도가 하나로 엮이는 곳. 숭산의 종소리가 멀리서 들린다.', '중원의 배꼽, 하남. 장터마다 무림인이 넘친다.'],
  hebei: ['황도의 성벽이 하늘을 가린다. 금의위의 눈이 어디에나 있다.', '관병의 행렬이 길을 막는다. 여기서는 칼을 함부로 뽑지 않는 게 좋다.'],
  shanxi: ['태행산의 험준한 고개마다 산채의 깃발이 펄럭인다.', '바람이 거칠다. 녹림의 땅에 들어섰다.'],
  shandong: ['대운하를 따라 배들이 쉴 새 없이 오간다. 바다 냄새가 섞인 바람.', '태산이 멀리 솟아 있다. 오악의 으뜸이다.'],
  shaanxi: ['옛 도읍의 기와지붕 너머로 화산의 봉우리가 칼날처럼 솟았다.', '도가의 향 냄새가 산자락을 감싼다.'],
  gansu: ['모래바람이 성벽을 때린다. 변방의 하늘은 언제나 누렇다.', '서북의 관문. 이 너머부터는 중원의 법이 닿지 않는다.'],
  sichuan: ['촉도의 벼랑길을 겨우 넘었다. 안개 낀 계곡마다 독 냄새가 감돈다.', '매운 향신료 냄새. 당가의 땅이다. 아무것도 함부로 만지지 말 것.'],
  hubei: ['장강이 굽이쳐 흐른다. 무당산의 운무가 강물 위로 내려앉았다.', '수로의 요충. 배 위에서도 칼을 놓지 않는 자들이 많다.'],
  anhui: ['끝없는 들판에 벼가 익어 간다. 평화로워 보이지만 남궁의 검이 이곳을 지킨다.'],
  jiangnan: ['비단 같은 강남의 물길. 기루의 등불이 밤새 꺼지지 않는다.', '돈과 사람이 넘쳐 나는 곳. 정보도, 음모도 넘쳐 난다.'],
  hunan: ['남악 형산의 봉우리가 구름 위로 솟았다. 기러기가 줄지어 날아간다.'],
  jiangxi: ['항구에 밀수선이 숨어 있다. 바다 건너 온 물건과 사람이 섞이는 곳.'],
  yunnan: ['밀림의 습기가 숨을 막는다. 발밑을 조심하라, 독충이 우글댄다.'],
  lingnan: ['남쪽 항구. 낯선 말과 낯선 얼굴, 이국의 향료 냄새.'],
  xinjiang: ['사막 너머 천산의 만년설이 빛난다. 검은 깃발 — 천마신교의 땅이다.', '낙타 방울 소리가 끝없는 모래 위로 흩어진다.'],
  qinghai: ['고원의 공기가 희박하다. 곤륜산맥이 하늘의 끝처럼 이어진다.'],
  tibet: ['설산 사이로 라마승의 독경 소리가 울린다. 숨 쉬기조차 버겁다.'],
  india: ['머나먼 천축. 사원의 종소리와 향 연기가 하늘로 오른다.'],
  beihai: ['바다가 얼어붙었다. 숨결마저 얼음이 되는 북쪽 끝.'],
  mongol: ['풀과 하늘뿐인 초원. 말발굽 소리가 땅을 울린다.'],
  nanman: ['원시의 밀림. 짐승의 울음과 북소리가 섞여 들린다.'],
  donghai: ['파도 너머 섬들이 안개에 가려 있다. 칼을 찬 이국의 무사들이 부두를 서성인다.'],
  nanhai: ['열대의 섬. 야자수 그늘 아래 해남파의 검객들이 검을 닦는다.'],
};
export const arrivalLine = (regionId: string, r: Rng) => r.pick(ARRIVAL[regionId] ?? ['낯선 땅에 닿았다.']);

const MASTER_WELCOME = {
  orthodox: ['오늘부터 너는 본문의 제자다. 무공보다 먼저 사람이 되어라.', '검을 배우기 전에 검을 거둘 줄 아는 법을 배워라.', '본문의 계율은 엄하다. 그 무게를 잊지 마라.'],
  unorthodox: ['여기선 강한 놈이 법이다. 살아남아라.', '배신만 하지 마라. 나머진 네 알아서 해.', '쓸 만한 놈인지 곧 알게 되겠지.'],
  demonic: ['천마께 무릎을 꿇어라. 오늘부터 네 피는 교의 것이다.', '마의 길은 빠르다. 대가는 언젠가 치르게 될 것이다.'],
  neutral: ['돈 되는 일 하고, 약속은 지켜라. 그게 우리 법이다.', '의뢰인을 배신하는 순간 끝이다. 명심해.'],
  outland: ['중원의 무공과는 다르다. 몸이 먼저 기억하게 하라.', '고향을 지키는 것, 그것이 우리 무공의 뿌리다.'],
  imperial: ['황명이 곧 하늘의 뜻이다. 의심하지 마라.', '충성. 그 두 글자 외에는 필요 없다.'],
} as const;
export function masterWelcome(sectId: string, seed: number) {
  const s = SECT[sectId];
  return `"${pick(MASTER_WELCOME[s.align], seed)}"`;
}

const CLIENT_LINES: Record<string, string[]> = {
  subdue: ['제발 좀 도와주시오. 놈들 때문에 장사를 못 하고 있소.', '관병은 코빼기도 안 보이고… 무림 분들밖에 믿을 데가 없소.'],
  escort: ['물건만 무사히 닿으면 됩니다. 사례는 넉넉히 하지요.', '노리는 자가 있다는 소문이 있습니다. 부디 조심하십시오.'],
  relief: ['아이들이 굶고 있습니다… 뭐라도 도와주십시오.', '하늘이 무심하지요. 사람이라도 사람을 도와야지요.'],
  intel: ['이 일은 아무도 몰라야 하오. 알겠소?', '정보는 칼보다 무서운 법이오.'],
  bounty: ['놈은 교활하오. 방심하지 마시오.', '관아에서 보증하는 현상금이오. 틀림없이 지급하지.'],
  duel: ['그쪽 실력을 보고 싶다더군요. 거절하면 겁쟁이라 떠들 겁니다.'],
  explore: ['거기 들어갔다 나온 사람이 없다던데… 정말 가시렵니까?'],
  mediate: ['피를 보기 전에 누군가 나서야 합니다.', '양쪽 다 고집이 대단하오. 쉽지 않을 거요.'],
  contract: ['…아무것도 묻지 마시오. 돈은 충분하오.', '이 일이 새 나가면 우리 둘 다 끝이오.'],
  cult: ['교의 뜻을 의심하는가?', '천마께서 지켜보신다. 실패는 용서받지 못한다.'],
  mission: ['문파의 명이다. 소홀히 하지 마라.', '이번 일로 너의 쓸모를 보여라.'],
};
export const clientLine = (type: string, seed: number) => pick(CLIENT_LINES[type] ?? ['부탁드립니다.'], seed);

export const OLD_AGE = [
  '거울 속 얼굴에 주름이 늘었다. 검을 쥔 손이 예전 같지 않다.',
  '아침마다 무릎이 시리다. 그래도 눈은 어느 때보다 밝다.',
  '젊은 날의 기세는 사라졌지만, 싸움을 읽는 눈은 깊어졌다.',
];

export { seedOf };

// 기획서 '세계 지도' 탭
export interface Region {
  id: string;
  name: string;
  outland: boolean;
  feature: string;
  sects: string[]; // 문파 이름 (sects.json의 name과 일치)
  links: Record<string, number>; // 이웃 지역 id → 말 기준 일수
  water?: boolean; // 장강·대운하·바닷길 경유 지역
  x: number; // 지도 좌표 (0~100)
  y: number;
}

const R = (id: string, name: string, outland: boolean, feature: string, sects: string[], x: number, y: number): Region => ({
  id, name, outland, feature, sects, links: {}, x, y,
});

export const REGIONS: Region[] = [
  R('henan', '하남', false, '교통의 중심, 관도 밀집', ['소림사', '숭산파', '제갈세가', '천기각', '살막'], 60, 46),
  R('hebei', '하북', false, '황도. 관부의 힘이 가장 강함', ['하북팽가', '금의위', '동창', '황실무고', '천하표국', '일월신교'], 64, 30),
  R('shanxi', '산서', false, '험한 태행산, 산채가 많음', ['항산파', '녹림'], 54, 34),
  R('shandong', '산동', false, '대운하와 바다', ['태산파', '황보세가', '산동악가'], 72, 38),
  R('shaanxi', '섬서', false, '옛 도읍, 도가의 명산', ['화산파', '종남파', '전진교', '고묘파'], 46, 44),
  R('gansu', '감숙', false, '서북 관문, 변방 전장', ['공동파', '흑풍대'], 36, 38),
  R('sichuan', '사천', false, '험한 촉도, 독과 암기', ['아미파', '청성파', '사천당가', '혈영문'], 38, 58),
  R('hubei', '호북', false, '장강 중류, 수로의 요충', ['무당파', '무한진가', '장강수로채'], 56, 56),
  R('anhui', '안휘', false, '넓은 평야, 농촌', ['남궁세가', '배교'], 68, 50),
  R('jiangnan', '강남', false, '부유한 대도시, 상업의 중심', ['모용세가', '모산파', '진주언가', '청운검관', '홍운상단', '조방', '염방', '하오문', '의선문'], 76, 56),
  R('hunan', '호남', false, '남악 형산', ['형산파'], 56, 66),
  R('jiangxi', '강서·복건', false, '항구와 밀수', ['사도련', '흑룡방', '신검문'], 70, 68),
  R('yunnan', '운남', false, '밀림과 독충', ['점창파', '독문(오독문)'], 38, 74),
  R('lingnan', '영남', false, '남쪽 항구, 외래 문물', ['귀왕곡', '수리도장'], 60, 80),
  R('xinjiang', '신강', true, '서역 길목, 사막과 천산', ['천산파', '천마신교', '명교', '서역마승문'], 10, 26),
  R('qinghai', '청해', true, '고원, 곤륜산맥', ['곤륜파'], 24, 46),
  R('tibet', '서장', true, '설산과 밀교', ['포달랍궁', '혈교'], 18, 62),
  R('india', '천축', true, '머나먼 서쪽', ['천축반야문'], 6, 80),
  R('beihai', '북해', true, '얼어붙은 바다', ['북해빙궁', '북명마궁'], 62, 4),
  R('mongol', '몽고 초원', true, '유목과 기마', ['초원신궁문'], 52, 16),
  R('nanman', '남만', true, '원시 밀림', ['남만야수궁'], 44, 90),
  R('donghai', '동해', true, '섬과 바다 건너 섬나라', ['해외삼도', '동영 인자문'], 92, 48),
  R('nanhai', '남해', true, '열대의 섬', ['해남파'], 72, 92),
];

const LINKS: [string, string, number][] = [
  ['henan', 'anhui', 5], ['henan', 'shanxi', 5], ['henan', 'hebei', 6], ['henan', 'shandong', 6], ['henan', 'hubei', 6], ['henan', 'shaanxi', 7],
  ['hebei', 'shanxi', 5], ['hebei', 'shandong', 6], ['hebei', 'mongol', 12],
  ['shanxi', 'shaanxi', 7], ['shanxi', 'mongol', 10],
  ['shandong', 'anhui', 6], ['shandong', 'jiangnan', 8],
  ['shaanxi', 'gansu', 8], ['shaanxi', 'hubei', 8], ['shaanxi', 'sichuan', 10],
  ['gansu', 'qinghai', 8], ['gansu', 'mongol', 15], ['gansu', 'xinjiang', 20],
  ['sichuan', 'yunnan', 10], ['sichuan', 'hubei', 10], ['sichuan', 'qinghai', 12], ['sichuan', 'tibet', 18],
  ['hubei', 'hunan', 6], ['hubei', 'anhui', 7],
  ['anhui', 'jiangnan', 5],
  ['jiangnan', 'jiangxi', 7], ['jiangnan', 'donghai', 10],
  ['hunan', 'jiangxi', 7], ['hunan', 'lingnan', 9], ['hunan', 'yunnan', 12],
  ['jiangxi', 'lingnan', 9],
  ['yunnan', 'nanman', 10], ['yunnan', 'lingnan', 12], ['yunnan', 'tibet', 18],
  ['lingnan', 'nanhai', 6], ['lingnan', 'nanman', 12],
  ['xinjiang', 'qinghai', 18], ['xinjiang', 'tibet', 20],
  ['qinghai', 'tibet', 15], ['tibet', 'india', 20], ['beihai', 'mongol', 15],
];
export const REGION = Object.fromEntries(REGIONS.map((r) => [r.id, r])) as Record<string, Region>;
for (const [a, b, d] of LINKS) { REGION[a].links[b] = d; REGION[b].links[a] = d; }

// 물길: 장강(사천·호북·안휘·강남), 대운하(하북·산동·강남), 바닷길(강남↔동해, 영남↔남해)은 배로 ×0.6
const WATER_PAIRS = new Set(['sichuan-hubei', 'hubei-anhui', 'anhui-jiangnan', 'hebei-shandong', 'shandong-jiangnan', 'jiangnan-donghai', 'lingnan-nanhai']);
export const isWaterway = (a: string, b: string) => WATER_PAIRS.has(`${a}-${b}`) || WATER_PAIRS.has(`${b}-${a}`);
export const WINTER_REGIONS = new Set(['beihai', 'mongol', 'xinjiang', 'qinghai', 'tibet']);
/** 소요파는 해마다 무작위 지역, 천외천·무명곡은 지도에 없음 */
export const WANDERING_SECTS = ['소요파'];
export const HIDDEN_SECTS = ['천외천', '무명곡'];

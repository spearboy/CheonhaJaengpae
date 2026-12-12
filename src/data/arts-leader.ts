// 우두머리 전용 무공: 그 문파의 우두머리(천마신교는 교주)가 되어야만 전수받는다.
// arts.json은 기획서에서 다시 만들어지는 파일이라 여기에 따로 둔다. rules.ts ARTS와 moves.ts가 함께 읽는다.
import type { ArtData } from '../core/types';
import type { MoveSet } from '../core/moves';

/** 천마신공 (arts.json a202): 천마검공을 익히고 제 위력으로 펼치려면 이 심법이 있어야 한다 */
export const CHEONMA_SINGONG = 'a202';
export const CHEONMA_SWORD = 's39L1';
export const CHEONMA_AVATAR = 's39L2';

export const LEADER_ARTS: (ArtData & { moves: MoveSet })[] = [
  {
    id: CHEONMA_SWORD, name: '천마검공', sectId: 's39', grade: 'secret', family: 'sword', natures: ['demonic', 'yang', 'hard'], power: 1.6, main: 'str', sub: 'qi',
    desc: '초대 천마가 창안한 천마신공을 익힌 자만 펼칠 수 있는 천마신교 제일의 검법. 천마신공을 심법으로 두지 않으면 위력이 30% 꺾인다',
    leaderOnly: true, requires: CHEONMA_SINGONG,
    moves: { moves: ['천마섬', '마영분광', '혈운단천', '흑뢰참'], finishers: ['만마앙천', '천마멸겁'], ultimate: '천마개천' },
  },
  {
    id: CHEONMA_AVATAR, name: '천마강림', sectId: 's39', grade: 'secret', family: 'mind', natures: ['demonic', 'yang', 'hard'], power: 1, main: 'qi', sub: 'str',
    desc: '하늘의 마(魔)가 강림한 듯한 힘을 몸에 받아들인다. 한 전투에 한 번, 잠시 압도적인 강함을 얻는다 (심법 칸에 두지 않아도 된다)',
    leaderOnly: true, form: 'avatar',
    moves: { moves: ['마기역류'], finishers: ['천마현신'], ultimate: '천마강림' },
  },
];

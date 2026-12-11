// 놀기: 주루·찻집·도박장·기루. 소문을 듣고 숨은 사건(의뢰)이 생길 수 있지만, 문파 성향에 따라 평판이 깎인다
import { isBusy } from './game';
import { makeQuest } from './quests';
import { REGION } from '../data/world';
import { SECT, artsOfSect } from './rules';
import { boardOf } from './sim';
import { chronicle, withWorldRng } from './state';
import type { GameState, QuestType } from './types';

export type LeisureId = 'tavern' | 'teahouse' | 'gamble' | 'brothel';
export const LEISURE: Record<LeisureId, { name: string; cost: number; days: number; rumor: number; icon: string; desc: string }> = {
  teahouse: { name: '찻집', cost: 2, days: 1, rumor: 0.25, icon: 'book', desc: '차를 마시며 이야기꾼의 말을 듣는다' },
  tavern: { name: '주루', cost: 5, days: 1, rumor: 0.35, icon: 'people', desc: '술잔을 기울이며 강호 소식을 듣는다' },
  gamble: { name: '도박장', cost: 10, days: 1, rumor: 0.2, icon: 'luck', desc: '판돈 10냥. 행운이 높으면 딴다' },
  brothel: { name: '기루', cost: 30, days: 2, rumor: 0.45, icon: 'heart', desc: '온갖 소문이 모이는 곳' },
};

/** 문파의 기풍: 불가는 술·도박·기루 모두 금하고, 도가·정파·황실은 도박과 기루를 꺼린다. 사파·마교·중립은 개의치 않는다 */
export function leisurePenalty(s: GameState, id: LeisureId): { sectFame: number; fame: number; why: string } | null {
  const m = s.player.membership;
  if (!m) return null;
  const sect = SECT[m.sectId];
  const natures = new Set(artsOfSect(m.sectId).flatMap((a) => a.natures));
  if (sect.align !== 'orthodox' && sect.align !== 'imperial') return null;
  if (natures.has('buddhist')) return id === 'teahouse' ? null : { sectFame: id === 'tavern' ? 10 : 30, fame: id === 'tavern' ? 2 : 6, why: '불가의 계율을 어겼다' };
  if (id === 'teahouse' || id === 'tavern') return null;
  return { sectFame: natures.has('taoist') ? 20 : 12, fame: 4, why: natures.has('taoist') ? '청정한 도문의 이름을 더럽혔다' : '명문의 체면을 깎았다' };
}

const RUMOR_TYPES: QuestType[] = ['subdue', 'bounty', 'explore', 'intel', 'escort', 'mediate'];
const RUMOR_LINES = ['옆자리 취객이 목소리를 낮춘다.', '이야기꾼이 부채를 접으며 귀띔한다.', '점소이가 은자를 받고 슬쩍 일러 준다.', '낯선 사내들의 대화가 귀에 들어온다.'];

export function leisure(s: GameState, id: LeisureId): { text: string[]; good: boolean } | string {
  const p = s.player, L = LEISURE[id];
  if (!p.alive || p.retired) return '이 인물의 강호 행보는 끝났다';
  if (isBusy(s)) return '다른 일을 하는 중이다';
  if (p.silver < L.cost) return `은자 ${L.cost}냥이 필요하다`;
  p.silver -= L.cost;
  const text: string[] = [`${REGION[p.regionId].name}의 ${L.name}에서 시간을 보냈다. (은자 −${L.cost})`];
  let good = false;
  if (id === 'gamble') {
    const win = withWorldRng(s, (r) => r.chance(Math.min(0.75, 0.35 + p.stats.luck / 100)));
    const gain = win ? withWorldRng(s, (r) => r.int(15, 40)) : 0;
    p.silver += gain;
    text.push(win ? `패가 잘 붙었다. 은자 ${gain}냥을 땄다.` : '판돈을 모두 잃었다.');
    good = win;
  }
  // 소문: 들을 수도, 못 들을 수도 있다. 들으면 이 지역 의뢰판에 숨은 사건이 붙는다
  if (withWorldRng(s, (r) => r.chance(Math.min(0.8, L.rumor + p.stats.luck / 400)))) {
    const board = boardOf(s, p.regionId);
    const q = withWorldRng(s, (r) => makeQuest(s.world, r, p, p.regionId, r.pick(RUMOR_TYPES)));
    q.silver = Math.round(q.silver * 1.5); q.fame = Math.round(q.fame * 1.3);
    q.title = `[소문] ${q.title}`;
    board.push(q);
    text.push(`${withWorldRng(s, (r) => r.pick(RUMOR_LINES))} “${q.title.replace('[소문] ', '')}” — 새 사건이 의뢰판에 붙었다. (보상이 넉넉하다)`);
    good = true;
  } else text.push('쓸 만한 소문은 듣지 못했다.');
  const pen = leisurePenalty(s, id);
  if (pen) {
    p.membership!.sectFame = Math.max(0, p.membership!.sectFame - pen.sectFame);
    p.fame = Math.max(0, p.fame - pen.fame);
    text.push(`${pen.why}. 문파 명성 −${pen.sectFame}, 강호 명성 −${pen.fame}.`);
    if (id === 'brothel' || id === 'gamble') chronicle(s, `${p.name}이(가) ${L.name}에 드나든다는 말이 돈다.`, false, true);
  }
  p.busyUntilDay = s.world.day + L.days; p.busyLabel = L.name;
  return { text, good };
}

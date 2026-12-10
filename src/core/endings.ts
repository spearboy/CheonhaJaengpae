// 기획서 '엔딩 시스템', '세부 결정 사항 > 엔딩 조건'
import { EVENT } from './events';
import { SECT, SECTS } from './rules';
import { chronicle, notify } from './state';
import type { EndingId, GameState } from './types';

export const ENDINGS: Record<EndingId, { name: string; desc: string; text: string }> = {
  unify: { name: '천하통일', desc: '무림맹·사도련·마교 중 둘 이상을 휘하에 두거나 전체 문파의 3분의 2를 복속, 강호 명성 9000 이상', text: '강호의 깃발이 하나로 모였다. 이제 누구도 그대의 이름 앞에서 고개를 들지 못한다.' },
  strongest: { name: '천하제일고수', desc: '자기 문파와 마교를 포함한 모든 문파의 최강자를 이김. 생사경 이상', text: '하늘 아래 더는 겨룰 상대가 없다. 천하제일고수, 그 이름이 신화가 되었다.' },
  peace: { name: '세계평화', desc: '정 성향 +60 이상, 정사대전이나 마교 침공을 싸움 없이 끝낸 횟수 2회 이상, 진행 중인 전쟁 없음', text: '칼을 뽑지 않고 칼을 거두게 했다. 강호에 처음으로 긴 평화가 찾아왔다.' },
  hero: { name: '최강의 의협', desc: '정 성향 +90 이상, 강호 명성 8000 이상, 협행 누적 500 이상', text: '양민들은 그대의 이름을 부적처럼 문간에 붙였다. 대협, 그 두 글자로 충분했다.' },
  villain: { name: '악의 정점', desc: '사 성향 −90 이하, 그리고 사도련·마교 맹주 또는 천하십대고수 1위', text: '어둠이 그대를 왕으로 모셨다. 강호의 모든 아이가 그대의 이름을 들으면 울음을 그친다.' },
  retire: { name: '은거', desc: '50세 이후 스스로 강호를 떠남', text: '검을 내려놓고 산으로 들어갔다. 강호는 그대를 전설로만 기억한다.' },
  natural: { name: '천수', desc: '수명이 다해 사망', text: '긴 생을 다하고 눈을 감았다. 그대가 걸은 길이 곧 그대의 묘비명이다.' },
  violent: { name: '비명횡사', desc: '생사결에서 사망', text: '생사결의 끝에서 쓰러졌다. 강호는 냉정하게 다음 이름을 부른다.' },
};

const UNION = ['사도련', '천마신교', '소림사']; // 사도련·마교·무림맹(소림이 맹주)

export function checkEndings(s: GameState): EndingId[] {
  const p = s.player, w = s.world;
  const got: EndingId[] = [];
  const active = SECTS.filter((x) => !w.sects[x.id].destroyed);
  const vassals = active.filter((x) => w.sects[x.id].vassalOf === 'player' || p.membership?.sectId === x.id && p.membership.rank === 3);
  const unionHeld = UNION.filter((n) => vassals.some((v) => v.name === n)).length;
  if ((unionHeld >= 2 || vassals.length >= (active.length * 2) / 3) && p.fame >= 9000) got.push('unify');
  if (p.stage >= 22 && active.every((x) => p.beatStrongest.includes(x.id))) got.push('strongest');
  const war = w.events.some((e) => EVENT[e.id].size === 'major' && e.id !== 'blood_revival');
  if (p.alignment >= 60 && w.peacefulEnds >= 2 && !war) got.push('peace');
  if (p.alignment >= 90 && p.fame >= 8000 && (p.tagTotals.chivalry ?? 0) >= 500) got.push('hero');
  const leadsEvil = p.membership?.rank === 3 && ['사도련', '천마신교'].includes(SECT[p.membership.sectId].name);
  if (p.alignment <= -90 && (leadsEvil || w.top10[0] === 'player')) got.push('villain');
  return got.filter((e) => !p.endings.includes(e));
}

/** 새로 달성한 엔딩을 기록한다. 게임은 계속된다 */
export function grantEndings(s: GameState, ids: EndingId[]) {
  for (const id of ids) {
    if (s.player.endings.includes(id)) continue;
    s.player.endings.push(id);
    notify(s, `엔딩: ${ENDINGS[id].name}`, ENDINGS[id].text, 'good', true);
    chronicle(s, `${s.player.name}이(가) '${ENDINGS[id].name}'에 이르렀다.`, true, true);
  }
}

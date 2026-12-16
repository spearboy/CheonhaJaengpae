// 공성전 뒤 문파의 처리: 복속(우두머리를 살려 두고 휘하로) · 흡수(문도를 내 문파로) · 봉문(문을 닫게 함).
// 결과는 SectState.conquest에 '정복한 문파 id'로 남는다. 인물이 아니라 문파를 적어 두므로
// 정복한 우두머리가 물러나거나 죽어도, 후속 세계로 넘어가도(conquestSnapshot) 누가 이 땅을 쥐었는지 이어진다.
// 이 파일은 전투 모듈을 부르지 않는다 (aftermath.ts·power.ts가 불러도 순환이 생기지 않게).
import { addFame, applyTags } from './actions/common';
import { type Fate, resolveAftermath } from './aftermath';
import { powerOf } from './power';
import { SECT, leaderTitle } from './rules';
import { chronicle, curMonth, notify } from './state';
import type { Conquest, ConquestHow, GameState } from './types';

const PLAYER_ID = 'player';

export const HOW_NAME: Record<ConquestHow, string> = { vassal: '복속', absorb: '흡수', seal: '봉문' };

export interface HowOption {
  id: ConquestHow;
  label: string;
  desc: string;
  /** 고를 수 없으면 그 까닭 */
  blocked?: string;
}

/** 원래 우두머리가 아직 살아서 그 자리에 있는가 (복속의 조건) */
export function leaderKept(s: GameState, sectId: string, leaderId: string | undefined): boolean {
  if (!leaderId) return false;
  const x = s.world.people[leaderId];
  return !!x && x.alive && s.world.sects[sectId]?.leaderId === leaderId;
}

/** 정복한 문파를 어떻게 할지: 고를 수 있는 길 */
/** kept: 우두머리가 자리에 남는지 (처분을 고르는 중이면 그 처분으로 미리 정한다). 없으면 지금 세상 상태로 본다 */
export function conquestOptions(s: GameState, sectId: string, leaderId?: string, kept = leaderKept(s, sectId, leaderId)): HowOption[] {
  const title = leaderTitle(sectId);
  const name = SECT[sectId].name;
  const mine = s.player.membership ? SECT[s.player.membership.sectId].name : '내 문파';
  const members = Object.values(s.world.people).filter((x) => x.alive && x.sectId === sectId).length;
  return [
    {
      id: 'vassal', label: `복속: ${title}을(를) 살려 두고 휘하로 삼는다`,
      desc: `${name}은(는) 이름과 문도를 지키되 ${mine}의 깃발 아래 든다. 세력도에는 ${mine}의 땅으로 표시되고 세력이 고스란히 더해진다. 그 문파는 그대를 깍듯이 대한다.`,
      blocked: kept ? undefined : `${title}이(가) 그 자리에 없어 복속을 맹세받을 사람이 없다`,
    },
    {
      id: 'absorb', label: `흡수: 문도를 ${mine}에 거둔다`,
      desc: `${name}의 간판을 내리고 남은 문도 ${members}명을 ${mine}의 장로·제자로 받아들인다. 그 땅과 문도가 모두 ${mine}의 것이 된다.${kept ? ` ${title}은(는) 장로가 된다.` : ''}`,
    },
    {
      id: 'seal', label: '봉문: 산문을 닫게 한다',
      desc: `${name}은(는) 강호에서 문을 닫는다. 세력은 사라지지만 그대의 문파가 얻는 것도 없다. 강호의 긴장이 크게 오르고 원한이 남는다.`,
    },
  ];
}

/** 정복한 문파의 처리를 확정한다. 실패하면 사유 문자열 */
export function applyConquest(s: GameState, sectId: string, how: ConquestHow, leaderId?: string): { title: string; text: string } | string {
  const p = s.player;
  const m = p.membership;
  if (!m || m.rank !== 3) return '문파의 우두머리만 정복한 문파를 처리할 수 있다';
  const st = s.world.sects[sectId];
  if (!st || st.destroyed) return '이미 문을 닫은 문파다';
  const opt = conquestOptions(s, sectId, leaderId).find((o) => o.id === how);
  if (!opt || opt.blocked) return opt?.blocked ?? '그렇게 할 수 없다';
  const my = m.sectId, name = SECT[sectId].name, mine = SECT[my].name;
  const lines: string[] = [];
  const base = powerOf(s.world, p, sectId)?.base;
  st.conquest = { how, by: my, byName: p.name, month: curMonth(s), ...(how === 'absorb' && base ? { power: Math.round(base) } : {}) } satisfies Conquest;
  if (how === 'vassal') {
    st.vassalOf = PLAYER_ID;
    st.relation = Math.max(-100, Math.min(100, st.relation + 10));
    m.sectFame = Math.min(1000, m.sectFame + 30);
    lines.push(`${name}이(가) ${mine}의 깃발 아래 들었다. 산문에 ${mine}의 깃발이 함께 걸렸다.`);
    chronicle(s, `${name}이(가) ${p.name}의 ${mine}에 복속했다.`, true, true);
  } else if (how === 'absorb') {
    const people = Object.values(s.world.people).filter((x) => x.alive && x.sectId === sectId);
    for (const x of people) {
      x.sectId = my;
      if (x.role === 'leader') x.role = 'elder';
    }
    st.leaderId = null;
    st.destroyed = true;
    st.vassalOf = undefined;
    m.sectFame = Math.min(1000, m.sectFame + 60);
    applyTags(s, { expand_power: 1 });
    lines.push(`${name}의 현판이 내려졌다. 문도 ${people.length}명이 ${mine}의 이름으로 다시 절을 올렸다.`);
    chronicle(s, `${name}이(가) ${p.name}의 ${mine}에 흡수되어 사라졌다.`, true, true);
  } else {
    st.destroyed = true;
    st.vassalOf = undefined;
    st.relation = -100;
    s.world.tension = Math.min(100, s.world.tension + 6);
    addFame(s, 100, false);
    lines.push(`${name}의 산문이 굳게 닫혔다. 문도들은 뿔뿔이 흩어지며 그대의 이름을 이를 갈며 되뇌었다.`);
    chronicle(s, `${p.name}이(가) ${name}을(를) 봉문시켰다.`, true, true);
  }
  notify(s, HOW_NAME[how], lines[0], how === 'seal' ? 'event' : 'good');
  return { title: `${name} ${HOW_NAME[how]}`, text: lines.join(' ') };
}

/** 화면 없이 넘길 때: 우두머리가 남아 있으면 복속, 아니면 흡수 */
export const defaultConquest = (s: GameState, sectId: string, leaderId?: string): ConquestHow => (leaderKept(s, sectId, leaderId) ? 'vassal' : 'absorb');

/** 우두머리가 그 자리에 남는 처분 (복속을 고를 수 있다) */
export const keepsLeader = (fate: Fate) => fate === 'respect' || fate === 'humiliate' || fate === 'capture';

/** 공성전 처분 창: 우두머리의 처분과 문파의 처리를 함께 확정한다 */
export function resolveSiegeAftermath(s: GameState, fate: Fate, how: ConquestHow): { title: string; text: string } | string {
  const a = s.player.aftermath;
  if (!a?.siegeOf) return '공성전의 끝이 아니다';
  const sectId = a.siegeOf, leaderId = a.worldId;
  if (how === 'vassal' && !(keepsLeader(fate) && leaderKept(s, sectId, leaderId))) return '우두머리를 살려 그 자리에 두어야 복속시킬 수 있다';
  const fateOut = resolveAftermath(s, fate);
  if (typeof fateOut === 'string') return fateOut;
  const c = applyConquest(s, sectId, how, leaderId);
  if (typeof c === 'string') return { title: fateOut.title, text: `${fateOut.text} ${c}` };
  return { title: c.title, text: `${fateOut.text} ${c.text}` };
}

// 후속 세계로 넘기는 판도는 meta.ts realmOf가 적는다: 복속은 vassalOf='player', 봉문·흡수는 destroyed, 흡수한 쪽은 realm.absorbed.

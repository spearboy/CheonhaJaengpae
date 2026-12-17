// 한평생의 세 막: 1막 성장(제자 → 장로급), 2막 계승(장로급 → 우두머리), 3막 쟁패(우두머리 → 천하통일).
// 화면 위쪽 '지금의 목표' 줄이 이 값을 그대로 보여 준다. 수치는 기존 규칙(updateRank·succession·challengeLeader·checkEndings)에서 읽기만 한다.
import { checkEndings } from './endings';
import { DAYS_PER_MONTH, SECT, SECTS, ageOf, leaderTitle, realmName } from './rules';
import { ABDICATE_AGE } from './sim';
import type { GameState } from './types';

export type ActId = 0 | 1 | 2 | 3 | 4;
/** 0 떠돌이, 1 성장, 2 계승, 3 쟁패, 4 끝(사망·은거) */
export const ACT_NAME: Record<ActId, string> = { 0: '떠돌이', 1: '1막 성장', 2: '2막 계승', 3: '3막 쟁패', 4: '생의 끝' };

/** 목표 줄이 가리키는 탭 */
export type ActTab = 'world' | 'quest' | 'train' | 'sect' | 'char';

export interface ActView {
  act: ActId;
  name: string;
  /** 지금의 목표 한 줄 */
  goal: string;
  /** 어떻게 하면 되는지 한 줄 */
  how: string;
  /** 눈금이 있는 목표면 현재값·목표값 */
  progress: { cur: number; max: number; unit: string; label?: string } | null;
  tab: ActTab;
}

/** 우두머리(장문인)가 되기 전에 장로급이어야 계승 후보가 된다 (actions/common.ts updateRank와 같은 값) */
export const RANK_FAME = [0, 200, 600] as const;
/** 힘으로 우두머리 자리를 빼앗을 수 있는 성향 (actions/duel.ts challengeLeader와 같은 목록) */
export const USURP_ALIGNS = ['unorthodox', 'demonic', 'outland'];

export function actOf(s: GameState): ActId {
  const p = s.player;
  if (!p.alive || p.retired) return 4;
  const m = p.membership;
  if (!m) return 0;
  if (m.rank >= 3) return 3;
  if (m.rank >= 2) return 2;
  return 1;
}

export function actView(s: GameState): ActView {
  const p = s.player, w = s.world;
  const act = actOf(s);
  const name = ACT_NAME[act];
  const month = Math.floor(w.day / DAYS_PER_MONTH);
  if (act === 4) {
    return { act, name, goal: p.alive ? '강호를 떠나 은거했다' : '생을 마쳤다', how: '인물 탭의 생애 기록에서 생애를 돌아보고, 회차나 후속 세계로 새 인생을 시작한다.', progress: null, tab: 'char' };
  }
  if (act === 0) {
    const expelled = p.expulsions.length > 0;
    return {
      act, name,
      goal: expelled ? '받아 줄 문파를 찾는다' : '문파에 들어간다',
      how: expelled ? '문파 탭에서 받아 주는 문파를 찾거나, 재가입 의뢰로 옛 문파에 돌아간다.' : '문파 탭에서 이 지역 문파에 입문한다. 문파마다 계율과 무공이 다르다.',
      progress: null, tab: 'sect',
    };
  }
  const m = p.membership!;
  const sect = SECT[m.sectId];
  const lt = leaderTitle(m.sectId);
  if (act === 1) {
    const next = m.rank === 0 ? 1 : 2;
    const label = next === 1 ? '핵심 제자' : '장로급';
    return {
      act, name,
      goal: `${sect.name} ${label}에 오른다`,
      how: '의뢰와 문파 임무로 문파 명성을 쌓는다. 계율을 어기면 경고·근신을 거쳐 파문된다.',
      progress: { cur: Math.min(m.sectFame, RANK_FAME[next]), max: RANK_FAME[next], unit: '문파 명성' },
      tab: 'quest',
    };
  }
  if (act === 2) {
    const st = w.sects[m.sectId];
    const leader = st.leaderId ? w.people[st.leaderId] : null;
    const elders = Object.values(w.people).filter((x) => x.alive && x.sectId === m.sectId && x.role === 'elder');
    const best = elders.sort((a, b) => b.stage - a.stage)[0];
    const ahead = !best || p.stage >= best.stage;
    const canUsurp = USURP_ALIGNS.includes(sect.align);
    const parts: string[] = [];
    if (canUsurp) parts.push(`문파 탭에서 ${lt}에게 도전해 자리를 빼앗을 수 있다.`);
    if (leader?.alive) {
      const a = ageOf(leader, month);
      parts.push(a >= ABDICATE_AGE ? `${lt} ${leader.name}은(는) ${a}세, 후계를 지명할 나이다.` : `${lt} ${leader.name}은(는) ${a}세, ${ABDICATE_AGE}세가 넘으면 후계를 찾는다.`);
    }
    parts.push(ahead ? '지금 경지라면 장로 가운데 후계 1순위다.' : `장로 ${best!.name}(${realmName(best!.stage, sect.name)})보다 경지가 높아야 후계 1순위가 된다.`);
    return {
      act, name, goal: `${sect.name} ${lt} 자리에 오른다`, how: parts.join(' '),
      progress: best ? { cur: Math.min(p.stage, best.stage), max: best.stage, unit: '경지(장로 최고와 견줌)', label: ahead ? '후계 1순위' : `${realmName(p.stage, sect.name)} → ${realmName(best.stage, sect.name)}` } : null,
      tab: canUsurp ? 'sect' : 'train',
    };
  }
  // 3막: 천하통일 (endings.ts unify 조건: 전체 문파의 3분의 2를 휘하로, 강호 명성 9000)
  const active = SECTS.filter((x) => !w.sects[x.id].destroyed);
  const held = active.filter((x) => w.sects[x.id].vassalOf === 'player' || x.id === m.sectId).length;
  const need = Math.ceil((active.length * 2) / 3);
  const done = p.endings.includes('unify') || checkEndings(s).includes('unify');
  return {
    act, name,
    goal: done ? '천하를 통일했다' : '천하를 하나로 모은다',
    how: done ? '남은 생은 그대의 것이다. 천하제일고수에 도전하거나 은거한다.' : `문파 탭에서 다른 문파를 공성해 복속시킨다. 무림맹·사도련·마교 가운데 둘을 휘하에 두어도 된다. 강호 명성 9000이 필요하다(지금 ${p.fame}).`,
    progress: done ? null : { cur: held, max: need, unit: '휘하 문파' },
    tab: 'sect',
  };
}

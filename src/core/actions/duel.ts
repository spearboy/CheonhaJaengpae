import { REGION } from '../../data/world';
import { DAYS_PER_MONTH, SECT, leaderTitle, monthOf } from '../rules';
import { makeAlias } from '../names';
import { chronicle, curMonth, notify, withWorldRng } from '../state';
import { type Expulsion, type GameState } from '../types';
import { computeTop10 } from '../worldgen';
import { PLAYER_ID } from './player';
import { addFame, age, applyTags, block, busy, grantTitle, injuredBlock, isInjured } from './common';
import { type FightOutcome, fight, makeEnemy, recordStrongest, strongestOf } from './battle';
import { bandStage } from '../foeRealm';
import { becomeLeader, legendChoice } from './leader';

// ───────── 비무와 도전 ─────────

export function duelNeedFame(rank: number) { return 500 + (10 - rank) * 300; }

/** 천하십대고수나 문파 최강자에게 비무첩을 보낸다 */
export function challenge(s: GameState, targetId: string): FightOutcome | string {
  const b = block(s) ?? injuredBlock(s); if (b) return b;
  const p = s.player;
  const t = s.world.people[targetId];
  if (!t || !t.alive) return '그런 인물이 없다';
  const rank = s.world.top10.indexOf(targetId);
  if (rank >= 0 && p.fame < duelNeedFame(rank)) return `강호 명성 ${duelNeedFame(rank)} 이상이어야 비무첩을 받아준다`;
  if (rank < 0 && p.fame < 200) return '강호 명성 200 이상이어야 비무첩을 받아준다';
  const out = fight(s, t, { duel: true, after: { kind: 'duel', title: '비무' } });
  busy(s, 10, '비무');
  applyTags(s, { duel: 1 });
  if (out.won) {
    addFame(s, rank >= 0 ? 300 + (10 - rank) * 50 : 80 + t.stage * 5);
    if (t.sectId) recordStrongest(s, t.sectId, t);
    legendChoice(s, t, out);
    if (rank >= 0) {
      const myRank = s.world.top10.indexOf(PLAYER_ID);
      if (myRank < 0 || myRank > rank) {
        s.world.top10 = s.world.top10.filter((x) => x !== PLAYER_ID);
        s.world.top10.splice(rank, 0, PLAYER_ID);
        s.world.top10 = s.world.top10.slice(0, 10);
        notify(s, '천하십대고수', `${t.name}을(를) 꺾고 천하십대고수 ${rank + 1}위에 올랐다.`, 'good', true);
        chronicle(s, `${p.name}이(가) 천하십대고수 ${rank + 1}위 ${t.name}을(를) 꺾었다.`, true, true);
        if (rank === 0) grantTitle(s, '천하제일인');
        else grantTitle(s, '천하십대고수');
      }
    }
  } else {
    // 비무에서 지면 중상
    p.injuryUntil = Math.max(p.injuryUntil ?? 0, curMonth(s) + 3);
  }
  return out;
}

/** 장문인이 된 뒤 다른 문파를 복속시킨다 (천하통일 엔딩) */
export function conquer(s: GameState, sectId: string): FightOutcome | string {
  const b = block(s) ?? injuredBlock(s); if (b) return b;
  const p = s.player;
  if (p.membership?.rank !== 3) return '문파의 우두머리(장문인·교주·가주…)만 다른 문파를 복속시킬 수 있다';
  const st = s.world.sects[sectId];
  if (st.vassalOf === PLAYER_ID) return '이미 복속시켰다';
  if (st.destroyed) return '이미 봉문한 문파다';
  const leader = st.leaderId ? s.world.people[st.leaderId] : strongestOf(s, sectId);
  if (!leader) { st.vassalOf = PLAYER_ID; return '주인 없는 문파를 거두었다'; }
  const out = fight(s, leader, { after: { kind: 'conquer', title: `${SECT[sectId].name} 복속` } });
  busy(s, 30, '복속 원정');
  applyTags(s, { expand_power: 1, kill_orthodox: SECT[sectId].align === 'orthodox' ? 1 : 0, kill_evil: SECT[sectId].align !== 'orthodox' ? 1 : 0 }, -2);
  s.world.tension = Math.min(100, s.world.tension + 3);
  if (out.won) {
    st.vassalOf = PLAYER_ID;
    addFame(s, 250);
    legendChoice(s, leader, out);
    notify(s, '복속', `${SECT[sectId].name}이(가) 그대의 깃발 아래 들어왔다.`, 'good');
    chronicle(s, `${SECT[sectId].name}이(가) ${p.name}에게 복속했다.`, true, true);
  }
  return out;
}

/** 사파·마교·새외는 우두머리(장문인·교주·채주…)에게 도전해 자리를 빼앗을 수 있다 */
export function challengeLeader(s: GameState): FightOutcome | string {
  const b = block(s) ?? injuredBlock(s); if (b) return b;
  const p = s.player, m = p.membership;
  if (!m) return '소속 문파가 없다';
  const sect = SECT[m.sectId];
  const title = leaderTitle(m.sectId);
  if (!['unorthodox', 'demonic', 'outland'].includes(sect.align)) return `이 문파에서는 힘으로 ${title} 자리를 빼앗을 수 없다`;
  if (m.sectFame < 600) return '문파 명성 600 이상이어야 도전할 자격이 있다';
  const leader = s.world.sects[m.sectId].leaderId ? s.world.people[s.world.sects[m.sectId].leaderId!] : null;
  if (!leader) { becomeLeader(s); return '빈자리에 올랐다'; }
  const out = fight(s, leader, { lethal: false, after: { kind: 'usurp', title: `${title} 도전` } });
  busy(s, 15, `${title} 도전`);
  if (out.won) {
    if (leader.role === 'leader') leader.role = 'elder';
    out.text += ` ${sect.name}의 ${title} 자리를 빼앗았다.`;
    becomeLeader(s, leader, out);
  }
  return out;
}

// ───────── 재가입 ─────────
export function rejoinStatus(s: GameState, sectId: string) {
  const p = s.player;
  const ex = [...p.expulsions].reverse().find((e) => e.sectId === sectId);
  if (!ex) return null;
  if (ex.permanent || (p.rejoinCount[sectId] ?? 0) >= 2) return { possible: false, merit: 0, need: 0 };
  // 1단계 속죄: 파문 뒤 쌓은 공덕이 파문 사유 수치의 2배
  const merit = (p.tagTotals.relief ?? 0) + (p.tagTotals.chivalry ?? 0) + (p.tagTotals.mediate ?? 0);
  const base = (ex as Expulsion & { meritAt?: number }).meritAt ?? 0;
  return { possible: true, merit: merit - base, need: ex.count * 2 };
}

export function startRejoin(s: GameState, sectId: string, path: 'duel' | 'service'): FightOutcome | string {
  const b = block(s); if (b) return b;
  const st = rejoinStatus(s, sectId);
  if (!st?.possible) return '다시 받아주지 않는다';
  if (st.merit < st.need) return `공덕이 부족하다 (${st.merit}/${st.need})`;
  const p = s.player;
  if (s.world.sects[sectId].regionId && s.world.sects[sectId].regionId !== p.regionId) return '그 문파가 있는 곳에 가야 한다';
  const complete = () => {
    p.rejoinCount[sectId] = (p.rejoinCount[sectId] ?? 0) + 1;
    p.expulsions = p.expulsions.filter((e) => e.sectId !== sectId || e.permanent);
    p.membership = { sectId, joinedMonth: curMonth(s), sectFame: 50, learnedCore: true, tags: {}, warnings: 0, missionMonth: curMonth(s) + 3, missionRefused: 0, rank: 0 };
    p.sectId = sectId;
    for (const k of p.confiscated[sectId] ?? []) p.arts.push({ artId: k.artId, mastery: Math.max(0, k.mastery - 10) });
    delete p.confiscated[sectId];
    notify(s, '재가입', `${SECT[sectId].name}에 다시 받아들여졌다. 몰수됐던 무공을 돌려받았다(숙련도 일부 손실).`, 'good', true);
    chronicle(s, `${p.name}이(가) ${SECT[sectId].name}에 다시 돌아왔다.`, false, true);
  };
  if (path === 'service') { busy(s, 12 * DAYS_PER_MONTH, '문파 봉사'); complete(); return '1년 동안 문파에 봉사했다'; }
  if (isInjured(s)) return injuredBlock(s)!;
  // 2단계 시련: 장로와 비무. 이기지 않아도 일정 시간 버티면 통과
  const elder = Object.values(s.world.people).find((x) => x.alive && x.sectId === sectId && x.role === 'elder') ?? makeEnemy(s, bandStage(p.stage, 2, 'sect'), sectId);
  const out = fight(s, elder, { duel: true });
  const endured = out.won || out.result.turns >= 10;
  busy(s, 10, '재가입 시련');
  if (endured) { if (!out.won) p.injuryUntil = curMonth(s); complete(); }
  return out;
}

// ───────── 은거 ─────────
export function retire(s: GameState): string | null {
  const p = s.player;
  if (age(s) < 50) return '50세가 넘어야 강호를 떠날 수 있다';
  if (!p.alive || p.retired) return '이미 끝난 행보다';
  p.retired = true;
  if (!p.endings.includes('retire')) p.endings.push('retire');
  notify(s, '엔딩: 은거', '검을 내려놓고 산으로 들어갔다. 강호는 그대를 전설로만 기억한다.', 'good', true);
  chronicle(s, `${p.name}이(가) 강호를 떠나 은거했다.`, true, true);
  return null;
}

export function refreshTop10(s: GameState) {
  const prev = s.world.top10.indexOf(PLAYER_ID);
  const list = computeTop10(s.world, s.player.alive && !s.player.retired ? [s.player] : []);
  s.world.top10 = list;
  // 천하십대고수에 든 인물은 강호가 별호를 붙인다
  for (const id of list) { const x = s.world.people[id]; if (x && !x.alias) x.alias = withWorldRng(s, (r) => makeAlias(r, x, s.world.people)); }
  const now = list.indexOf(PLAYER_ID);
  if (now >= 0 && now !== prev) { notify(s, '천하십대고수 개편', `천하십대고수 ${now + 1}위에 이름이 올랐다.`, 'good'); grantTitle(s, '천하십대고수'); }
}

export { REGION, monthOf };

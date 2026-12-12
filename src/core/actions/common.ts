import { FAMILY_WEAPON, GRADE_NAMES, WEAPON_TYPES, type WeaponGrade } from '../../data/weapons';
import { TAG_ALIGN, TAG_NAMES, codeOf, judge } from '../discipline';
import { ART, SECT, ageOf, commonArtsOfSect } from '../rules';
import { chronicle, curMonth, notify, withWorldRng } from '../state';
import { type ArtData, type Expulsion, type GameState, type Person, type Player, type Tag, type Weapon } from '../types';
import { PLAYER_ID } from './player';

// ───────── 공통 도우미 ─────────
export const age = (s: GameState) => ageOf(s.player, curMonth(s));
export const isBusy = (s: GameState) => s.world.day < s.player.busyUntilDay || !!s.player.travel || !!s.player.seclusion;
export const isInjured = (s: GameState) => (s.player.injuryUntil ?? -1) > curMonth(s);
export const personById = (s: GameState, id: string): Person | undefined => (id === PLAYER_ID ? s.player : s.world.people[id]);

export function block(s: GameState): string | null {
  if (!s.player.alive || s.player.retired) return '이 인물의 강호 행보는 끝났다';
  if (s.player.travel) return '이동 중이다';
  if (s.player.seclusion) return '폐관수련 중이다';
  if (s.world.day < s.player.busyUntilDay) return `${s.player.busyLabel} 중이다`;
  return null;
}
export const injuredBlock = (s: GameState) => (isInjured(s) ? '부상 중이라 싸울 수 없다' : null);

export function busy(s: GameState, days: number, label: string) {
  s.player.busyUntilDay = s.world.day + Math.max(1, Math.round(days));
  s.player.busyLabel = label;
}

/** 행동 태그 적용: 문파 누적, 전체 누적, 성향, 계율 판정 */
export function applyTags(s: GameState, tags: Partial<Record<Tag, number>>, alignDelta = 0) {
  const p = s.player;
  const warTime = s.world.events.some((e) => ['demon_war', 'righteous_war', 'blood_revival'].includes(e.id));
  let al = alignDelta;
  for (const [t, n0] of Object.entries(tags) as [Tag, number][]) {
    if (!n0) continue;
    let n = n0;
    p.tagTotals[t] = (p.tagTotals[t] ?? 0) + n;
    al += (TAG_ALIGN[t] ?? 0) * n;
    // 전쟁 중에는 적 세력 무인 살생이 계율 수치에 세지 않는다
    if (warTime && (t === 'kill_evil' || t === 'kill_orthodox')) continue;
    if (p.membership) {
      const code = codeOf(SECT[p.membership.sectId]);
      if (code.double?.includes(t)) n *= 2;
      p.membership.tags[t] = (p.membership.tags[t] ?? 0) + n;
      // 속죄: 공덕 행동이 금지 태그 누적을 줄인다 (즉시 파문 기준은 지울 수 없음)
      if (['relief', 'chivalry', 'mediate'].includes(t)) {
        for (const [ft, th] of Object.entries(code.forbidden) as [Tag, (number | null)[]][]) {
          if (th[3] != null && !th[0] && !th[1] && !th[2]) continue;
          const c = p.membership.tags[ft] ?? 0;
          if (c > 0 && withWorldRng(s, (r) => r.chance(0.25))) p.membership.tags[ft] = c - 1;
        }
      }
    }
  }
  p.alignment = Math.max(-100, Math.min(100, p.alignment + al));
  updateNickname(s);
  checkDiscipline(s);
}

function checkDiscipline(s: GameState) {
  const p = s.player;
  if (!p.membership) return;
  const sect = SECT[p.membership.sectId];
  const j = judge(codeOf(sect), p.membership.tags);
  if (j.stage === 3 && j.tag) { expel(s, j.tag, p.membership.tags[j.tag] ?? 0, j.instant); return; }
  if (j.stage > p.membership.warnings && j.tag) {
    p.membership.warnings = j.stage;
    const name = j.stage === 1 ? '경고' : '근신';
    notify(s, `계율 ${name}`, `${sect.name}에서 '${TAG_NAMES[j.tag]}'(${p.membership.tags[j.tag]}회)을(를) 문제 삼아 ${name}을 내렸다.${j.stage === 2 ? ' 반년 동안 문파 명성을 얻지 못한다.' : ''}`, 'warn', true);
    if (j.stage === 2) p.membership.sectFame = Math.max(0, p.membership.sectFame - 100);
  }
}

/** 파문: 그 문파 무공·하사 병기·칭호 몰수, 능력치와 경지는 유지 */
export function expel(s: GameState, tag: Tag, count: number, instant: boolean) {
  const p = s.player;
  const m = p.membership!;
  const sect = SECT[m.sectId];
  const lost = p.arts.filter((a) => ART[a.artId]?.sectId === m.sectId);
  p.confiscated[m.sectId] = lost;
  p.arts = p.arts.filter((a) => ART[a.artId]?.sectId !== m.sectId);
  cleanLoadout(p);
  const takeBack = (w: Weapon | null) => (w?.fromSectId === m.sectId ? null : w);
  p.weapon = takeBack(p.weapon); p.shield = takeBack(p.shield);
  p.inventory = p.inventory.filter((w) => w.fromSectId !== m.sectId);
  if (sect.title) { p.titles = p.titles.filter((t) => t !== sect.title); if (p.mainTitle === sect.title) p.mainTitle = null; }
  const rec: Expulsion = { sectId: m.sectId, month: curMonth(s), tag, count, permanent: tag === 'kill_samesect' || (p.rejoinCount[m.sectId] ?? 0) >= 2 };
  p.expulsions.push(rec);
  p.pastSects.push(m.sectId);
  p.membership = null;
  p.sectId = null;
  s.world.sects[sect.id].relation -= 50;
  notify(s, '파문', `${sect.name}에서 '${TAG_NAMES[tag]}' ${count}회를 사유로 ${instant ? '즉시 ' : ''}파문당했다. ${lost.length}개의 무공을 몰수당했다.${rec.permanent ? ' 다시는 받아주지 않는다.' : ''}`, 'bad', true);
  chronicle(s, `${p.name}이(가) ${sect.name}에서 파문당했다. (사유: ${TAG_NAMES[tag]})`, false, true);
}

export function cleanLoadout(p: Player) {
  const has = (id: string | null) => (id && p.arts.some((a) => a.artId === id) ? id : null);
  p.loadout.attack = [has(p.loadout.attack[0]), has(p.loadout.attack[1])];
  p.loadout.move = has(p.loadout.move);
  p.loadout.mind = has(p.loadout.mind);
  if (p.masteryTarget && !p.arts.some((a) => a.artId === p.masteryTarget)) p.masteryTarget = null;
}

/** 플레이어 별호 후보: 성향·행적별. {s}는 성. 같은 갈래 안에서는 이름에 따라 하나로 정해진다 */
const NICK_POOL: Record<string, string[]> = {
  hero: ['{s}대협', '협검 {s}', '{s}신협', '의혈 {s}', '천하일협 {s}', '{s}협객'],
  villain: ['{s}혈마', '혈수마왕', '{s}살성', '탈혼마군', '만인참 {s}', '혈해마존'],
  duelist: ['비무광 {s}', '{s}무치', '백전 {s}', '도전광', '불패 {s}', '무쌍 {s}'],
  saint: ['{s}활불', '자비신협', '{s}보살', '만가생불'],
  rogue: ['{s}마두', '흑심 {s}', '{s}악귀', '무법 {s}', '야차 {s}'],
  famed: ['{s}검', '{s}일절', '강호객 {s}', '{s}신룡', '천하행 {s}'],
};

function updateNickname(s: GameState) {
  const p = s.player;
  if (p.fame < 300) return;
  const surname = p.name.slice(0, 1);
  const kill = (p.tagTotals.kill_civilian ?? 0) * 3 + (p.tagTotals.kill_orthodox ?? 0) + (p.tagTotals.betray ?? 0) * 2;
  const good = (p.tagTotals.chivalry ?? 0) + (p.tagTotals.relief ?? 0);
  let cat: keyof typeof NICK_POOL | null = null;
  if (p.alignment >= 60 && good >= 30) cat = 'hero';
  else if (p.alignment <= -60 && kill >= 20) cat = 'villain';
  else if ((p.tagTotals.duel ?? 0) >= 20) cat = 'duelist';
  else if ((p.tagTotals.relief ?? 0) >= 30) cat = 'saint';
  else if (p.alignment <= -30) cat = 'rogue';
  else if (p.fame >= 1000) cat = 'famed';
  if (!cat) return;
  const pool = NICK_POOL[cat].map((x) => x.replace('{s}', surname));
  if (p.nickname && pool.includes(p.nickname)) return; // 같은 갈래면 이미 붙은 별호를 그대로 쓴다
  const h = [...(p.name + cat)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);
  const nick = pool[Math.abs(h) % pool.length];
  if (nick !== p.nickname) {
    p.nickname = nick;
    notify(s, '별호', `강호가 그대를 '${nick}'(이)라 부르기 시작했다.`, 'info');
  }
}

export function grantTitle(s: GameState, title: string) {
  if (s.player.titles.includes(title)) return;
  s.player.titles.push(title);
  if (!s.player.mainTitle) s.player.mainTitle = title;
  notify(s, '칭호', `'${title}' 칭호를 얻었다.`, 'good');
}

export function addFame(s: GameState, fame: number, encouraged = true) {
  const p = s.player;
  p.fame = Math.max(0, Math.min(10000, Math.round(p.fame + fame)));
  if (p.membership && encouraged) {
    const m = p.membership;
    const onProbation = m.warnings >= 2;
    if (!onProbation) m.sectFame = Math.min(1000, m.sectFame + fame);
    updateRank(s);
  }
}

export function updateRank(s: GameState) {
  const m = s.player.membership!;
  const sect = SECT[m.sectId];
  const newRank = m.rank >= 3 ? 3 : m.sectFame >= 600 ? 2 : m.sectFame >= 200 ? 1 : 0;
  if (newRank > m.rank) {
    m.rank = newRank;
    const kind = FAMILY_WEAPON[sectMainFamily(sect.id)] ?? 'sword';
    const grade: WeaponGrade = newRank === 2 ? 3 : 2;
    const wpn: Weapon = { uid: `w${s.world.nextId++}`, kind, grade, fromSectId: sect.id };
    s.player.inventory.push(wpn);
    notify(s, newRank === 1 ? '핵심 제자' : '장로급', `${sect.name}에서 그대를 ${newRank === 1 ? '핵심 제자' : '장로급'}으로 인정했다. 병기고에서 ${GRADE_NAMES[grade]} ${WEAPON_TYPES[kind].name}을(를) 하사받았다.`, 'good', true);
  }
}

export function sectMainFamily(sectId: string) {
  const counts: Record<string, number> = {};
  for (const a of commonArtsOfSect(sectId)) if (a.family !== 'mind' && a.family !== 'movement') counts[a.family] = (counts[a.family] ?? 0) + 1;
  return (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'sword') as ArtData['family'];
}

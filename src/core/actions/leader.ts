import { LEGEND } from '../../data/weapons';
import { makeAlias } from '../names';
import { ART, ARTS, SECT, leaderTitle, realmName } from '../rules';
import { chronicle, curMonth, notify, withWorldRng } from '../state';
import { type GameState, type Person, type Player, type SuccessionOffer, type Weapon } from '../types';
import { PLAYER_ID } from './player';
import { applyTags, busy, grantTitle } from './common';
import { type FightOutcome, fight } from './battle';
import { teachLeaderArts } from '../people';

/** 문파의 신물: 우두머리 자리와 함께 넘어가는 전설 병기 (문파 이름 → 전설 id) */
export const SECT_RELIC: Record<string, string> = { 천마신교: 'heavendemon' };
const relicOf = (sectId: string) => SECT_RELIC[SECT[sectId].name.replace(/\(.*\)/, '')] ?? null;

/** 인물이 들고 있는 전설 병기 */
export function heldLegends(holder: Person | Player) {
  return [holder.weapon, holder.shield].filter((w): w is Weapon => !!w?.legendId);
}

/** 전설 병기를 다른 사람에게 넘긴다. 잃은 NPC는 평범한 병기로 바꿔 든다 */
export function moveLegend(s: GameState, from: Person, legendId: string, to: Person | Player) {
  const slot = from.weapon?.legendId === legendId ? 'weapon' : from.shield?.legendId === legendId ? 'shield' : null;
  if (!slot) return null;
  const wpn = from[slot]!;
  from[slot] = slot === 'weapon' ? { uid: `w${s.world.nextId++}`, kind: wpn.kind, grade: 3 } : null;
  if (to.id === PLAYER_ID) {
    const p = to as Player;
    p.inventory.push(wpn);
    if (!p.legendsSeen.includes(legendId)) p.legendsSeen.push(legendId);
  } else if (wpn.kind === 'shield') to.shield = wpn;
  else to.weapon = wpn;
  s.world.legendOwner[legendId] = to.id;
  return wpn;
}

const sealNote = (s: GameState, legendId: string) => {
  const l = LEGEND[legendId];
  return s.player.stage < l.reqStage ? `아직 봉인되어 있다. ${realmName(l.reqStage)}에 이르면 깨어난다.` : l.effectText;
};

function gainLegendNotice(s: GameState, legendId: string, how: string, chron: string, out?: FightOutcome) {
  const l = LEGEND[legendId];
  const line = `${how} ${l.name}을(를) 손에 넣었다. ${sealNote(s, legendId)}`;
  if (out) out.text += ` ${line}`;
  notify(s, '전설 병기', line, 'good', true);
  chronicle(s, `${s.player.name}이(가) ${chron} ${l.name}을(를) 얻었다.`, true, true);
}

/**
 * 비무·복속에서 전설 병기를 든 자를 꺾으면, 병기가 새 주인을 고를 수 있다.
 * 설계 추정치: 기본 15%, 상대보다 한 단계 높을 때마다 +4%, 병기 요구 경지에 이르렀으면 +10%, 5~50%.
 * 천마검은 마공 심법을 쓰는 사람만 고른다. (문파의 신물은 우두머리 자리를 이으면 확률 없이 넘어온다: becomeLeader)
 */
export const legendChoiceChance = (myStage: number, foeStage: number, reqStage: number) =>
  Math.min(0.5, Math.max(0.05, 0.15 + 0.04 * (myStage - foeStage) + (myStage >= reqStage ? 0.1 : 0)));

export function legendChoice(s: GameState, foe: Person, out: FightOutcome) {
  const p = s.player;
  for (const w of heldLegends(foe)) {
    const l = LEGEND[w.legendId!];
    const mind = p.loadout.mind ? ART[p.loadout.mind] : null;
    if (l.effect.type === 'demonsword' && !mind?.natures.includes('demonic')) {
      out.text += ` ${l.name}이(가) 그대를 외면했다. 마공을 익힌 자만 주인으로 삼는다.`;
      continue;
    }
    const chance = legendChoiceChance(p.stage, foe.stage, l.reqStage);
    if (withWorldRng(s, (r) => r.chance(chance))) {
      moveLegend(s, foe, l.id, p);
      gainLegendNotice(s, l.id, `${foe.name}을(를) 꺾자 병기가 그대를 새 주인으로 골랐다.`, `${foe.name}을(를) 꺾고 병기의 선택을 받아`, out);
    } else {
      out.text += ` ${l.name}은(는) 아직 ${foe.name}의 손을 떠나지 않았다.`;
    }
  }
}

/** 우두머리 자리에 오른다. prev: 물러난 전임자 (신물을 물려받는다) */
export function becomeLeader(s: GameState, prev?: Person | null, out?: FightOutcome) {
  const p = s.player, m = p.membership!;
  m.rank = 3;
  s.world.sects[m.sectId].leaderId = PLAYER_ID;
  const sect = SECT[m.sectId];
  const lt = leaderTitle(m.sectId);
  const title = sect.name === '천마신교' ? '천마' : `${sect.name} ${lt}`;
  grantTitle(s, title);
  const secret = ARTS.filter((a) => a.leaderOnly && a.sectId === m.sectId).map((a) => a.name);
  notify(s, lt, `${sect.name}의 ${lt}이(가) 되었다. 이제 다른 문파를 복속시킬 수 있다.${secret.length ? ` ${lt}에게만 전하는 ${secret.join('·')}을(를) 수련 탭에서 전수받을 수 있다.` : ''}`, 'good', true);
  chronicle(s, `${p.name}이(가) ${sect.name}의 ${lt}에 올랐다.`, true, true);
  // 신물은 자리와 함께 넘어온다. 전임자가 죽었으면 유품으로 받는다
  const relic = relicOf(m.sectId);
  if (relic && prev && heldLegends(prev).some((w) => w.legendId === relic)) {
    moveLegend(s, prev, relic, p);
    gainLegendNotice(s, relic, `${lt} 자리와 함께`, `${sect.name} ${lt} 자리와 함께`, out);
  }
}

/** NPC를 우두머리에 앉힌다. 전임자가 신물을 들고 있었으면 함께 넘긴다 */
export function installLeader(s: GameState, sectId: string, heir: Person, prev: Person | null) {
  const st = s.world.sects[sectId];
  heir.role = 'leader'; st.leaderId = heir.id;
  if (heir.id !== s.player.id) teachLeaderArts(heir);
  if (!heir.alias && heir.id !== s.player.id) heir.alias = withWorldRng(s, (r) => makeAlias(r, heir, s.world.people));
  const relic = relicOf(sectId);
  if (prev && relic && heldLegends(prev).some((x) => x.legendId === relic)) moveLegend(s, prev, relic, heir);
  const lt = leaderTitle(sectId);
  chronicle(s, `${SECT[sectId].name}의 새 ${lt}으로 ${heir.name}이(가) 올랐다.`);
}

/** 계승 제안을 띄운다. 답할 때까지 시간이 멈춘다 */
export function offerSuccession(s: GameState, offer: SuccessionOffer) {
  s.player.succession = offer;
  s.settings.paused = true;
}

/** 계승 제안에 대한 선택지 */
export function successionChoices(s: GameState): { id: 'accept' | 'decline' | 'force'; label: string; desc: string }[] {
  const o = s.player.succession;
  if (!o) return [];
  const lt = leaderTitle(o.sectId);
  const rival = o.rivalId ? s.world.people[o.rivalId] : null;
  if (o.kind === 'heir') {
    return [
      { id: 'accept', label: '수락한다', desc: `${lt} 자리에 오른다. ${lt}은(는) 하산할 수 없다.` },
      { id: 'decline', label: '거절한다', desc: o.reason === 'abdicate' ? '전임자가 자리를 지킨다. 몇 해 동안은 다시 묻지 않는다.' : rival ? `${rival.name}이(가) 자리를 잇는다.` : '자리는 비어 둔다.' },
    ];
  }
  return [
    { id: 'accept', label: '따른다', desc: `${rival?.name ?? '새 우두머리'}을(를) ${lt}으로 인정한다.` },
    { id: 'force', label: '힘으로 제압한다', desc: `${rival?.name ?? '새 우두머리'}에게 결투를 걸어 자리를 빼앗는다. 지면 중상을 입고 문파 명성을 잃는다.${SECT[o.sectId].align === 'orthodox' ? ' 정파에서는 하극상으로 기록된다.' : ''}` },
  ];
}

/** 계승 제안에 답한다. force는 결투 결과를 돌려준다 */
export function resolveSuccession(s: GameState, choice: 'accept' | 'decline' | 'force'): FightOutcome | string {
  const p = s.player, o = p.succession;
  if (!o) return '받은 제안이 없다';
  p.succession = null;
  const m = p.membership;
  if (!m || m.sectId !== o.sectId || !p.alive) return '이미 지난 일이다';
  const sect = SECT[o.sectId], lt = leaderTitle(o.sectId);
  const prev = o.prevId ? s.world.people[o.prevId] ?? null : null;
  const rival = o.rivalId ? s.world.people[o.rivalId] ?? null : null;
  if (o.kind === 'heir') {
    if (choice === 'accept') {
      if (o.reason === 'abdicate' && prev) {
        prev.role = 'elder';
        chronicle(s, `${sect.name}의 ${lt} ${prev.name}이(가) ${p.name}에게 자리를 물려주었다.`, true);
      }
      becomeLeader(s, prev);
      return `${sect.name}의 ${lt} 자리에 올랐다.`;
    }
    if (o.reason === 'abdicate') {
      p.successionCooldown = curMonth(s) + 60;
      return `${lt}의 지명을 사양했다. ${prev?.name ?? '전임자'}이(가) 자리를 지킨다.`;
    }
    if (rival?.alive) { installLeader(s, o.sectId, rival, prev); return `자리를 사양했다. ${rival.name}이(가) ${lt}에 올랐다.`; }
    return `자리를 사양했다. ${sect.name}의 ${lt} 자리는 비어 있다.`;
  }
  // 다른 장로가 자리를 이은 경우
  if (choice !== 'force' || !rival?.alive) return `${rival?.name ?? '새 우두머리'}을(를) ${lt}으로 따르기로 했다.`;
  const out = fight(s, rival, { lethal: false, after: { kind: 'usurp', title: `${lt} 자리 다툼` } });
  busy(s, 15, `${lt} 자리 다툼`);
  if (sect.align === 'orthodox') applyTags(s, {}, -5);
  if (out.won) {
    if (rival.role === 'leader') rival.role = 'elder';
    out.text += ` ${rival.name}을(를) 꺾고 ${lt} 자리를 빼앗았다.`;
    if (sect.align === 'orthodox') { s.world.sects[o.sectId].fame = Math.max(0, s.world.sects[o.sectId].fame - 100); chronicle(s, `${sect.name}에서 하극상이 일어났다.`, true); }
    becomeLeader(s, rival, out);
  } else {
    m.sectFame = Math.max(0, m.sectFame - 150);
    out.text += ` 자리 다툼에서 밀려나 문파 명성을 잃었다.`;
  }
  return out;
}

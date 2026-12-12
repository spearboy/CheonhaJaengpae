// 우두머리(장문인·교주·가주…)만 받는 문파 대사. 문파 임무 대신 석 달마다 하나씩 들어온다.
// 수치(명성·위상 증감, 확률)는 설계 추정치라 조정할 수 있다.
import { makePerson } from '../people';
import { DAYS_PER_MONTH, SECT, SECTS, leaderTitle } from '../rules';
import { chronicle, curMonth, notify, withWorldRng } from '../state';
import type { GameState, Person, Quest, QuestChoice, Tag } from '../types';
import { PLAYER_ID } from './player';
import { addFame } from './common';
import { makeEnemy } from './battle';
import { bandStage } from '../foeRealm';
import { SECT_RELIC, installLeader } from './leader';

export type AffairId = 'rebellion' | 'challenger' | 'recruit' | 'alliance' | 'treasury' | 'siege';

const ch = (text: string, o: Partial<QuestChoice> = {}, tags: Partial<Record<Tag, number>> = {}): QuestChoice => ({ text, tags, align: 0, reward: 0, ...o });

const elderOf = (s: GameState, sectId: string) =>
  Object.values(s.world.people).filter((x) => x.alive && x.sectId === sectId && x.role === 'elder').sort((a, b) => b.stage - a.stage)[0] ?? null;

/** 지금 들어올 수 있는 대사 목록 */
export function affairPool(s: GameState): AffairId[] {
  const m = s.player.membership;
  if (!m || m.rank !== 3) return [];
  const align = SECT[m.sectId].align;
  const pool: AffairId[] = ['challenger', 'recruit', 'alliance', 'treasury'];
  if (elderOf(s, m.sectId)) pool.push('rebellion');
  if (align === 'demonic' || align === 'unorthodox' || s.world.tension >= 50) pool.push('siege');
  return pool;
}

/** 대사 하나를 의뢰 꼴로 만든다 */
export function makeAffair(s: GameState, id?: AffairId): Quest | null {
  const p = s.player, m = p.membership;
  if (!m || m.rank !== 3) return null;
  const pool = affairPool(s);
  const kind = id ?? withWorldRng(s, (r) => r.pick(pool));
  const sect = SECT[m.sectId], lt = leaderTitle(m.sectId), align = sect.align;
  const base = {
    id: `q${s.world.nextId++}`, type: 'affair' as const, regionId: p.regionId, client: sect.name, enemyFamily: 'sword' as const,
    enemySectId: null as string | null, enemyKind: 'evil' as Quest['enemyKind'], enemyStage: p.stage,
    deadline: s.world.day + 3 * DAYS_PER_MONTH, silver: 0, fame: 30, days: 10, affair: kind,
  };
  switch (kind) {
    case 'rebellion': {
      const e = elderOf(s, m.sectId)!;
      return {
        ...base, title: `${lt}의 일: 장로의 반발`, target: e.name, enemyStage: e.stage, enemyKind: 'samesect', enemySectId: m.sectId, affairTarget: e.id, enemy: e,
        text: `장로 ${e.name}(이)가 ${lt}의 처사에 불만을 품고 제자들을 모으고 있다. ${align === 'orthodox' ? '문파가 둘로 갈라질 판이다.' : '힘으로 자리를 빼앗으려 한다는 말이 돈다.'}`,
        choices: [
          ch(`정면으로 꺾어 ${lt}의 위엄을 보인다`, { fight: true, reward: 1 }),
          ch('불러서 달래고 요직을 맡긴다', { check: 'int', reward: 1 }),
          ch(`${e.name}에게 자리를 물려주고 물러난다`, { reward: 0 }),
        ],
      };
    }
    case 'challenger': {
      const other = withWorldRng(s, (r) => r.pick(SECTS.filter((x) => x.id !== m.sectId && !s.world.sects[x.id].destroyed)));
      const e = makeEnemy(s, bandStage(p.stage, withWorldRng(s, (r) => r.int(0, 2)), 'sect'), other.id);
      return {
        ...base, title: `${lt}의 일: 산문 앞의 도전자`, target: e.name, enemyStage: e.stage, enemySectId: other.id, enemyKind: other.align === 'orthodox' ? 'orthodox' : 'evil', enemy: e,
        text: `${other.name}의 ${e.name}(이)가 산문 앞에 버티고 서서 ${sect.name}의 ${lt}에게 비무를 청한다. 제자들이 모두 지켜보고 있다.`,
        choices: [ch('직접 상대한다', { fight: true, reward: 1 }, { duel: 1 }), ch('제자에게 맡기고 나서지 않는다', { reward: 0 })],
      };
    }
    case 'recruit':
      return {
        ...base, title: `${lt}의 일: 제자 모집`, target: '입문 시험', silver: 120, days: 20,
        text: `${sect.name}에 들어오려는 젊은이들이 몰려들었다. 입문 시험을 어떻게 치를지 정해야 한다.`,
        choices: [
          ch('곳간을 열어 성대하게 치른다 (은자 지출)', { reward: -1 }),
          ch('직접 근골을 살펴 몇만 고른다', { check: 'int', reward: 0 }, { training: 1 }),
          ch('올해는 받지 않는다', { reward: 0 }),
        ],
      };
    case 'alliance': {
      const cands = SECTS.filter((x) => x.id !== m.sectId && !s.world.sects[x.id].destroyed && s.world.sects[x.id].vassalOf !== PLAYER_ID && (x.align === align || (align === 'unorthodox' && x.align === 'demonic') || (align === 'demonic' && x.align === 'unorthodox')));
      const other = cands.length ? withWorldRng(s, (r) => r.pick(cands)) : withWorldRng(s, (r) => r.pick(SECTS.filter((x) => x.id !== m.sectId)));
      const lid = s.world.sects[other.id].leaderId;
      const ol = lid && lid !== PLAYER_ID ? s.world.people[lid] : null;
      const e = ol ?? makeEnemy(s, bandStage(p.stage, 0, 'sect'), other.id);
      return {
        ...base, title: `${lt}의 일: ${other.name}의 사절`, target: other.name, enemyStage: e.stage, enemySectId: other.id, enemyKind: other.align === 'orthodox' ? 'orthodox' : 'evil', enemy: e, affairTarget: other.id,
        text: `${other.name}에서 사절이 왔다. 손을 잡자는 제안이다. ${align === 'orthodox' ? '무림맹의 결속을 다질 기회다.' : '세력을 넓힐 기회이기도 하다.'}`,
        choices: [
          ch('동맹을 받아들인다', { reward: 0 }, { mediate: 1 }),
          ch(`동맹 대신 복속을 요구하고, 거부하면 ${ol ? ol.name : '그 우두머리'}를 꺾는다`, { fight: true, reward: 1, align: -3 }, { expand_power: 1 }),
          ch('정중히 돌려보낸다', { reward: 0 }),
        ],
      };
    }
    case 'treasury':
      return align === 'orthodox' || align === 'neutral'
        ? {
          ...base, title: `${lt}의 일: 흉년`, target: '이재민', silver: 150, days: 15,
          text: `산문 아래 마을에 흉년이 들었다. 굶주린 백성들이 ${sect.name}을 바라보고 있다.`,
          choices: [ch('문파 곳간을 열어 구휼한다 (은자 지출)', { reward: -1, align: 3 }, { relief: 2, chivalry: 1 }), ch('문파 살림이 먼저다', { reward: 0, align: -2 })],
        }
        : {
          ...base, title: `${lt}의 일: 보호비`, target: '상인들', silver: 200, days: 10,
          text: `세력권의 상단과 객잔들이 올해 보호비를 깎아 달라고 사정한다.`,
          choices: [ch('한 푼도 깎지 않고 거둔다', { reward: 1, align: -3 }, { loot: 1 }), ch('올해는 깎아 주고 인심을 얻는다', { reward: 0.3, align: 1 })],
        };
    case 'siege': {
      const foeSect = withWorldRng(s, (r) => r.pick(SECTS.filter((x) => x.id !== m.sectId && !s.world.sects[x.id].destroyed && (align === 'orthodox' ? x.align !== 'orthodox' : x.align === 'orthodox'))));
      const e = makeEnemy(s, bandStage(p.stage, 1, 'sect'), foeSect.id);
      e.name = `${foeSect.name} 토벌대장 ${e.name}`;
      return {
        ...base, title: `${lt}의 일: 총단 습격`, target: foeSect.name, enemyStage: e.stage, enemySectId: foeSect.id, enemyKind: foeSect.align === 'orthodox' ? 'orthodox' : 'evil', enemy: e, fame: 60, hordeSize: 4, hordeKind: 'siege',
        text: `${foeSect.name}의 토벌대가 ${sect.name}의 ${align === 'demonic' ? '총단' : '본산'}으로 쳐들어왔다. 토벌대장과 정예 셋이 산문을 부수고 있다. ${lt}이(가) 홀로 막아서지 않으면 산문이 무너진다. (다대일)`,
        choices: [ch('앞장서서 막는다', { fight: true, reward: 1, lethal: false }), ch('장로들에게 맡기고 뒤로 물러난다', { reward: 0 })],
      };
    }
  }
}

/** 대사의 결과를 문파에 반영한다. 의뢰 처리 뒤에 부른다 */
export function applyAffair(s: GameState, q: Quest, idx: number, success: boolean): string[] {
  const p = s.player, m = p.membership;
  if (!m || !q.affair) return [];
  const st = s.world.sects[m.sectId], sect = SECT[m.sectId], lt = leaderTitle(m.sectId);
  const out: string[] = [];
  const sectFame = (n: number) => { st.fame = Math.max(0, Math.min(1000, st.fame + n)); };
  switch (q.affair as AffairId) {
    case 'rebellion': {
      const e = q.affairTarget ? s.world.people[q.affairTarget] : null;
      if (!e?.alive) { out.push('반발하던 장로는 이미 없다.'); break; }
      if (idx === 0 && success) { sectFame(30); m.sectFame = Math.min(1000, m.sectFame + 50); out.push(`${e.name}이(가) 무릎을 꿇었다. ${lt}의 위엄이 섰다.`); chronicle(s, `${sect.name}의 장로 ${e.name}이(가) ${lt} ${p.name}에게 반기를 들었다가 꺾였다.`); }
      else if (idx === 1 && success) { out.push(`${e.name}이(가) 마음을 돌렸다.`); sectFame(10); }
      else if (idx === 1) { e.sectId = null; e.role = 'wanderer'; sectFame(-40); out.push(`${e.name}이(가) 따르는 제자들을 데리고 문파를 떠났다.`); chronicle(s, `${sect.name}의 장로 ${e.name}이(가) 문파를 떠났다.`); }
      else if (idx === 2 || (idx === 0 && sect.align !== 'orthodox')) {
        // 물러나거나, 힘을 숭상하는 문파에서 졌다
        stepDown(s, e);
        out.push(idx === 2 ? `${lt} 자리를 ${e.name}에게 물려주었다.` : `${e.name}에게 져서 ${lt} 자리를 빼앗겼다.`);
      } else { sectFame(-50); m.sectFame = Math.max(0, m.sectFame - 100); out.push(`${lt}이(가) 장로에게 졌다는 소문이 퍼졌다.`); }
      break;
    }
    case 'challenger':
      if (idx === 0) { sectFame(success ? 60 : -60); out.push(success ? `${sect.name}의 이름이 높아졌다.` : `${sect.name}의 체면이 깎였다.`); }
      else { sectFame(-30); out.push(`${lt}이(가) 나서지 않았다는 말이 돈다.`); }
      break;
    case 'recruit': {
      const n = idx === 0 ? 3 : idx === 1 && success ? 2 : idx === 1 ? 1 : 0;
      for (let i = 0; i < n; i++) {
        const id = `n${s.world.nextId++}`;
        s.world.people[id] = withWorldRng(s, (r) => makePerson(r, id, { stage: r.int(idx === 1 && success ? 4 : 2, idx === 1 && success ? 8 : 6), sectId: m.sectId, role: 'disciple', age: r.int(15, 20), month: curMonth(s) }));
      }
      if (idx === 0) sectFame(40);
      if (n) out.push(`새 제자 ${n}명이 입문했다.`);
      break;
    }
    case 'alliance': {
      const other = q.affairTarget ? s.world.sects[q.affairTarget] : null;
      if (!other) break;
      if (idx === 0) { other.relation = Math.min(100, other.relation + 40); s.world.tension = Math.max(0, s.world.tension - 3); sectFame(20); out.push(`${SECT[q.affairTarget!].name}와(과) 손을 잡았다.`); chronicle(s, `${sect.name}과(와) ${SECT[q.affairTarget!].name}이(가) 동맹을 맺었다.`); }
      else if (idx === 1) {
        if (success) { other.vassalOf = PLAYER_ID; addFame(s, 150); out.push(`${SECT[q.affairTarget!].name}이(가) 그대의 깃발 아래 들어왔다.`); chronicle(s, `${SECT[q.affairTarget!].name}이(가) ${p.name}에게 복속했다.`, true, true); }
        else { other.relation = Math.max(-100, other.relation - 40); out.push('사절은 원한을 품고 돌아갔다.'); }
        s.world.tension = Math.min(100, s.world.tension + 3);
      }
      break;
    }
    case 'treasury':
      if (idx === 0 && (sect.align === 'orthodox' || sect.align === 'neutral')) { sectFame(40); out.push('백성들이 문파의 이름을 칭송한다.'); }
      else if (idx === 1 && !(sect.align === 'orthodox' || sect.align === 'neutral')) { sectFame(15); }
      break;
    case 'siege':
      if (idx === 0) { sectFame(success ? 80 : -100); out.push(success ? '침입자를 물리쳤다. 산문이 지켜졌다.' : '산문이 뚫렸다. 문파가 큰 피해를 입었다.'); if (success) chronicle(s, `${sect.name}이(가) ${q.target}의 습격을 막아 냈다.`, true, true); }
      else { sectFame(-60); out.push('장로들이 간신히 막았지만 피해가 컸다.'); }
      break;
  }
  return out;
}

/** 우두머리 자리에서 내려와 장로급이 된다. 신물은 자리와 함께 넘어간다 */
function stepDown(s: GameState, heir: Person) {
  const p = s.player, m = p.membership!;
  m.rank = 2;
  installLeader(s, m.sectId, heir, null);
  const relic = SECT_RELIC[SECT[m.sectId].name.replace(/\(.*\)/, '')];
  if (relic && s.world.legendOwner[relic] === PLAYER_ID) {
    const all = [p.weapon, p.shield, ...p.inventory];
    const w = all.find((x) => x?.legendId === relic);
    if (w) {
      if (p.weapon?.uid === w.uid) p.weapon = null;
      if (p.shield?.uid === w.uid) p.shield = null;
      p.inventory = p.inventory.filter((x) => x.uid !== w.uid);
      heir.weapon = w;
      s.world.legendOwner[relic] = heir.id;
      notify(s, '신물', `${w.name ?? '신물'}도 새 ${leaderTitle(m.sectId)}에게 넘어갔다.`, 'warn');
    }
  }
  notify(s, `${leaderTitle(m.sectId)} 교체`, `${heir.name}이(가) ${SECT[m.sectId].name}의 ${leaderTitle(m.sectId)}이(가) 되었다.`, 'warn', true);
}

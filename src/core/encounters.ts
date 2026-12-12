// 이동 중 조우: 길에서 만나는 사건을 고르게 하고, 고른 결과를 실제 보상·성향·관계·부상으로 남긴다.
// 조우가 뜨면 시간이 멈추고(계승 제안과 같은 방식) 플레이어가 고를 때까지 기다린다.
import { REGION } from '../data/world';
import { LEGENDS } from '../data/weapons';
import { addFame, applyTags, isInjured } from './actions/common';
import { addItem } from './actions/equipment';
import { type FightOutcome, fight, makeEnemy } from './actions/battle';
import { type FoeBandKey, GENERATED_MAX, bandStage } from './foeRealm';
import { type AfterSpec, autoResolveAftermath, dueMarks, dropMark, type FoeMark } from './aftermath';
import { fortune } from './actions/quest';
import { makeAlias } from './names';
import { cloutOf, powerTable, regionPowers, regionTreatment, stanceOf } from './power';
import { Rng } from './rng';
import { SECT, SECTS, statCap } from './rules';
import { curMonth, notify, withWorldRng } from './state';
import type { ArtData, GameState, Person, SpecialKey, StatKey } from './types';

export interface PendingEncounter {
  id: string;
  regionId: string;
  foe?: Person;
  /** 조우마다 정해 두는 값 (금액, 이름 등) */
  data: Record<string, string | number>;
}

interface Ctx { s: GameState; e: PendingEncounter; regionName: string }
type Check = { stat?: StatKey; special?: SpecialKey; bonus?: number };

interface Choice {
  id: string;
  label: string;
  desc: (c: Ctx) => string;
  /** 이 선택지를 보일지 */
  show?: (c: Ctx) => boolean;
  /** 고를 수 있는지 (안 되면 이유) */
  block?: (c: Ctx) => string | null;
  /** 싸움이 붙는 선택지: 화면이 전투를 띄운다 */
  fight?: boolean;
  /** 이긴 뒤 처분 (aftermath.ts). 없으면 일반 싸움으로 창을 띄운다, false면 띄우지 않는다 */
  after?: Partial<AfterSpec> | false;
  /** 성공 판정 */
  check?: Check;
  resolve: (c: Ctx, o: { out?: FightOutcome; ok?: boolean; r: Rng }) => string;
}

interface EncounterDef {
  id: string;
  title: string;
  /** 이 지역·상황에서의 가중치 (0이면 안 나온다) */
  weight: (s: GameState, regionId: string) => number;
  /** 싸움이 붙을 수 있는 조우 (부상 중엔 안 나온다) */
  combat: boolean;
  setup: (s: GameState, r: Rng, e: PendingEncounter) => void;
  text: (c: Ctx) => string;
  choices: Choice[];
}

// ───────── 공통 도구 ─────────
/** 세계 난수를 한 번씩 꺼내 쓰는 Rng. makeEnemy·fight처럼 안에서 세계 난수를 쓰는 함수와 겹쳐도 상태가 꼬이지 않는다 */
class WorldRng extends Rng {
  private g: GameState;
  constructor(g: GameState) { super(0); this.g = g; }
  next() { return withWorldRng(this.g, (r) => r.next()); }
}

const pay = (s: GameState, mult = 1) => Math.max(5, Math.round(8 * Math.pow(1.15, s.player.stage) * mult));
const pct = (x: number) => `${Math.round(x * 100)}%`;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const has = (list: string[], id: string) => list.includes(id);
const CENTRAL_ROUGH = ['shanxi', 'gansu', 'jiangxi', 'sichuan', 'hubei'];

/** 판정 확률: 능력치는 경지 상한 대비, 특수 능력은 0~300 */
export function checkChance(s: GameState, c: Check): number {
  const p = s.player;
  let x = 0.3;
  if (c.stat) x = 0.25 + 0.6 * (p.stats[c.stat] / statCap(p.stage));
  if (c.special) x = 0.3 + p.special[c.special] / 250;
  x += p.stats.luck / 400 + (c.bonus ?? 0);
  return clamp(x, 0.15, 0.92);
}

/** 길 위의 상대. 경지는 플레이어 근처에서 고르되 그 무리에 어울리는 범위를 넘지 않는다 (foeRealm.ts: 산적은 절정 극, 맹수는 일류 극, 그 밖에 지어낸 무인은 현경 극까지) */
const foeOf = (s: GameState, stageDelta: number, opts: { sectId?: string | null; family?: ArtData['family']; role?: Person['role']; name?: string; alias?: boolean; band?: FoeBandKey } = {}) => {
  const stage = bandStage(s.player.stage, stageDelta, opts.band ?? (opts.role === 'beast' ? 'beast' : 'wanderer'));
  const f = makeEnemy(s, stage, opts.sectId ?? null, opts.family, opts.role ?? 'wanderer');
  if (opts.name) f.name = opts.name;
  if (opts.alias) f.alias = makeAlias(new WorldRng(s), f, s.world.people);
  return f;
};
const loseSilver = (s: GameState, n: number) => { const lost = Math.min(s.player.silver, n); s.player.silver -= lost; return lost; };
const delay = (s: GameState, days: number) => { if (s.player.travel) s.player.travel.arriveDay += days; };

const BANDS = ['흑풍채', '호두채', '청룡채', '독안채', '철기채', '야랑채', '귀두채', '적운채'];
const BEASTS: { name: string; regions: string[]; family: ArtData['family']; line: string }[] = [
  { name: '집채만 한 호랑이', regions: ['sichuan', 'hubei', 'hunan', 'yunnan', 'jiangxi', 'anhui'], family: 'fist', line: '수풀이 갈라지며 줄무늬가 번뜩인다.' },
  { name: '굶주린 이리 떼', regions: ['mongol', 'gansu', 'shanxi', 'qinghai', 'hebei'], family: 'fist', line: '사방에서 누런 눈이 하나둘 켜진다.' },
  { name: '설산의 흰 표범', regions: ['tibet', 'qinghai', 'xinjiang'], family: 'fist', line: '눈 더미인 줄 알았던 것이 몸을 일으킨다.' },
  { name: '독사 떼', regions: ['yunnan', 'nanman', 'lingnan', 'sichuan'], family: 'fist', line: '발밑에서 마른 잎이 사각사각 움직인다.' },
  { name: '거대한 흑곰', regions: ['beihai', 'hebei', 'shaanxi', 'mongol'], family: 'fist', line: '나무 둥치 뒤에서 산만 한 그림자가 일어선다.' },
  { name: '늪지의 악어', regions: ['nanman', 'nanhai', 'lingnan'], family: 'fist', line: '흙탕물 위로 두 눈만 떠 있다.' },
  { name: '미쳐 날뛰는 멧돼지', regions: ['henan', 'shandong', 'anhui', 'jiangnan', 'shaanxi', 'hunan'], family: 'fist', line: '덤불을 부수며 무언가 돌진해 온다.' },
];
const beastsHere = (regionId: string) => BEASTS.filter((b) => b.regions.includes(regionId));
const markKey = (m: FoeMark) => `${m.kind}:${m.month}:${m.foe.id}`;
const dropKey = (s: GameState, key: string) => { const m = (s.player.marks ?? []).find((x) => markKey(x) === key); if (m) dropMark(s, m); };
const sectsOf = (align: string) => SECTS.filter((x) => x.align === align);


/** 이 지역에 본산을 둔 문파 중 그대를 가장 미워하는 곳 (태도 값이 limit 이하일 때만) */
const grudgeHere = (s: GameState, rg: string, limit: number) => {
  const t = powerTable(s.world, s.player);
  return regionPowers(s.world, s.player, rg, t)
    .filter((x) => x.sectId !== s.player.membership?.sectId)
    .map((x) => ({ id: x.sectId, v: stanceOf(s.world, s.player, x.sectId, t).value }))
    .filter((x) => x.v <= limit).sort((a, b) => a.v - b.v)[0] ?? null;
};
const mySectName = (s: GameState) => (s.player.membership ? SECT[s.player.membership.sectId].name : '떠돌이');
const sectFameBy = (s: GameState, n: number) => { const m = s.player.membership; if (m) m.sectFame = clamp(m.sectFame + n, 0, 1000); };
const relBy = (s: GameState, sid: string, n: number) => { const st = s.world.sects[sid]; if (st) st.relation = clamp(st.relation + n, -100, 100); };

// ───────── 조우 목록 ─────────
export const ENCOUNTERS: EncounterDef[] = [
  {
    id: 'bandits', title: '산적의 매복', combat: true,
    weight: (_s, rg) => (REGION[rg].outland ? 3 : has(CENTRAL_ROUGH, rg) ? 14 : 8),
    setup: (s, r, e) => {
      e.data.band = r.pick(BANDS);
      e.data.toll = pay(s, 1.5);
      e.foe = foeOf(s, r.int(-1, 0), { family: r.pick(['blade', 'blade', 'spear', 'fist'] as const), band: 'bandits' });
      e.foe.name = `${e.data.band} 두목 ${e.foe.name}`;
    },
    text: (c) => `${c.regionName}의 좁은 고갯길. 나무 위에서 화살이 발치에 꽂힌다. "${c.e.data.band}의 땅이다! 통행세 은자 ${c.e.data.toll}냥, 아니면 목을 두고 가라!"`,
    choices: [
      {
        id: 'fight', label: '두목과 맞선다', fight: true, after: { foeKind: 'evil' }, desc: () => '이기면 산채의 재물을 빼앗고 두목의 처분을 정한다. 지면 중상을 입고 가진 은자 일부를 털린다.',
        resolve: ({ s, e }, { out }) => {
          if (out!.won) { const g = pay(s, 2); s.player.silver += g; applyTags(s, { chivalry: 1 }, 1); addFame(s, 10); return `${out!.text} 두목이 쓰러지자 졸개들이 흩어졌다. 산채 궤짝에서 은자 ${g}냥을 챙겼다.`; }
          const lost = loseSilver(s, Math.round(s.player.silver * 0.3)); return `${out!.text} 정신을 차려 보니 전대에서 은자 ${lost}냥이 사라졌다. (${e.data.band})`;
        },
      },
      {
        id: 'pay', label: '통행세를 낸다', desc: (c) => `은자 ${c.e.data.toll}냥을 내고 지나간다.`,
        block: (c) => (c.s.player.silver < (c.e.data.toll as number) ? '은자가 모자라다' : null),
        resolve: ({ s, e }) => { s.player.silver -= e.data.toll as number; return `은자 ${e.data.toll}냥을 던져 주었다. "말이 통하는 양반이군." 산적들이 길을 비켰다.`; },
      },
      {
        id: 'flee', label: '경공으로 따돌린다', check: { stat: 'agi' }, desc: (c) => `민첩 판정 (성공 약 ${pct(checkChance(c.s, { stat: 'agi' }))}). 실패하면 포위된 채로 싸운다.`,
        resolve: (c, { ok }) => {
          if (ok) return '나뭇가지를 박차고 산적들의 머리 위로 뛰어넘었다. 등 뒤로 욕설만 멀어진다.';
          const foe = c.e.foe!; foe.stats.agi = Math.round(foe.stats.agi * 1.1);
          const out = fight(c.s, foe, { after: { kind: 'fight', foeKind: 'evil', title: '산적의 매복' } });
          if (out.won) return `따돌리지 못하고 포위당했다. ${out.text}`;
          const lost = loseSilver(c.s, Math.round(c.s.player.silver * 0.3));
          return `따돌리지 못하고 포위당했다. ${out.text} 은자 ${lost}냥을 빼앗겼다.`;
        },
      },
    ],
  },
  {
    id: 'beast', title: '맹수', combat: true,
    weight: (_s, rg) => (beastsHere(rg).length ? 8 : 0),
    setup: (s, r, e) => {
      const b = r.pick(beastsHere(e.regionId));
      e.data.beast = b.name; e.data.line = b.line;
      e.foe = foeOf(s, r.int(-1, 0), { role: 'beast', family: b.family, name: b.name });
    },
    text: (c) => `${c.e.data.line} ${c.e.data.beast}이(가) 길을 막았다.`,
    choices: [
      {
        id: 'fight', label: '맞서 싸운다', fight: true, desc: () => '이기면 가죽과 약재를 팔아 은자를 얻고, 감각이 조금 트인다.',
        resolve: ({ s }, { out }) => {
          if (!out!.won) return out!.text;
          const g = pay(s, 1); s.player.silver += g; s.player.special.alert = Math.min(300, s.player.special.alert + 3);
          return `${out!.text} 가죽과 약재를 장터에 넘겨 은자 ${g}냥을 받았다. 짐승의 기척을 읽는 눈이 조금 트였다. (경계 +3)`;
        },
      },
      {
        id: 'sneak', label: '기척을 죽이고 돌아간다', check: { special: 'alert', bonus: 0.1 }, desc: (c) => `경계 판정 (성공 약 ${pct(checkChance(c.s, { special: 'alert', bonus: 0.1 }))}). 실패하면 덮쳐 온다. 하루 늦어진다.`,
        resolve: (c, { ok }) => {
          delay(c.s, 1);
          if (ok) return '숨을 죽이고 바람을 등진 채 멀리 돌아갔다. 하루를 손해 봤지만 다친 데는 없다.';
          const out = fight(c.s, c.e.foe!);
          return `마른 가지가 발밑에서 부러졌다. 놈이 덮쳐 온다! ${out.text}`;
        },
      },
    ],
  },
  {
    id: 'wounded', title: '쓰러진 무인', combat: false,
    weight: () => 7,
    setup: (s, r, e) => {
      const pool = SECTS.filter((x) => !s.world.sects[x.id].destroyed && x.align !== 'imperial');
      const sect = r.pick(pool);
      e.data.sectId = sect.id;
      e.data.name = makeEnemy(s, 3, sect.id).name;
    },
    text: (c) => `길섶에 피투성이 무인이 쓰러져 있다. 옷자락의 문장은 ${SECT[c.e.data.sectId as string].name}. 숨이 붙어 있다.`,
    choices: [
      {
        id: 'heal', label: '금창약으로 치료한다', desc: () => '금창약 1개를 쓴다. 그 문파와 사이가 좋아지고, 보답을 받을지도 모른다.',
        block: (c) => (c.s.player.items.some((i) => i.id === 'salve' && i.count > 0) ? null : '금창약이 없다'),
        resolve: ({ s, e }, { r }) => {
          const it = s.player.items.find((i) => i.id === 'salve')!; it.count--; s.player.items = s.player.items.filter((x) => x.count > 0);
          const sid = e.data.sectId as string;
          s.world.sects[sid].relation = Math.min(100, s.world.sects[sid].relation + 20);
          applyTags(s, { chivalry: 1 }, 2);
          if (r.chance(0.35)) { addItem(s.player, 'qipill'); return `${e.data.name}이(가) 정신을 차리고 품에서 옥병을 꺼냈다. "은혜는 잊지 않겠소." 선단 한 알을 얻었다. ${SECT[sid].name}과(와)의 관계가 좋아졌다.`; }
          return `${e.data.name}이(가) 겨우 몸을 일으켜 포권했다. "${SECT[sid].name}이(가) 이 은혜를 기억할 것이오." 관계가 좋아졌다.`;
        },
      },
      {
        id: 'carry', label: '업고 가까운 마을로 간다', desc: () => '사흘이 늦어지지만 협행으로 기록된다.',
        resolve: ({ s, e }) => {
          delay(s, 3);
          const sid = e.data.sectId as string;
          s.world.sects[sid].relation = Math.min(100, s.world.sects[sid].relation + 10);
          applyTags(s, { chivalry: 1 }, 2); addFame(s, 5);
          return `${e.data.name}을(를) 업고 마을 의원에게 맡겼다. 사흘이 늦어졌지만 ${SECT[sid].name}에 소문이 났다.`;
        },
      },
      {
        id: 'loot', label: '소지품을 뒤진다', desc: () => '은자를 챙긴다. 사파의 짓으로 기록되고, 들키면 그 문파의 원한을 산다.',
        resolve: ({ s, e }, { r }) => {
          const g = pay(s, 1.2); s.player.silver += g;
          applyTags(s, { loot: 1 }, -4);
          const sid = e.data.sectId as string;
          if (r.chance(0.4)) { s.world.sects[sid].relation = Math.max(-100, s.world.sects[sid].relation - 25); return `은자 ${g}냥을 챙겼다. 멀리서 누군가 그 모습을 보았다. ${SECT[sid].name}과(와)의 관계가 나빠졌다.`; }
          return `은자 ${g}냥을 챙겼다. 아무도 보지 못했다… 아마도.`;
        },
      },
      { id: 'pass', label: '지나친다', desc: () => '엮이지 않는다.', resolve: () => '못 본 척 걸음을 재촉했다. 뒤에서 신음이 잦아든다.' },
    ],
  },
  {
    id: 'caravan', title: '습격당한 상단', combat: true,
    weight: (_s, rg) => (REGION[rg].outland ? 3 : 7),
    setup: (s, r, e) => {
      const evil = r.pick(sectsOf('unorthodox').filter((x) => !s.world.sects[x.id].destroyed));
      e.data.sectId = evil?.id ?? '';
      e.foe = foeOf(s, r.int(0, 1), { sectId: evil?.id ?? null, band: 'ambush' });
      e.data.reward = pay(s, 3);
    },
    text: (c) => `비명과 말 울음. 상단의 수레가 뒤집히고 ${c.e.data.sectId ? SECT[c.e.data.sectId as string].name : '흑도'} 무리가 짐을 끌어내리고 있다. 표사들은 이미 반쯤 쓰러졌다.`,
    choices: [
      {
        id: 'defend', label: '상단을 지킨다', fight: true, after: { foeKind: 'evil' }, desc: (c) => `이기면 상단주가 은자 ${c.e.data.reward}냥을 사례하고 명성이 오른다.`,
        resolve: ({ s, e }, { out }) => {
          if (!out!.won) return `${out!.text} 상단은 결국 털렸다.`;
          s.player.silver += e.data.reward as number; addFame(s, 25); applyTags(s, { chivalry: 2 }, 2);
          if (e.data.sectId) s.world.sects[e.data.sectId as string].relation = Math.max(-100, s.world.sects[e.data.sectId as string].relation - 10);
          return `${out!.text} 상단주가 연신 절을 하며 은자 ${e.data.reward}냥을 내밀었다. "이 은혜를 어찌 갚겠습니까!"`;
        },
      },
      {
        id: 'join', label: '약탈에 끼어든다', desc: () => '전리품을 나눠 받는다. 사파의 길이다.',
        resolve: ({ s, e }) => {
          const g = pay(s, 2); s.player.silver += g; applyTags(s, { loot: 1, loot_assist: 1 }, -8);
          if (e.data.sectId) s.world.sects[e.data.sectId as string].relation = Math.min(100, s.world.sects[e.data.sectId as string].relation + 10);
          return `칼을 뽑아 남은 표사를 몰아냈다. 흑도 무리가 킬킬대며 몫을 떼어 준다. 은자 ${g}냥.`;
        },
      },
      { id: 'pass', label: '모른 척한다', desc: () => '엮이지 않는다.', resolve: () => '고개를 돌리고 길을 재촉했다. 비명이 오래 귀에 남는다.' },
    ],
  },
  {
    id: 'wandering_master', title: '떠도는 고수', combat: true,
    weight: (s) => (s.player.stage >= 4 ? 6 : 2),
    setup: (s, r, e) => { e.foe = foeOf(s, r.int(0, 1), { alias: true, family: r.pick(['sword', 'blade', 'palm', 'fist', 'spear'] as const) }); },
    text: (c) => `주막 평상에 앉아 있던 사내가 술잔을 내려놓는다. 강호에서 「${c.e.foe!.alias}」라 불리는 ${c.e.foe!.name}이다. "자네, 걸음걸이가 범상치 않군. 한 수 나눠 보겠나?"`,
    choices: [
      {
        id: 'duel', label: '비무에 응한다', fight: true, after: { kind: 'duel' }, desc: () => '정식 비무. 이기면 명성과 깨달음을 얻는다. 지면 다친다.',
        resolve: ({ s, e }, { out }) => {
          applyTags(s, { duel: 1 });
          if (!out!.won) return `${out!.text} "좋은 승부였네. 몇 해 뒤에 다시 보세." ${e.foe!.name}은(는) 술값까지 치르고 떠났다.`;
          addFame(s, 30); s.player.special.sense = Math.min(300, s.player.special.sense + 5);
          return `${out!.text} 「${e.foe!.alias}」를 꺾었다는 소문이 금세 퍼졌다. 겨루며 본 초식이 오래 머릿속에 남는다. (명성 +30, 감각 +5)`;
        },
      },
      {
        id: 'drink', label: '술 한잔 대접하고 이야기를 듣는다', desc: (c) => `은자 ${pay(c.s, 0.3)}냥. 강호의 소문을 듣는다.`,
        block: (c) => (c.s.player.silver < pay(c.s, 0.3) ? '은자가 모자라다' : null),
        resolve: ({ s, e }, { r }) => {
          s.player.silver -= pay(s, 0.3);
          const unknown = LEGENDS.filter((l) => !s.player.legendHeard.includes(l.id));
          if (unknown.length && r.chance(0.5)) { const l = r.pick(unknown); s.player.legendHeard.push(l.id); return `밤새 잔이 오갔다. 취기가 오른 ${e.foe!.name}이(가) 전설 병기 ${l.name}의 행방에 얽힌 옛이야기를 들려주었다.`; }
          s.player.special.intuition = Math.min(300, s.player.special.intuition + 3);
          return `밤새 잔이 오갔다. ${e.foe!.name}의 젊은 날 무용담에서 싸움을 읽는 법 한 자락을 배웠다. (직감 +3)`;
        },
      },
      { id: 'decline', label: '사양한다', desc: () => '정중히 거절한다.', resolve: ({ e }) => `"허허, 겸손하군." ${e.foe!.name}은(는) 다시 술잔을 들었다.` },
    ],
  },
  {
    id: 'avenger', title: '원수를 찾아온 자', combat: true,
    weight: (s) => { const t = s.player.tagTotals; const k = (t.kill_civilian ?? 0) * 2 + (t.kill_orthodox ?? 0) + (t.kill_evil ?? 0) * 0.5; return k >= 6 ? Math.min(8, k / 2) : 0; },
    setup: (s, r, e) => {
      e.foe = foeOf(s, r.int(0, 1), { family: r.pick(['sword', 'blade', 'spear'] as const) });
      e.data.kin = r.pick(['아버지', '형님', '스승님', '사형', '어머니', '동생']);
    },
    text: (c) => `상복을 입은 젊은이가 길 한가운데 섰다. "${c.e.foe!.name}이라 한다. 네가 죽인 우리 ${c.e.data.kin}의 원수를 갚으러 왔다!" 손이 떨리지만 눈빛은 흔들리지 않는다.`,
    choices: [
      {
        id: 'fight', label: '상대해 준다', fight: true, after: { foeKind: 'civilian' }, desc: () => '이기면 어떻게 할지 그 자리에서 정한다. 원한은 쉽게 풀리지 않는다.',
        resolve: ({ s, e }, { out }) => {
          if (!out!.won) return `${out!.text} "…오늘은 여기까지다. 다음엔 반드시." ${e.foe!.name}은(는) 떠났다.`;
          applyTags(s, { duel: 1 });
          return `${out!.text} 상복 자락이 흙바닥에 끌렸다.`;
        },
      },
      {
        id: 'atone', label: '사죄하고 위로금을 건넨다', desc: (c) => `은자 ${pay(c.s, 2)}냥. 성향이 정 쪽으로 기운다.`,
        block: (c) => (c.s.player.silver < pay(c.s, 2) ? '은자가 모자라다' : null),
        resolve: ({ s, e }) => { s.player.silver -= pay(s, 2); applyTags(s, {}, 4); return `무릎을 꿇고 은자를 내밀었다. ${e.foe!.name}은(는) 한참을 떨다가 돈주머니를 땅에 내던지고, 끝내 주워 들고 떠났다.`; },
      },
      {
        id: 'kill', label: '후환을 없앤다', fight: true, after: { fate: 'kill', foeKind: 'civilian' }, desc: () => '이기면 목숨을 거둔다. 악행으로 기록된다.',
        resolve: ({ s }, { out }) => {
          if (!out!.won) return `${out!.text} 원한이 원한을 부른다.`;
          applyTags(s, {}, -6);
          return `${out!.text} 이제 원수를 갚으러 올 사람이 하나 줄었다. 아니, 늘었을지도 모른다.`;
        },
      },
    ],
  },
  {
    id: 'patrol', title: '정파 순찰대', combat: true,
    weight: (s, rg) => (s.player.alignment <= -30 && !REGION[rg].outland ? 9 : 0),
    setup: (s, r, e) => {
      const ortho = sectsOf('orthodox').filter((x) => !s.world.sects[x.id].destroyed && x.id !== s.player.membership?.sectId);
      const sect = r.pick(ortho);
      e.data.sectId = sect.id;
      e.foe = foeOf(s, r.int(0, 1), { sectId: sect.id });
    },
    text: (c) => `${SECT[c.e.data.sectId as string].name} 순찰대가 관도를 막고 행인을 살피고 있다. 대주 ${c.e.foe!.name}의 눈이 그대에게서 멈춘다. "거기, 얼굴 좀 봅시다."`,
    choices: [
      {
        id: 'break', label: '정면으로 돌파한다', fight: true, after: { foeKind: 'righteous' }, desc: () => '대주를 꺾고 지나간다. 그 문파와 척을 진다.',
        resolve: ({ s, e }, { out }) => {
          const sid = e.data.sectId as string;
          s.world.sects[sid].relation = Math.max(-100, s.world.sects[sid].relation - 15);
          if (!out!.won) return `${out!.text} 순찰대가 그대를 길가에 내던졌다.`;
          addFame(s, 15);
          return `${out!.text} ${SECT[sid].name}의 수배 명단에 이름이 올랐다.`;
        },
      },
      {
        id: 'disguise', label: '삿갓을 눌러쓰고 둘러댄다', check: { stat: 'int' }, desc: (c) => `지력 판정 (성공 약 ${pct(checkChance(c.s, { stat: 'int' }))}). 실패하면 싸움이 붙는다.`,
        resolve: (c, { ok }) => {
          if (ok) return '"약초꾼이올시다." 순찰대가 고개를 갸웃하더니 길을 내주었다.';
          const out = fight(c.s, c.e.foe!, { after: { kind: 'fight', foeKind: 'righteous', title: '정파 순찰대' } });
          return `"그 칼자루, 약초꾼 손이 아니군!" 정체가 드러났다. ${out.text}`;
        },
      },
    ],
  },
  {
    id: 'checkpoint', title: '관병 검문', combat: false,
    weight: (s, rg) => (['hebei', 'henan', 'shandong', 'jiangnan'].includes(rg) ? 6 + ((s.player.tagTotals.treason ?? 0) > 0 ? 6 : 0) : 0),
    setup: (s, _r, e) => { e.data.bribe = pay(s, 0.6); },
    text: () => '관문 앞에 관병들이 길게 줄을 세워 짐을 뒤지고 있다. 칼 찬 무림인은 따로 불러 세운다.',
    choices: [
      { id: 'wait', label: '순순히 검문을 받는다', desc: () => '이틀이 늦어진다.', resolve: ({ s }) => { delay(s, 2); return '꼬치꼬치 캐묻는 관리에게 이틀을 붙잡혔다. 화가 나지만 관과 척질 일은 아니다.'; } },
      {
        id: 'bribe', label: '은자를 찔러 준다', desc: (c) => `은자 ${c.e.data.bribe}냥. 바로 통과한다.`,
        block: (c) => (c.s.player.silver < (c.e.data.bribe as number) ? '은자가 모자라다' : null),
        resolve: ({ s, e }) => { s.player.silver -= e.data.bribe as number; return `소매 속으로 은자가 사라지자 관병이 헛기침을 하며 손짓했다. "통과."`; },
      },
      {
        id: 'inform', label: '근처 사파 소굴을 일러바친다', desc: () => '관부의 신임을 얻고 사례를 받는다. 무림에서는 밀고로 본다.',
        resolve: ({ s }) => { const g = pay(s, 1); s.player.silver += g; applyTags(s, { gov_inform: 1 }, -1); return `관리의 눈이 반짝였다. 사례로 은자 ${g}냥을 받고 곧장 통과했다. 강호 어딘가에서 이 일을 알게 되면 곤란해질 것이다.`; },
      },
    ],
  },
  {
    id: 'raid', title: '불타는 마을', combat: true,
    weight: (s) => 5 + s.world.tension / 20,
    setup: (s, r, e) => {
      const pool = [...sectsOf('unorthodox'), ...sectsOf('demonic')].filter((x) => !s.world.sects[x.id].destroyed);
      const sect = r.pick(pool);
      e.data.sectId = sect.id;
      e.foe = foeOf(s, r.int(0, 1), { sectId: sect.id });
    },
    text: (c) => `저 멀리 연기가 솟는다. ${SECT[c.e.data.sectId as string].name} 무리가 마을 곡식 창고에 불을 지르고 있다. 아이들 울음소리가 들린다.`,
    choices: [
      {
        id: 'save', label: '마을을 구한다', fight: true, after: { foeKind: 'evil' }, desc: () => '이기면 협객으로 이름이 나고 성향이 정 쪽으로 기운다.',
        resolve: ({ s, e }, { out }) => {
          if (!out!.won) return `${out!.text} 마을은 잿더미가 되었다.`;
          addFame(s, 30); applyTags(s, { chivalry: 2, relief: 1 }, 3);
          s.world.sects[e.data.sectId as string].relation = Math.max(-100, s.world.sects[e.data.sectId as string].relation - 10);
          return `${out!.text} 남은 무리가 달아났다. 마을 사람들이 그대의 이름을 물으며 우는 아이를 안겨 준다. (명성 +30)`;
        },
      },
      {
        id: 'evacuate', label: '사람들만 피신시킨다', check: { stat: 'agi', bonus: 0.15 }, desc: (c) => `싸우지 않고 사람들을 빼낸다. 민첩 판정 (성공 약 ${pct(checkChance(c.s, { stat: 'agi', bonus: 0.15 }))}).`,
        resolve: ({ s }, { ok }) => {
          if (ok) { applyTags(s, { relief: 1 }, 2); addFame(s, 10); return '연기 속을 오가며 노인과 아이들을 뒷산으로 옮겼다. 창고는 탔지만 사람은 살았다.'; }
          return '연기에 막혀 몇 사람밖에 구하지 못했다. 마을 어귀에서 한참을 서 있었다.';
        },
      },
      { id: 'pass', label: '외면한다', desc: () => '엮이지 않는다.', resolve: () => '고개를 돌렸다. 등 뒤로 불길이 하늘을 태운다.' },
    ],
  },
  {
    id: 'peddler', title: '수상한 약장수', combat: false,
    weight: () => 6,
    setup: (_s, r, e) => { e.data.price = 400; e.data.real = r.chance(0.65) ? 1 : 0; e.data.salve = 15; },
    text: () => '봇짐을 진 약장수가 소매를 잡는다. "나리, 소림사 장경각에서 흘러나온 진짜 선단이오. 반값에 드리리다!" 눈알이 쉴 새 없이 굴러간다.',
    choices: [
      {
        id: 'pill', label: '선단을 산다', desc: (c) => `은자 ${c.e.data.price}냥. 진짜일 수도, 아닐 수도 있다.`,
        block: (c) => (c.s.player.silver < (c.e.data.price as number) ? '은자가 모자라다' : null),
        resolve: ({ s, e }) => {
          s.player.silver -= e.data.price as number;
          if (e.data.real) { addItem(s.player, 'qipill'); return '향을 맡아 보니 진짜다. 선단 한 알을 얻었다.'; }
          return '산을 넘어 열어 보니 밀가루 반죽에 꿀을 바른 것이었다. 약장수는 이미 사라졌다.';
        },
      },
      {
        id: 'salve', label: '금창약 두 개를 산다', desc: (c) => `은자 ${c.e.data.salve}냥 (장터의 절반 값).`,
        block: (c) => (c.s.player.silver < (c.e.data.salve as number) ? '은자가 모자라다' : null),
        resolve: ({ s, e }) => { s.player.silver -= e.data.salve as number; addItem(s.player, 'salve', 2); return '금창약은 진짜였다. 싸게 잘 샀다.'; },
      },
      {
        id: 'expose', label: '사기꾼임을 따진다', check: { special: 'intuition' }, desc: (c) => `직감 판정 (성공 약 ${pct(checkChance(c.s, { special: 'intuition' }))}).`,
        resolve: ({ s }, { ok }) => {
          if (ok) { const g = pay(s, 0.5); s.player.silver += g; addFame(s, 5); return `가짜 선단을 짓뭉개 보이자 구경꾼들이 몰려들었다. 약장수가 그동안 속여 판 돈 일부를 토해 냈다. 은자 ${g}냥을 주인들에게 돌려주고 남은 사례를 받았다.`; }
          return '"생사람 잡네!" 약장수가 길바닥에 드러눕는 바람에 구경꾼들 눈총만 받았다.';
        },
      },
      { id: 'pass', label: '뿌리친다', desc: () => '소매를 뿌리치고 간다.', resolve: () => '"나리, 후회하실 거요!" 약장수의 외침이 멀어진다.' },
    ],
  },
  {
    id: 'fortune_teller', title: '눈먼 점쟁이', combat: false,
    weight: () => 4,
    setup: (s, _r, e) => { e.data.fee = Math.max(5, pay(s, 0.15)); },
    text: () => '버드나무 아래 눈먼 노인이 산가지를 흔든다. "거기 칼 찬 손님. 그대 앞날에 피와 꽃이 함께 보이는구려."',
    choices: [
      {
        id: 'read', label: '점을 본다', desc: (c) => `은자 ${c.e.data.fee}냥.`,
        block: (c) => (c.s.player.silver < (c.e.data.fee as number) ? '은자가 모자라다' : null),
        resolve: ({ s, e }, { r }) => {
          s.player.silver -= e.data.fee as number;
          const unknown = LEGENDS.filter((l) => !s.player.legendHeard.includes(l.id));
          const roll = r.next();
          if (roll < 0.35 && unknown.length) { const l = r.pick(unknown); s.player.legendHeard.push(l.id); return `"${l.name}… 그 이름이 그대를 부르는구려." 노인은 그 말만 남기고 입을 닫았다. 전설 병기의 이름을 처음 들었다.`; }
          if (roll < 0.6) { s.player.stats.luck = Math.min(100, s.player.stats.luck + 1); return '"동쪽으로 가면 귀인을 만나리다." 왠지 기분이 좋아졌다. (행운 +1)'; }
          return r.pick(['"물을 조심하시오. 아니, 불이던가…" 노인이 고개를 갸웃했다.', '"그대의 적은 그대가 가장 믿는 곳에 있소." 섬뜩한 말이다.', '"올해는 칼을 뽑지 않는 날이 칼을 뽑는 날보다 이롭소."']);
        },
      },
      { id: 'pass', label: '지나친다', desc: () => '점 따위 믿지 않는다.', resolve: () => '"허허, 운명은 믿지 않아도 찾아오는 법이오." 노인의 웃음소리가 등 뒤를 따라온다.' },
    ],
  },
  {
    id: 'hermit', title: '은거 고수의 시험', combat: false,
    weight: (s) => 2 + s.player.stats.luck / 15,
    setup: () => {},
    text: () => '폭포 아래 바위에 백발노인이 낚싯대를 드리우고 있다. 미끼도 바늘도 없다. "젊은이, 이 물살을 거슬러 저 바위까지 와 보겠나?"',
    choices: [
      {
        id: 'body', label: '몸으로 물살을 가른다', check: { stat: 'con' }, desc: (c) => `체력 판정 (성공 약 ${pct(checkChance(c.s, { stat: 'con' }))}).`,
        resolve: ({ s }, { ok }) => {
          if (!ok) { delay(s, 1); return '물살에 휩쓸려 하류까지 떠내려갔다. 노인의 웃음소리만 들려온다.'; }
          s.player.special.bone = Math.min(300, s.player.special.bone + 8); s.player.enlightenProgress = Math.min(1.5, s.player.enlightenProgress + 0.03);
          return '온몸이 멍투성이가 되어 바위에 닿았다. "제법이군." 노인이 손가락으로 등줄기를 몇 번 짚자 뼈마디가 뜨거워졌다. (근골 +8, 깨달음 진행)';
        },
      },
      {
        id: 'mind', label: '물을 거스르지 않고 흐름을 탄다', check: { special: 'sense' }, desc: (c) => `감각 판정 (성공 약 ${pct(checkChance(c.s, { special: 'sense' }))}).`,
        resolve: ({ s }, { ok }) => {
          if (!ok) { delay(s, 1); return '흐름을 읽으려 했지만 물은 말이 없었다. 젖은 옷만 남았다.'; }
          s.player.special.sense = Math.min(300, s.player.special.sense + 10); s.player.enlightenProgress = Math.min(1.5, s.player.enlightenProgress + 0.05);
          return '물결 사이의 틈을 따라 걸으니 발끝이 젖지 않았다. 노인이 처음으로 낚싯대를 거두었다. "가르칠 게 없군. 가 보게." (감각 +10, 깨달음 진행)';
        },
      },
      { id: 'bow', label: '절만 올리고 물러난다', desc: () => '시험을 사양한다.', resolve: () => '공손히 절을 올렸다. 다시 고개를 드니 바위 위엔 낚싯대만 남아 있었다.' },
    ],
  },
  {
    id: 'storm', title: '험한 날씨', combat: false,
    weight: (s, rg) => { const mo = curMonth(s) % 12; const winter = mo >= 10 || mo <= 1; return REGION[rg].outland || winter ? 6 : 3; },
    setup: (s, _r, e) => {
      const mo = curMonth(s) % 12; const cold = mo >= 10 || mo <= 1 || ['beihai', 'tibet', 'qinghai', 'mongol'].includes(e.regionId);
      const desert = ['gansu', 'xinjiang'].includes(e.regionId);
      e.data.kind = desert ? '모래폭풍' : cold ? '눈보라' : '폭우';
    },
    text: (c) => (c.e.data.kind === '모래폭풍' ? '하늘이 누렇게 물들더니 모래 벽이 밀려온다. 한 치 앞도 보이지 않는다.'
      : c.e.data.kind === '눈보라' ? '눈보라가 몰아친다. 길이 지워지고 손발의 감각이 사라져 간다.'
      : '먹구름이 몰려와 장대비를 퍼붓는다. 개울이 순식간에 불어 길을 끊었다.'),
    choices: [
      { id: 'rest', label: '바위 그늘에서 쉬어 간다', desc: () => '이틀 늦어진다. 그 사이 호흡을 가다듬는다.', resolve: ({ s }) => { delay(s, 2); s.player.enlightenProgress = Math.min(1.5, s.player.enlightenProgress + 0.01); return '날씨가 갤 때까지 운기조식을 하며 기다렸다. 이틀이 지났다.'; } },
      {
        id: 'push', label: '내공으로 버티며 강행한다', check: { stat: 'qi' }, desc: (c) => `내공 판정 (성공 약 ${pct(checkChance(c.s, { stat: 'qi' }))}). 실패하면 몸이 상한다.`,
        resolve: ({ s }, { ok }) => {
          if (ok) { s.player.stats.qi = Math.min(statCap(s.player.stage), s.player.stats.qi + 1); return `내공을 끌어올려 몸을 데우며 그대로 걸었다. 기혈이 한층 단단해졌다. (내공 +1)`; }
          s.player.injuryUntil = Math.max(s.player.injuryUntil ?? 0, curMonth(s) + 1); delay(s, 1);
          return '버티지 못하고 쓰러졌다. 지나가던 나무꾼이 업어다 주었지만 한 달은 몸조리를 해야 한다.';
        },
      },
    ],
  },
  {
    id: 'ruins', title: '버려진 사당', combat: true,
    weight: (s) => 3 + s.player.stats.luck / 20,
    setup: (s, r, e) => { e.foe = foeOf(s, r.int(0, 1), { role: 'beast', family: 'fist', name: r.pick(['사당에 깃든 거대한 박쥐 떼', '사당을 지키던 독지네', '굴속의 흑곰']) }); },
    text: () => '덩굴에 덮인 낡은 사당. 무너진 불상 뒤로 지하로 내려가는 계단이 보인다. 안쪽에서 서늘한 바람과 함께 무언가 꿈틀대는 소리가 난다.',
    choices: [
      {
        id: 'enter', label: '안으로 들어간다', fight: true, desc: () => '안의 것과 싸워야 한다. 이기면 숨겨진 것을 찾는다.',
        resolve: ({ s }, { out }) => {
          if (!out!.won) return `${out!.text} 기어서 겨우 빠져나왔다.`;
          return `${out!.text} 제단 밑을 뒤지다가… ${fortune(s)}`;
        },
      },
      {
        id: 'search', label: '바깥만 살핀다', check: { special: 'alert' }, desc: (c) => `경계 판정 (성공 약 ${pct(checkChance(c.s, { special: 'alert' }))}). 싸우지 않는다.`,
        resolve: ({ s }, { ok }) => {
          if (!ok) return '이끼 낀 비석만 실컷 읽다 나왔다.';
          const g = pay(s, 1); s.player.silver += g; return `향로 밑에서 누군가 숨겨 둔 은자 ${g}냥을 찾았다.`;
        },
      },
      { id: 'pass', label: '지나친다', desc: () => '불길한 곳은 피한다.', resolve: () => '등 뒤에서 무언가 길게 우는 소리가 났다. 돌아보지 않았다.' },
    ],
  },
  {
    id: 'sect_kin', title: '곤경에 처한 동문', combat: true,
    weight: (s) => (s.player.membership ? 6 : 0),
    setup: (s, r, e) => {
      const pool = SECTS.filter((x) => x.id !== s.player.membership?.sectId && !s.world.sects[x.id].destroyed && x.align !== 'imperial');
      const enemy = r.pick(pool);
      e.data.enemySect = enemy.id;
      e.foe = foeOf(s, r.int(0, 1), { sectId: enemy.id });
      e.data.kin = makeEnemy(s, 3, s.player.membership!.sectId).name;
    },
    text: (c) => `같은 문파의 사제 ${c.e.data.kin}이(가) ${SECT[c.e.data.enemySect as string].name} 무인 ${c.e.foe!.name}에게 몰려 피를 흘리고 있다. "사형! 도와주십시오!"`,
    choices: [
      {
        id: 'help', label: '사제를 돕는다', fight: true, desc: () => '이기면 문파 안 공적이 오른다. 상대 문파와는 사이가 나빠진다.',
        resolve: ({ s, e }, { out }) => {
          const es = e.data.enemySect as string;
          s.world.sects[es].relation = Math.max(-100, s.world.sects[es].relation - 10);
          if (!out!.won) return `${out!.text} 사제와 함께 겨우 목숨만 건져 달아났다.`;
          if (s.player.membership) s.player.membership.sectFame = Math.min(1000, s.player.membership.sectFame + 40);
          addFame(s, 10);
          return `${out!.text} 사제를 업고 돌아오자 장로들이 고개를 끄덕였다. (문파 공적 +40)`;
        },
      },
      {
        id: 'talk', label: '중재한다', check: { stat: 'int' }, desc: (c) => `지력 판정 (성공 약 ${pct(checkChance(c.s, { stat: 'int' }))}). 실패하면 싸움에 휘말린다.`,
        resolve: (c, { ok }) => {
          if (ok) { applyTags(c.s, { mediate: 1 }, 1); if (c.s.player.membership) c.s.player.membership.sectFame += 15; return '"사제의 무례는 내가 대신 사과하겠소." 상대가 칼을 거두었다. 피 한 방울 더 흘리지 않고 끝냈다.'; }
          const out = fight(c.s, c.e.foe!, { after: { kind: 'fight', title: '곤경에 처한 동문' } });
          return `"사과로 끝날 일이 아니다!" 말이 통하지 않았다. ${out.text}`;
        },
      },
      {
        id: 'leave', label: '모른 척한다', desc: () => '동문을 버린다. 들키면 계율 위반이다.',
        resolve: ({ s }, { r }) => {
          if (r.chance(0.5) && s.player.membership) { s.player.membership.sectFame = Math.max(0, s.player.membership.sectFame - 40); applyTags(s, { betray: 1 }); return '모른 척 지나쳤다. 살아 돌아온 사제가 장로들에게 모든 것을 고했다. (문파 공적 −40)'; }
          return '모른 척 지나쳤다. 뒤에서 사제의 비명이 들렸다.';
        },
      },
    ],
  },
  {
    id: 'assassin', title: '살수의 기척', combat: true,
    weight: (s) => (s.player.fame >= 500 ? 4 + s.player.fame / 1000 : 0),
    setup: (s, r, e) => {
      const sect = SECTS.find((x) => x.name === r.pick(['살막', '혈영문', '하오문']) && !s.world.sects[x.id].destroyed);
      e.data.sectId = sect?.id ?? '';
      e.foe = foeOf(s, r.int(0, 2), { sectId: sect?.id ?? null, family: 'hidden' });
    },
    text: (c) => `객잔 이층, 찻잔에 비친 천장 그림자가 미세하게 움직였다. 누군가 그대의 목에 값을 매겼다.${c.e.data.sectId ? ` ${SECT[c.e.data.sectId as string].name}의 솜씨다.` : ''}`,
    choices: [
      {
        id: 'fight', label: '먼저 덮친다', fight: true, after: { foeKind: 'evil' }, desc: () => '선수를 친다. 이기면 살수의 품에서 청부 증표와 은자를 얻는다.',
        resolve: ({ s }, { out }) => {
          if (!out!.won) return `${out!.text} 살수는 그대가 죽은 줄 알고 떠났다. 운이 좋았다.`;
          const g = pay(s, 2.5); s.player.silver += g; addFame(s, 15);
          return `${out!.text} 살수의 품에서 은자 ${g}냥과 청부 증표가 나왔다. 의뢰인의 이름은 지워져 있다.`;
        },
      },
      {
        id: 'slip', label: '창문으로 빠져나간다', check: { special: 'alert' }, desc: (c) => `경계 판정 (성공 약 ${pct(checkChance(c.s, { special: 'alert' }))}). 실패하면 기습을 당한다.`,
        resolve: (c, { ok }) => {
          if (ok) return '찻값을 남기고 창밖으로 몸을 날렸다. 빈 방에 비수 세 자루가 꽂히는 소리가 났다.';
          const foe = c.e.foe!; foe.stats.agi = Math.round(foe.stats.agi * 1.15);
          const out = fight(c.s, foe, { after: { kind: 'fight', foeKind: 'evil', title: '살수의 기척' } });
          return `움직이는 순간 비수가 날아들었다. 기습을 허용했다. ${out.text}`;
        },
      },
    ],
  },
  {
    id: 'poet', title: '정자의 시회', combat: false,
    weight: (_s, rg) => (['jiangnan', 'hunan', 'anhui', 'shaanxi', 'henan'].includes(rg) ? 5 : 0),
    setup: (s, _r, e) => { e.data.prize = pay(s, 1); },
    text: (c) => `호숫가 정자에서 선비들이 시회를 열었다. 장원에게는 은자 ${c.e.data.prize}냥이 걸렸다. "무림인께서도 한 수 지어 보시겠소?" 비웃음이 섞인 목소리다.`,
    choices: [
      {
        id: 'compose', label: '붓을 든다', check: { stat: 'int' }, desc: (c) => `지력 판정 (성공 약 ${pct(checkChance(c.s, { stat: 'int' }))}).`,
        resolve: ({ s, e }, { ok }) => {
          if (!ok) return '붓끝이 떨렸다. 선비들의 웃음소리를 뒤로하고 자리를 떴다.';
          s.player.silver += e.data.prize as number; addFame(s, 15);
          return `"검 끝의 매화는 지지 않고, 칼 아래 강물은 돌아오지 않네." 정자가 조용해졌다. 장원을 차지해 은자 ${e.data.prize}냥을 받았다. (명성 +15)`;
        },
      },
      {
        id: 'sword', label: '시 대신 검무를 보인다', check: { stat: 'agi', bonus: 0.1 }, desc: (c) => `민첩 판정 (성공 약 ${pct(checkChance(c.s, { stat: 'agi', bonus: 0.1 }))}).`,
        resolve: ({ s }, { ok }) => {
          if (!ok) return '발이 꼬여 탁자를 엎었다. 선비들이 혀를 찼다.';
          addFame(s, 20); return '검광이 버들가지 사이를 누볐다. 떨어지는 잎이 모두 반으로 갈라졌다. 선비들이 입을 다물지 못했다. (명성 +20)';
        },
      },
      { id: 'pass', label: '웃어넘긴다', desc: () => '엮이지 않는다.', resolve: () => '"글은 모르오." 웃으며 지나쳤다.' },
    ],
  },
  {
    id: 'sect_feud', title: '적대 문파의 시비', combat: true,
    // 그대(의 문파)를 적대하는 문파의 땅에서 잦다 (power.ts 태도)
    weight: (s, rg) => { const g = grudgeHere(s, rg, -15); return !g ? 0 : g.v <= -40 ? 12 : 4; },
    setup: (s, r, e) => {
      const g = grudgeHere(s, e.regionId, -15) ?? { id: r.pick(SECTS.filter((x) => !s.world.sects[x.id].destroyed && x.id !== s.player.membership?.sectId)).id, v: -20 };
      e.data.sectId = g.id;
      e.data.toll = pay(s, 1.2);
      e.foe = foeOf(s, r.int(0, 1), { sectId: g.id });
    },
    text: (c) => {
      const E = SECT[c.e.data.sectId as string].name;
      return c.s.player.membership
        ? `${c.regionName}의 객잔. ${E}의 문도 ${c.e.foe!.name}이(가) 그대의 복색을 알아보고 탁자를 걷어찬다. "${mySectName(c.s)} 놈이 감히 ${E}의 땅에서 술을 마셔? 무릎 꿇고 사죄하든지, 칼을 뽑아라."`
        : `${c.regionName}의 객잔. ${E}의 문도 ${c.e.foe!.name}이(가) 그대 앞을 막아선다. "네가 그 소문의 낭인이로군. ${E}의 땅에서 설치지 마라."`;
    },
    choices: [
      {
        id: 'fight', label: '칼을 뽑는다', fight: true, desc: (c) => `이기면 ${mySectName(c.s)}의 체면을 세우지만 ${SECT[c.e.data.sectId as string].name}과(와)의 골이 깊어진다.`,
        resolve: ({ s, e }, { out }) => {
          const sid = e.data.sectId as string;
          relBy(s, sid, -8);
          if (!out!.won) { sectFameBy(s, -10); return `${out!.text} ${SECT[sid].name} 문도들의 비웃음을 뒤로하고 객잔을 나왔다.`; }
          sectFameBy(s, 15); addFame(s, 12);
          return `${out!.text} 객잔 안이 술렁였다. "${mySectName(s)}을(를) 얕보면 안 되겠군." ${s.player.membership ? '(문파 명성 +15)' : ''}`;
        },
      },
      {
        id: 'name', label: '문파의 이름으로 물러서게 한다', show: (c) => !!c.s.player.membership,
        check: { special: 'aura' },
        desc: (c) => { const b = cloutOf(c.s.world, c.s.player) * 0.3; return `기세 판정, 문파의 위세만큼 쉬워진다 (성공 약 ${pct(checkChance(c.s, { special: 'aura', bonus: b }))}). 실패하면 싸움이 붙는다.`; },
        resolve: (c, { ok, r }) => {
          const b = cloutOf(c.s.world, c.s.player) * 0.3;
          const pass = ok || r.chance(b);
          if (pass) { sectFameBy(c.s, 5); return `"${mySectName(c.s)}의 일에 끼어들 셈이오?" 상대가 이를 갈며 자리를 떴다. 문파의 이름이 칼보다 무거웠다.`; }
          const out = fight(c.s, c.e.foe!, { after: { kind: 'fight', title: '적대 문파의 시비' } });
          relBy(c.s, c.e.data.sectId as string, -5);
          return `"그 이름이 여기서도 통할 줄 알았나!" 싸움이 붙었다. ${out.text}`;
        },
      },
      {
        id: 'bow', label: '사죄하고 술값을 낸다', desc: (c) => `은자 ${c.e.data.toll}냥. ${c.s.player.membership ? '문파의 체면이 깎인다(문파 명성 −20). ' : ''}그 문파와의 사이는 조금 풀린다.`,
        block: (c) => (c.s.player.silver < (c.e.data.toll as number) ? '은자가 모자라다' : null),
        resolve: ({ s, e }) => {
          s.player.silver -= e.data.toll as number; sectFameBy(s, -20); relBy(s, e.data.sectId as string, 8);
          return `고개를 숙이고 술값을 치렀다. 등 뒤로 웃음소리가 따라왔다. 소문은 그대의 사문까지 흘러갈 것이다.`;
        },
      },
    ],
  },
  {
    id: 'sect_welcome', title: '우호 문파의 환대', combat: false,
    weight: (s, rg) => { const t = regionTreatment(s.world, s.player, rg); return t.leaderId && t.leaderId !== s.player.membership?.sectId && t.stance.attitude === 'welcome' ? 7 : t.stance.attitude === 'friendly' && t.leaderId ? 2 : 0; },
    setup: (s, _r, e) => { e.data.sectId = regionTreatment(s.world, s.player, e.regionId).leaderId ?? ''; e.data.gift = pay(s, 1); },
    text: (c) => {
      const L = SECT[c.e.data.sectId as string]?.name ?? '이 지역 문파';
      return `${c.regionName}에 들어서자 ${L}의 제자 둘이 길가에서 포권한다. "${mySectName(c.s)}의 손님이 오신다는 기별을 받았습니다. 저희 장로께서 하룻밤 모시고 싶어 하십니다."`;
    },
    choices: [
      {
        id: 'stay', label: '하룻밤 신세를 진다', desc: () => '이틀 늦어진다. 다친 몸을 돌보고 노자를 받는다.',
        resolve: ({ s, e }) => {
          delay(s, 2); relBy(s, e.data.sectId as string, 5);
          const g = e.data.gift as number; s.player.silver += g;
          const p = s.player, m = curMonth(s);
          let heal = '';
          if (isInjured(s)) { p.injuryUntil = m + Math.floor(((p.injuryUntil ?? m) - m) / 2); heal = ' 문파의 의원이 상처를 돌봐 주어 회복이 빨라졌다.'; }
          return `${SECT[e.data.sectId as string].name}의 객당에서 융숭한 대접을 받았다. 떠날 때 노자로 은자 ${g}냥을 챙겨 주었다.${heal}`;
        },
      },
      {
        id: 'spar', label: '제자들과 손속을 나눈다', check: { stat: 'agi' }, desc: (c) => `민첩 판정 (성공 약 ${pct(checkChance(c.s, { stat: 'agi' }))}). 이기면 수련 중인 무공이 늘고 명성이 오른다.`,
        resolve: ({ s, e }, { ok }) => {
          relBy(s, e.data.sectId as string, 3);
          if (!ok) return '점잖은 비무였다. 상대 제자의 초식이 생각보다 매서웠다. 배운 것이 있으니 손해는 아니다.';
          const k = s.player.arts.find((x) => x.artId === s.player.masteryTarget) ?? s.player.arts[0];
          if (k) k.mastery = Math.min(100, k.mastery + 3);
          addFame(s, 10);
          return `제자 셋을 차례로 물리치자 장로가 무릎을 쳤다. "역시 ${mySectName(s)}!" (숙련 +3, 명성 +10)`;
        },
      },
      { id: 'pass', label: '정중히 사양한다', desc: () => '갈 길이 바쁘다.', resolve: ({ e }) => `"마음만 받겠소." ${SECT[e.data.sectId as string]?.name ?? ''} 제자들이 아쉬운 얼굴로 길을 비켰다.` },
    ],
  },
  // ───────── 처분이 남긴 원한·은혜 (aftermath.ts) ─────────
  {
    id: 'vendetta', title: '돌아온 원한', combat: true,
    weight: (s) => Math.min(12, dueMarks(s, 'grudge').length * 6),
    setup: (s, r, e) => {
      const mk = dueMarks(s, 'grudge')[0];
      const p = s.player;
      e.data.fate = mk?.fate ?? 'humiliate';
      e.data.who = mk?.who ?? 'self';
      e.data.orig = mk?.foe.name ?? '이름 모를 무인';
      e.data.key = mk ? markKey(mk) : '';
      const sectId = mk?.foe.sectId ?? null;
      if (e.data.who === 'self') {
        const live = mk?.worldId ? s.world.people[mk.worldId] : null;
        if (live?.alive) e.foe = live; // 세상 인물은 그 사람 그대로 (그동안 자랐을 수도 있다)
        else {
          // 와신상담: 그날보다 두 단계 이상 강해져서 돌아온다 (추정치)
          // 지어낸 상대라 현경 극을 넘지는 않는다 (foeRealm.ts)
          const stage = Math.min(GENERATED_MAX, Math.max((mk?.foe.stage ?? p.stage) + 2, p.stage));
          e.foe = makeEnemy(s, stage, sectId);
          e.foe.name = e.data.orig as string;
          if (mk?.foe.alias) e.foe.alias = mk.foe.alias;
          if (mk?.foe.gender) e.foe.gender = mk.foe.gender;
        }
      } else {
        e.foe = foeOf(s, r.int(0, 1), { sectId });
        e.data.kin = r.pick(['아들', '딸', '제자', '사제', '아우', '수제자']);
      }
    },
    text: (c) => {
      const d = c.e.data, n = c.e.foe!.name;
      if (d.who === 'kin') {
        const what = ({ kill: '목숨을 앗아 간', cripple: '무공을 폐한', sever: '근맥을 끊어 놓은', capture: '볼모로 끌고 간', humiliate: '욕보인', exile: '쫓아낸' } as Record<string, string>)[d.fate as string] ?? '해친';
        return `${c.regionName}의 길목에서 누군가 앞을 막았다. "${d.orig}의 ${d.kin} ${n}이다. 네가 ${what} 그 일, 오늘 갚으러 왔다!"`;
      }
      const line = ({
        humiliate: `"그날 무릎 꿇었던 ${n}이다. 하루도 잊은 적이 없다." 눈빛이 예전과 다르다. 그동안 이를 갈며 수련한 티가 난다.`,
        spare: `"살려 준 덕에 이렇게 다시 보는군." ${n}이(가) 비릿하게 웃었다. 그날의 자비를 잊은 모양이다.`,
        exile: `"문파에서 쫓겨난 뒤로 오늘만 기다렸다." ${n}의 옷차림은 초라하지만 기세는 날이 서 있다.`,
        sever: `"끊긴 근맥을 다시 잇는 데 몇 해가 걸렸지." ${n}이(가) 천천히 병기를 뽑았다.`,
        capture: `"관아 옥에서 나온 날부터 네 얼굴만 떠올렸다." ${n}이(가) 길을 막았다.`,
      } as Record<string, string>)[d.fate as string] ?? `"${n}이다. 그날의 빚을 받으러 왔다."`;
      return `${c.regionName}의 길목. ${line}`;
    },
    choices: [
      {
        id: 'fight', label: '맞선다', fight: true, desc: () => '이기면 다시 처분을 정한다. 지면 중상을 입는다.',
        resolve: ({ s, e }, { out }) => {
          dropKey(s, e.data.key as string);
          if (!out!.won) return `${out!.text} "이것으로 그날의 일은 갚았다." ${e.foe!.name}이(가) 등을 돌렸다.`;
          addFame(s, 10);
          return `${out!.text} 원한의 고리를 끊을지 이을지는 그대에게 달렸다.`;
        },
      },
      {
        id: 'apologize', label: '그날의 일을 사죄한다', check: { stat: 'int' }, show: (c) => c.e.data.fate !== 'kill',
        desc: (c) => `지력 판정 (성공 약 ${pct(checkChance(c.s, { stat: 'int' }))}). 성공하면 원한이 풀리고 성향이 정 쪽으로 기운다. 실패하면 싸움이 붙는다.`,
        resolve: (c, { ok }) => {
          dropKey(c.s, c.e.data.key as string);
          if (ok) { applyTags(c.s, {}, 3); return `머리를 숙였다. ${c.e.foe!.name}은(는) 한참을 말없이 서 있다가 병기를 거두었다. "…이것으로 끝이다." (성향 +3)`; }
          const out = fight(c.s, c.e.foe!, { after: { kind: 'fight', title: '돌아온 원한' } });
          return `"말로 끝날 일이 아니다!" ${out.text}`;
        },
      },
      {
        id: 'evade', label: '경공으로 피한다', check: { stat: 'agi' },
        desc: (c) => `민첩 판정 (성공 약 ${pct(checkChance(c.s, { stat: 'agi' }))}). 피해도 원한은 남아 다시 찾아온다. 실패하면 싸움이 붙는다.`,
        resolve: (c, { ok }) => {
          delay(c.s, 1);
          if (ok) { const mk = (c.s.player.marks ?? []).find((x) => markKey(x) === c.e.data.key); if (mk) mk.month = curMonth(c.s); return '몸을 날려 숲으로 사라졌다. 등 뒤에서 이름을 부르는 소리가 오래 따라왔다.'; }
          dropKey(c.s, c.e.data.key as string);
          const out = fight(c.s, c.e.foe!, { after: { kind: 'fight', title: '돌아온 원한' } });
          return `따돌리지 못했다. ${out.text}`;
        },
      },
    ],
  },
  {
    id: 'reunion', title: '갚으러 온 은혜', combat: false,
    weight: (s) => Math.min(8, dueMarks(s, 'debt').length * 4),
    setup: (s, r, e) => {
      const mk = dueMarks(s, 'debt')[0];
      const live = mk?.worldId ? s.world.people[mk.worldId] : null;
      e.foe = live?.alive ? live : mk ? JSON.parse(JSON.stringify(mk.foe)) : foeOf(s, 0, {});
      e.data.fate = mk?.fate ?? 'respect';
      e.data.key = mk ? markKey(mk) : '';
      e.data.gift = r.pick(['silver', 'pill', 'insight']);
      e.data.silver = pay(s, 3);
    },
    text: (c) => {
      const n = c.e.foe!.name, f = c.e.data.fate;
      const evil = c.e.foe!.sectId ? ['unorthodox', 'demonic'].includes(SECT[c.e.foe!.sectId].align) : false;
      const line = f === 'spare' && evil
        ? `"그날 목숨을 살려 주신 ${n}이올시다. 그 뒤로 손을 씻었습지요." 사내가 넙죽 절을 올렸다.`
        : f === 'spare' ? `"그날 내 목숨을 거두지 않은 것, 하루도 잊지 않았소." ${n}이(가) 포권했다.`
          : `"그날의 예우, 강호에서 보기 드문 일이었소." ${n}이(가) 반갑게 다가왔다.`;
      const gift = c.e.data.gift === 'silver' ? `은자 ${c.e.data.silver}냥이 든 전대` : c.e.data.gift === 'pill' ? '귀한 금창약 꾸러미' : '자신이 평생 깨달은 싸움의 요령';
      return `${c.regionName}의 객잔. ${line} 그가 ${gift}을(를) 내밀었다.`;
    },
    choices: [
      {
        id: 'accept', label: '고맙게 받는다', desc: () => '선물을 받는다.',
        resolve: ({ s, e }) => {
          dropKey(s, e.data.key as string);
          const sid = e.foe!.sectId; if (sid) relBy(s, sid, 5);
          if (e.data.gift === 'silver') { s.player.silver += e.data.silver as number; return `전대를 받았다. (은자 +${e.data.silver})`; }
          if (e.data.gift === 'pill') { addItem(s.player, 'salve', 2); return '금창약 두 병을 받았다. (금창약 +2)'; }
          s.player.special.intuition = Math.min(300, s.player.special.intuition + 4);
          return `밤새 이야기를 나눴다. ${e.foe!.name}의 경험에서 싸움을 읽는 눈 한 자락을 얻었다. (직감 +4)`;
        },
      },
      {
        id: 'decline', label: '마음만 받는다', desc: () => '선물을 사양한다. 성향과 명성이 조금 오른다.',
        resolve: ({ s, e }) => {
          dropKey(s, e.data.key as string);
          const sid = e.foe!.sectId; if (sid) relBy(s, sid, 10);
          applyTags(s, {}, 1); addFame(s, 10);
          return `"갚을 것이 없었소." 술 한 잔만 나누고 헤어졌다. ${e.foe!.name}이(가) 강호에 그대의 이야기를 하고 다닌다. (성향 +1, 명성 +10)`;
        },
      },
    ],
  },
];

export const ENCOUNTER = Object.fromEntries(ENCOUNTERS.map((e) => [e.id, e])) as Record<string, EncounterDef>;

/** 지금 이 지역에서 나올 수 있는 조우와 가중치 */
export function encounterWeights(s: GameState, regionId: string): [string, number][] {
  const hurt = isInjured(s);
  return ENCOUNTERS.filter((d) => !(hurt && d.combat)).map((d) => [d.id, d.weight(s, regionId)] as [string, number]).filter(([, w]) => w > 0);
}

/** 이동 중 조우를 하나 띄운다. 시간이 멈춘다 */
export function rollEncounter(s: GameState, regionId: string, forceId?: string): PendingEncounter | null {
  const ws = encounterWeights(s, regionId);
  if (!ws.length && !forceId) return null;
  const r = new WorldRng(s);
  const id = forceId ?? r.weighted(ws);
  const def = ENCOUNTER[id];
  const e: PendingEncounter = { id, regionId, data: {} };
  def.setup(s, r, e);
  s.player.encounter = e;
  s.settings.paused = true;
  return e;
}

const ctxOf = (s: GameState): Ctx | null => {
  const e = s.player.encounter;
  if (!e || !ENCOUNTER[e.id]) return null;
  return { s, e, regionName: REGION[e.regionId]?.name ?? '강호' };
};

export interface EncounterView {
  title: string;
  text: string;
  foe?: Person;
  choices: { id: string; label: string; desc: string; fight: boolean; blocked: string | null }[];
}

/** 화면에 띄울 조우 */
export function encounterView(s: GameState): EncounterView | null {
  const c = ctxOf(s);
  if (!c) return null;
  const def = ENCOUNTER[c.e.id];
  return {
    title: def.title,
    text: def.text(c),
    foe: c.e.foe,
    choices: def.choices.filter((x) => !x.show || x.show(c)).map((x) => ({ id: x.id, label: x.label, desc: x.desc(c), fight: !!x.fight, blocked: x.block?.(c) ?? null })),
  };
}

/** 조우 선택. 싸움이 붙는 선택지는 화면이 미리 치른 결과(withPreset)를 쓰거나 자동으로 싸운다 */
export function resolveEncounter(s: GameState, choiceId: string): { title: string; text: string; won?: boolean } | string {
  const c = ctxOf(s);
  if (!c) { s.player.encounter = null; return '지나간 일이다'; }
  const def = ENCOUNTER[c.e.id];
  const ch = def.choices.find((x) => x.id === choiceId);
  if (!ch) return '그런 선택지는 없다';
  const blocked = ch.block?.(c);
  if (blocked) return blocked;
  s.player.encounter = null;
  let out: FightOutcome | undefined;
  if (ch.fight && c.e.foe) out = fight(s, c.e.foe, { after: ch.after === false ? undefined : { kind: 'fight', title: def.title, ...ch.after } });
  const r = new WorldRng(s);
  const ok = ch.check ? r.chance(checkChance(s, ch.check)) : undefined;
  const text = ch.resolve(c, { out, ok, r });
  if (out) s.lastBattle = { out, title: def.title };
  return { title: def.title, text, won: out?.won };
}

/** 조우 기록을 남기는 알림 (자동 처리용: 화면 없이 시간을 돌릴 때) */
export function autoResolveEncounter(s: GameState) {
  const v = encounterView(s);
  if (!v) return;
  const pick = v.choices.find((x) => !x.blocked && !x.fight) ?? v.choices.find((x) => !x.blocked)!;
  const res = resolveEncounter(s, pick.id);
  if (typeof res !== 'string') notify(s, res.title, res.text, 'info');
  autoResolveAftermath(s);
}


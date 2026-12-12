// 세계 생성: 문파 인물, 천하십대고수, 전설 병기 배치
import { LEGENDS } from '../data/weapons';
import { REGIONS } from '../data/world';
import { makeAlias, takenNames } from './names';
import { makePerson, newUid, teachLeaderArts } from './people';
import { Rng } from './rng';
import { SECTS, realmIndex } from './rules';
import type { Person, SectData, SectState, World } from './types';

/** 문파별 장문인 경지 범위 */
function leaderRange(s: SectData): [number, number] {
  if (s.name === '천외천') return [22, 24];
  if (['소림사', '무당파', '천마신교'].includes(s.name)) return [19, 21];
  if (['무명곡', '소요파', '혈교'].includes(s.name)) return [17, 20];
  return {
    ninesects: [17, 20], clan: [16, 19], orthodox: [14, 18], unorthodox: [14, 18], demonic: [15, 19], neutral: [13, 16], outland: [15, 19], imperial: [16, 19],
  }[s.group] as [number, number];
}

export const alignOfSect = (s: SectData) => ({ orthodox: 40, unorthodox: -40, demonic: -60, neutral: 0, outland: 0, imperial: 10 })[s.align];

export function sectRegion(name: string): string | null {
  return REGIONS.find((r) => r.sects.includes(name))?.id ?? null;
}

export function populateSect(w: World, r: Rng, s: SectData, month: number) {
  const [lo, hi] = leaderRange(s);
  const taken = takenNames(w.people);
  const al = alignOfSect(s);
  const add = (role: Person['role'], stage: number, age: number) => {
    const id = `n${w.nextId++}`;
    const p = makePerson(r, id, { stage, sectId: s.id, role, age, month, alignment: al + r.int(-15, 15), regionId: w.sects[s.id].regionId ?? undefined, taken });
    p.fame = Math.round(stage * stage * (role === 'leader' ? 12 : 6));
    // 우두머리는 모두, 장로는 절반쯤 강호에 별호가 알려져 있다
    if (role === 'leader' || (role === 'elder' && r.chance(0.5))) p.alias = makeAlias(r, p, w.people);
    w.people[id] = p;
    return p;
  };
  const leaderStage = r.int(lo, hi);
  const leader = add('leader', leaderStage, Math.max(40, r.int(48, 72) + (realmIndex(leaderStage) >= 6 ? 15 : 0)));
  w.sects[s.id].leaderId = leader.id;
  for (let i = 0; i < 2; i++) { const st = Math.max(4, leaderStage - r.int(2, 5)); add('elder', st, r.int(40, 65)); }
  for (let i = 0; i < 3; i++) { const st = r.int(3, Math.min(12, leaderStage - 3)); add('disciple', st, r.int(18, 34)); }
}

export function computeTop10(w: World, extra: Person[] = []): string[] {
  const all = [...Object.values(w.people), ...extra].filter((p) => p.alive && p.role !== 'guardian' && p.role !== 'hidden');
  all.sort((a, b) => b.stage - a.stage || b.wins - b.losses - (a.wins - a.losses) || b.fame - a.fame);
  return all.slice(0, 10).map((p) => p.id);
}

export function createWorld(seed: number, startYear = 1350): World {
  const r = new Rng(seed);
  const w: World = {
    seed, rng: 0, day: 0, startYear, people: {}, sects: {}, top10: [], tension: 20, events: [], lastMajorEnd: -999, peacefulEnds: 0, wars: 0,
    chronicle: [], legendOwner: {}, boards: {}, ascendedSpawned: false, wanderingRegion: r.pick(REGIONS).id, nextId: 1,
  };
  for (const s of SECTS) {
    w.sects[s.id] = { leaderId: null, fame: 500, destroyed: false, regionId: sectRegion(s.name), relation: 0 } satisfies SectState;
  }
  for (const s of SECTS) populateSect(w, r, s, 0);

  // 떠도는 고수 몇 명 (무소속)
  const taken = takenNames(w.people);
  for (let i = 0; i < 12; i++) {
    const id = `n${w.nextId++}`;
    const p = makePerson(r, id, { stage: r.int(8, 19), sectId: null, role: 'wanderer', age: r.int(30, 70), month: 0, alignment: r.int(-60, 60), regionId: r.pick(REGIONS).id, taken });
    p.fame = p.stage * p.stage * 5;
    if (p.stage >= 12 || r.chance(0.5)) p.alias = makeAlias(r, p, w.people);
    w.people[id] = p;
  }

  // 전설 병기: 3~5개는 높은 경지 NPC가 이미 가짐, 나머지는 행방불명
  for (const l of LEGENDS) w.legendOwner[l.id] = null;
  const holders = Object.values(w.people).filter((p) => p.stage >= 16).sort(() => r.next() - 0.5);
  const legends = r.shuffle([...LEGENDS]).filter((l) => l.id !== 'heavendemon' && l.id !== 'yellowdragon');
  const n = r.int(3, 5);
  for (let i = 0; i < n && i < holders.length; i++) {
    const p = holders[i], l = legends[i];
    const wpn = { uid: newUid(r), kind: l.kind, grade: 4 as const, legendId: l.id, name: l.name };
    if (l.kind === 'shield') p.shield = wpn; else { p.weapon = wpn; if (wpn.kind !== 'sword' && wpn.kind !== 'blade' && wpn.kind !== 'spear' && wpn.kind !== 'dagger' && wpn.kind !== 'fan' && wpn.kind !== 'whip') p.shield = null; }
    w.legendOwner[l.id] = p.id;
  }
  // 천마검은 천마신교 교주가 든다
  const tm = SECTS.find((s) => s.name === '천마신교');
  if (tm) {
    const lid = w.sects[tm.id].leaderId!;
    w.people[lid].weapon = { uid: newUid(r), kind: 'sword', grade: 4, legendId: 'heavendemon', name: '천마검(天魔劍)' };
    w.legendOwner.heavendemon = lid;
    teachLeaderArts(w.people[lid]); // 교주만 전수받는 천마검공·천마강림
  }
  w.top10 = computeTop10(w);
  w.rng = r.state;
  return w;
}

import { describe, expect, it } from 'vitest';
import { Battle, derive } from './combat';
import { Melee } from './melee';
import { Rng } from './rng';
import { newGame } from './meta';
import { learnArt, learnInfo, PLAYER_ID, withPreset, challengeLeader } from './game';
import { ART, SECTS, isMindSlot } from './rules';
import { testFighter } from './testkit';
import { AVATAR, SIGNATURES } from './signature';
import { CHEONMA_AVATAR, CHEONMA_SINGONG, CHEONMA_SWORD } from '../data/arts-leader';
import { LEGENDS } from '../data/weapons';
import type { BattleResult } from './combat';
import type { Fighter, GameState } from './types';

const demonId = SECTS.find((x) => x.name === '천마신교')!.id;
const WIN: BattleResult = { winner: 0, events: [], maxHp: [100, 100], hpLeft: [50, 0], turns: 1, itemsUsed: {} };

function demonMember(rank: number): GameState {
  const s = newGame(0, { name: 't', origin: 'commoner', seed: 11 });
  s.player.membership = { sectId: demonId, joinedMonth: 0, sectFame: 900, learnedCore: true, tags: {}, warnings: 0, missionMonth: 9999, missionRefused: 0, rank };
  s.player.sectId = demonId;
  s.player.stage = 22;
  return s;
}

/** 시험용 인물에 무공·병기를 더한다 */
function withLegend(f: Fighter, legendId: string): Fighter {
  const l = LEGENDS.find((x) => x.id === legendId)!;
  const w = { uid: 'L', kind: l.kind, grade: 4 as const, legendId };
  return { ...f, stage: Math.max(f.stage, l.reqStage), weapon: l.kind === 'shield' ? null : w, shield: l.kind === 'shield' ? w : null };
}

describe('교주 전용 무공 (천마검공·천마강림)', () => {
  it('교주가 아니면 배울 수 없다', () => {
    const s = demonMember(2);
    expect(learnInfo(s, CHEONMA_SWORD).ok).toBe(false);
    expect(learnInfo(s, CHEONMA_SWORD).reason).toContain('교주');
    expect(learnInfo(s, CHEONMA_AVATAR).ok).toBe(false);
  });

  it('천마검공은 천마신공을 먼저 익혀야 한다. 천마강림은 교주면 된다', () => {
    const s = demonMember(3);
    expect(learnInfo(s, CHEONMA_SWORD).reason).toContain('천마신공');
    expect(learnInfo(s, CHEONMA_AVATAR).ok).toBe(true);
    s.player.arts.push({ artId: CHEONMA_SINGONG, mastery: 50 });
    expect(learnInfo(s, CHEONMA_SWORD).ok).toBe(true);
  });

  it('천마강림을 배워도 심법 칸에 들어가지 않는다', () => {
    const s = demonMember(3);
    const mind = s.player.loadout.mind;
    expect(learnArt(s, CHEONMA_AVATAR)).toBeNull();
    expect(s.player.arts.some((k) => k.artId === CHEONMA_AVATAR)).toBe(true);
    expect(s.player.loadout.mind).toBe(mind);
    expect(isMindSlot(ART[CHEONMA_AVATAR])).toBe(false);
    expect(isMindSlot(ART[CHEONMA_SINGONG])).toBe(true);
  });

  it('교주 자리를 빼앗으면 전수 안내가 나오고, 새 NPC 교주는 두 무공을 익혀 나온다', () => {
    const s = demonMember(2);
    const old = s.world.people[s.world.sects[demonId].leaderId!];
    expect(old.arts.some((k) => k.artId === CHEONMA_SWORD)).toBe(true); // 세계를 만들 때의 교주
    expect(old.arts.some((k) => k.artId === CHEONMA_AVATAR)).toBe(true);
    expect(old.loadout.mind).toBe(CHEONMA_SINGONG);
    withPreset(WIN, () => challengeLeader(s));
    expect(s.world.sects[demonId].leaderId).toBe(PLAYER_ID);
    expect(s.notices.some((n) => n.body.includes('천마검공') && n.body.includes('천마강림'))).toBe(true);
    // 다른 NPC 제자들은 무작위로 이 무공을 받지 않는다
    const others = Object.values(s.world.people).filter((p) => p.sectId === demonId && p.id !== old.id);
    expect(others.some((p) => p.arts.some((k) => k.artId === CHEONMA_SWORD || k.artId === CHEONMA_AVATAR))).toBe(false);
  });

  it('천마검공은 천마신공을 심법으로 두지 않으면 위력이 30% 꺾인다', () => {
    const f = testFighter(18, CHEONMA_SWORD, 100, CHEONMA_SINGONG);
    const full = derive(f).arts[0].atk;
    const other = testFighter(18, CHEONMA_SWORD); // 기본 심법
    const weak = derive(other).arts[0].atk;
    expect(weak / full).toBeLessThan(0.75);
  });

  it('천마강림: 한 번만, 정해진 차례 동안 공격·속도가 오르고 끝나면 돌아온다', () => {
    const me = testFighter(18, CHEONMA_SWORD, 100, CHEONMA_SINGONG);
    me.arts.push({ artId: CHEONMA_AVATAR, mastery: 100 });
    const b = new Battle(me, testFighter(18), new Rng(3));
    const base = { atk: b.S[0].d.arts[0].atk, speed: b.S[0].d.speed };
    expect(b.canAvatar(0)).toBe(true);
    b.act(0, { type: 'avatar' });
    expect(b.canAvatar(0)).toBe(false);
    expect(b.S[0].d.arts[0].atk / base.atk).toBeCloseTo(AVATAR.atk(100));
    expect(b.S[0].d.speed / base.speed).toBeCloseTo(AVATAR.speed);
    let mine = 0;
    while (!b.done && b.S[0].avatar > 0) { const i = b.next(); if (i === null) break; if (i === 0) mine++; const { action } = b.auto(i); b.act(i, action.type === 'avatar' ? { type: 'defend' } : action); }
    if (!b.done) {
      expect(mine).toBe(AVATAR.turns + 1); // 강림 뒤 AVATAR.turns 차례를 쓰고 그다음 차례에 돌아온다
      expect(b.S[0].d.arts[0].atk).toBeCloseTo(base.atk);
      expect(b.events.some((e) => e.tier === 'avatar' && e.note === 'end')).toBe(true);
    }
  });

  it('천마강림은 같은 상대에게 이길 확률을 올리지만 한 경지 위 상대를 뒤집을 만큼은 아니다', () => {
    const rate = (avatar: boolean, foeStage: number) => {
      let w = 0;
      for (let n = 0; n < 300; n++) {
        const me = testFighter(18, CHEONMA_SWORD, 100, CHEONMA_SINGONG);
        if (avatar) me.arts.push({ artId: CHEONMA_AVATAR, mastery: 100 });
        const foe = testFighter(foeStage, CHEONMA_SWORD, 100, CHEONMA_SINGONG);
        if (new Battle(me, foe, new Rng(1000 + n), { log: false }).runAuto().winner === 0) w++;
      }
      return w / 300;
    };
    const same = [rate(false, 18), rate(true, 18)];
    const up = rate(true, 21);
    console.log('천마강림 승률', { same, oneRealmUp: up });
    expect(same[1]).toBeGreaterThan(same[0] + 0.12);
    expect(same[1]).toBeLessThan(0.85);
    expect(up).toBeLessThan(0.42);
  });
});

describe('전설 병기 전용기', () => {
  it('전설 병기 15종 모두 전용기가 있다', () => {
    for (const l of LEGENDS) expect(SIGNATURES[l.id], l.id).toBeTruthy();
  });

  it('한 전투에 한 번만 쓴다', () => {
    const me = withLegend(testFighter(20, undefined, 100), 'yellowdragon');
    const b = new Battle(me, testFighter(20), new Rng(5));
    expect(b.signatureOf(0)?.name).toBe('황룡승천');
    b.act(0, { type: 'signature' });
    const n = b.events.length;
    expect(b.events.some((e) => e.tier === 'signature' && e.move === '황룡승천')).toBe(true);
    expect(b.signatureOf(0)).toBeNull();
    b.act(0, { type: 'signature' }); // 두 번째는 아무 일도 없다
    expect(b.events.filter((e) => e.tier === 'signature').length).toBe(b.events.slice(0, n).filter((e) => e.tier === 'signature').length);
  });

  it('봉인된 전설 병기는 전용기를 못 쓴다', () => {
    const me = withLegend(testFighter(20), 'yellowdragon');
    me.stage = 15; // 생사경(22) 전
    expect(new Battle(me, testFighter(15), new Rng(1)).signatureOf(0)).toBeNull();
  });

  it('덧효과: 회복·진갑·마비·필중 치명', () => {
    // 태청귀원: 회복 + 다음 두 번 피해 절반
    const t = new Battle(withLegend(testFighter(20), 'taiqing'), testFighter(20), new Rng(2));
    t.S[0].hp = t.maxHp[0] * 0.5;
    t.act(0, { type: 'signature' });
    expect(t.S[0].hp).toBeGreaterThan(t.maxHp[0] * 0.65);
    expect(t.S[0].ward?.hits).toBe(2);
    // 귀영일살: 반드시 맞고 반드시 치명
    for (let n = 0; n < 20; n++) {
      const g = new Battle(withLegend(testFighter(14), 'ghostshadow'), testFighter(14), new Rng(n));
      g.S[1].stance = 'evade';
      g.act(0, { type: 'signature' });
      const e = g.events.find((x) => x.tier === 'signature')!;
      expect(e.miss).toBeFalsy();
      expect(e.crit).toBe(true);
    }
    // 뇌정만균: 맞으면 상대 행동이 크게 늦는다
    const th = new Battle(withLegend(testFighter(14), 'thunder'), testFighter(14), new Rng(9));
    const g0 = th.S[1].gauge;
    th.act(0, { type: 'signature' });
    if (!th.events.find((x) => x.tier === 'signature')!.miss) expect(th.S[1].gauge).toBeLessThanOrEqual(g0 - 1000);
  });

  it('전용기를 쓰면 이기기 쉬워지지만 판을 혼자 끝내지는 않는다 (같은 경지·같은 병기끼리, 상대는 전용기 없음)', () => {
    // 측정(자동 전투 300판): 전용기 없이 47~51% → 있으면 58~72%
    for (const l of LEGENDS) {
      let w = 0;
      for (let n = 0; n < 150; n++) {
        const b = new Battle(withLegend(testFighter(22), l.id), withLegend(testFighter(22), l.id), new Rng(500 + n), { log: false });
        b.S[1].sigUsed = true;
        if (b.runAuto().winner === 0) w++;
      }
      expect(w / 150, l.id).toBeGreaterThan(0.5);
      expect(w / 150, l.id).toBeLessThan(0.8);
    }
  });

  it('다대일에서도 한 번뿐 (내 쪽을 함께 쓴다)', () => {
    const me = withLegend(testFighter(20), 'taia');
    const m = new Melee(me, [testFighter(18), testFighter(18), testFighter(18)], new Rng(4));
    expect(m.fights[1].signatureOf(0)?.name).toBe('태아위세');
    m.fights[0].act(0, { type: 'signature' });
    expect(m.fights[1].signatureOf(0)).toBeNull();
    expect(m.fights[2].signatureOf(0)).toBeNull();
  });
});

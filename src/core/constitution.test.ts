import { describe, expect, it } from 'vitest';
import { Battle, derive } from './combat';
import { CONSTITUTIONS, constitutionView } from './constitution';
import { rollConstitution } from './game';
import { newGame, newGamePlus, newSequel, toSaveData } from './meta';
import { Rng } from './rng';
import { stepDay } from './sim';
import { testFighter } from './testkit';

const withCon = (id: string, stage = 12) => ({ ...testFighter(stage), constitution: id });

describe('체질', () => {
  it('굴림 분포: 평범 40% 안팎, 히든 3~7%', () => {
    const r = new Rng(1);
    const n = 20000;
    const hidden = new Set(CONSTITUTIONS.filter((c) => c.hidden).map((c) => c.id));
    let plain = 0, h = 0;
    for (let i = 0; i < n; i++) { const id = rollConstitution(r); if (id === 'none') plain++; if (hidden.has(id)) h++; }
    expect(plain / n).toBeGreaterThan(0.33);
    expect(plain / n).toBeLessThan(0.43);
    expect(h / n).toBeGreaterThan(0.03);
    expect(h / n).toBeLessThan(0.07);
  });

  it('히든 체질은 드러나기 전에는 평범한 체질로 보인다', () => {
    expect(constitutionView({ constitution: 'nine_yang' })!.name).toBe('평범한 체질');
    const v = constitutionView({ constitution: 'nine_yang', constitutionRevealed: true })!;
    expect(v.name).toContain('구양신체');
    expect(v.revealedHidden).toBe(true);
  });

  it('전투 능력치에 반영된다', () => {
    const base = derive(testFighter(12));
    expect(derive(withCon('ironbone')).dmgTaken).toBeCloseTo(base.dmgTaken + 0.08);
    expect(derive(withCon('wind')).speed).toBeGreaterThan(base.speed);
    expect(derive(withCon('sword_heart')).arts[0].atk).toBeCloseTo(base.arts[0].atk * 1.12); // testFighter는 검 무공
  });

  it('백독불침·만독지체는 독분이 통하지 않는다', () => {
    for (const id of ['antidote', 'myriad_poison']) {
      const b = new Battle(testFighter(12), withCon(id), new Rng(3), { items: { poison: 1 } });
      b.act(0, { type: 'item', id: 'poison' });
      expect(b.S[1].poison).toBe(0);
    }
    const b = new Battle(testFighter(12), testFighter(12), new Rng(3), { items: { poison: 1 } });
    for (let i = 0; i < 20 && b.S[1].poison === 0; i++) { b.S[0].items.poison = 1; b.act(0, { type: 'item', id: 'poison' }); }
    expect(b.S[1].poison).toBeGreaterThan(0);
  });

  it('구양신체는 내 차례마다 생명력을 회복한다', () => {
    const b = new Battle(withCon('nine_yang'), testFighter(12), new Rng(5));
    b.S[0].hp = b.maxHp[0] * 0.5;
    const before = b.S[0].hp;
    b.act(0, { type: 'defend' });
    expect(b.S[0].hp).toBeCloseTo(before + Math.round(b.maxHp[0] * 0.015));
  });

  it('선골은 수명과 노화에 반영된다', () => {
    const s = newGame(0, { name: 't', origin: 'commoner', constitution: 'immortal_bone', seed: 4 });
    const n = newGame(0, { name: 't', origin: 'commoner', constitution: 'none', seed: 4 });
    expect(s.player.lifespan).toBe(n.player.lifespan + 30);
    expect(s.player.agingShift).toBe(n.player.agingShift + 15);
  });

  it('히든 체질은 조건을 채우면 드러나고 알림이 뜬다', () => {
    const s = newGame(0, { name: 't', origin: 'commoner', constitution: 'myriad_poison', seed: 9 });
    expect(s.player.constitutionRevealed).toBeFalsy();
    s.player.combatsWon = 5;
    for (let d = 0; d < 31; d++) { s.settings.paused = false; stepDay(s); }
    expect(s.player.constitutionRevealed).toBe(true);
    expect(s.notices.some((x) => x.title === '히든 체질')).toBe(true);
    // 저장해도 유지되고, 이어하기(같은 사람)에도 남는다
    expect(toSaveData(s).player.constitutionRevealed).toBe(true);
    expect(newGamePlus(s, 1, []).player.constitutionRevealed).toBe(true);
  });

  it('후속 세계는 고른 체질 효과를 받는다', () => {
    const s = newGame(0, { name: 't', origin: 'commoner', seed: 2 });
    const entry = { id: 'h1', name: 't', person: s.player, endings: [], legends: [], history: [], alive: true } as unknown as Parameters<typeof newSequel>[0];
    const q = newSequel(entry, 1, { name: 'u', origin: 'commoner', constitution: 'immortal_bone' });
    expect(q.player.constitution).toBe('immortal_bone');
    expect(q.player.agingShift).toBeGreaterThanOrEqual(15);
  });
});

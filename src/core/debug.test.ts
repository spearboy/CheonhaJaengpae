import { describe, expect, it } from 'vitest';
import { debugGiveLegend, debugSetAge, debugSetRealm, legendRows, parseLegend, parseRealm } from './debug';
import { newGame } from './meta';
import { ageOf, monthOf, statCap } from './rules';
import { stepDay } from './sim';

const game = () => newGame(0, { name: 't', origin: 'commoner', seed: 3 });
const ageNow = (s: ReturnType<typeof game>) => ageOf(s.player, monthOf(s.world.day));

describe('디버그 경지 설정', () => {
  it('이름·숫자를 단계로 바꾼다', () => {
    expect(parseRealm('삼류 초입')).toBe(1);
    expect(parseRealm('화경 극')).toBe(18);
    expect(parseRealm('화경극')).toBe(18);
    expect(parseRealm('화경')).toBe(16);
    expect(parseRealm('화경 3')).toBe(18);
    expect(parseRealm('16')).toBe(16);
    expect(parseRealm(27)).toBe(27);
    expect(parseRealm('마왕 2성')).toBe(14);
    expect(parseRealm('혈마 3환')).toBe(15); // 혈마 1~6환 = 초절정·화경
    expect(parseRealm(0)).toBeNull();
    expect(parseRealm(28)).toBeNull();
    expect(parseRealm('없는경지')).toBeNull();
  });
  it('올리면 단계가 바뀌고 수련 진행이 초기화된다', () => {
    const s = game();
    s.player.enlightenProgress = 0.7;
    expect(debugSetRealm(s, '절정 완숙').ok).toBe(true);
    expect(s.player.stage).toBe(11);
    expect(s.player.enlightenProgress).toBe(0);
  });
  it('낮추면 능력치를 새 상한에 맞춘다', () => {
    const s = game();
    debugSetRealm(s, 20);
    s.player.stats.str = statCap(20);
    debugSetRealm(s, 1);
    expect(s.player.stats.str).toBeLessThanOrEqual(statCap(1));
  });
  it('등선으로 올리면 나이가 멈추고, 내리면 풀린다', () => {
    const s = game();
    debugSetRealm(s, '등선');
    expect(s.player.peakLock).toBeDefined();
    expect(s.world.ascendedSpawned).toBe(true);
    debugSetRealm(s, '화경');
    expect(s.player.peakLock).toBeUndefined();
  });
  it('잘못된 입력은 아무것도 바꾸지 않는다', () => {
    const s = game();
    const st = s.player.stage;
    expect(debugSetRealm(s, '???').ok).toBe(false);
    expect(s.player.stage).toBe(st);
  });
});

describe('디버그 나이 설정', () => {
  it('나이를 바꾸고 생일 달은 유지한다', () => {
    const s = game();
    for (let d = 0; d < 200; d++) { s.settings.paused = false; s.notices.length = 0; stepDay(s); }
    const phase = (monthOf(s.world.day) - s.player.birthMonth) % 12;
    expect(debugSetAge(s, 40).ok).toBe(true);
    expect(ageNow(s)).toBe(40);
    expect((monthOf(s.world.day) - s.player.birthMonth) % 12).toBe(phase);
  });
  it('노화 전 나이로 돌리면 깎인 몸 능력치를 복구한다', () => {
    const s = game();
    s.player.peakBody = [200, 200, 200];
    s.player.stats.con = 50;
    debugSetAge(s, 30);
    expect(s.player.stats.con).toBe(200);
    expect(s.player.peakBody).toBeUndefined();
  });
  it('범위 밖 나이는 거절한다', () => {
    const s = game();
    const b = s.player.birthMonth;
    expect(debugSetAge(s, 10).ok).toBe(false);
    expect(debugSetAge(s, 20.5).ok).toBe(false);
    expect(s.player.birthMonth).toBe(b);
  });
});

describe('디버그 전설 병기', () => {
  it('이름·번호·id를 알아본다', () => {
    expect(parseLegend('천마검')).toBe('heavendemon');
    expect(parseLegend('천마검(天魔劍)')).toBe('heavendemon');
    expect(parseLegend('여의')).toBe('ruyi');
    expect(parseLegend(1)).toBe('ruyi');
    expect(parseLegend('taia')).toBe('taia');
    expect(parseLegend('간장')).toBe('ganjiang');
    expect(parseLegend(99)).toBeNull();
    expect(parseLegend('없는칼')).toBeNull();
  });
  it('교주가 든 천마검을 빼앗아 오면 교주는 평범한 병기를 들고 주인이 플레이어가 된다', () => {
    const s = game();
    const lid = s.world.legendOwner.heavendemon!;
    expect(debugGiveLegend(s, '천마검').ok).toBe(true);
    expect(s.world.legendOwner.heavendemon).toBe('player');
    expect(s.world.people[lid].weapon?.legendId).toBeUndefined();
    expect(s.player.inventory.filter((w) => w.legendId === 'heavendemon')).toHaveLength(1);
    expect(debugGiveLegend(s, '천마검').ok).toBe(false); // 두 번 얻지 않는다
    expect(s.player.inventory.filter((w) => w.legendId === 'heavendemon')).toHaveLength(1);
  });
  it('행방불명 병기는 새로 만들어 준다', () => {
    const s = game();
    const id = Object.keys(s.world.legendOwner).find((k) => !s.world.legendOwner[k])!;
    expect(debugGiveLegend(s, id).ok).toBe(true);
    expect(s.world.legendOwner[id]).toBe('player');
    expect(s.player.inventory.some((w) => w.legendId === id && w.grade === 4)).toBe(true);
  });
  it('목록은 15종 전부를 주인과 함께 보여준다', () => {
    const s = game();
    const rows = legendRows(s);
    expect(rows).toHaveLength(15);
    expect(rows.find((r) => r.이름.startsWith('천마검'))!.주인).toContain('천마신교');
  });
});

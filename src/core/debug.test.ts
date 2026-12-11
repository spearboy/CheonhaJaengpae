import { describe, expect, it } from 'vitest';
import { debugSetAge, debugSetRealm, parseRealm } from './debug';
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

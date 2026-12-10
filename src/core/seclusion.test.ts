import { expect, it } from 'vitest';
import { newGame } from './meta';
import { startSeclusion, stepDay } from './sim';

it('폐관수련은 정한 기간이 지나면 끝난다', () => {
  const s = newGame(0, { name: 't', origin: 'commoner', seed: 3 });
  s.world.day = 17; // 달 중간에 시작
  expect(startSeclusion(s, 3)).toBeNull();
  const log: string[] = [];
  for (let i = 0; i < 200 && s.player.seclusion; i++) { stepDay(s); s.notices.length = 0; s.settings.paused = false; }
  log.push(`day ${s.world.day} seclusion ${JSON.stringify(s.player.seclusion)}`);
  console.log(log.join('\n'));
  expect(s.player.seclusion).toBeNull();
  expect(s.world.day).toBeLessThanOrEqual(17 + 3 * 30 + 1);
});

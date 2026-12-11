// 능력치 오각형의 '경지 벽'. 능력치 상한(statCap)은 작은 단계마다 2%씩 오르지만,
// 화면에서는 큰 경지(삼류~등선, 9개)마다 한 겹씩 벽을 그린다. 벽 = 그 경지의 마지막 단계(극)에서의 상한.
import { REALMS, realmIndex, statCap } from './rules';
import type { Player, StatKey } from './types';

/** 오각형에 쓰는 능력치 (행운은 따로 보여 준다) */
export const RADAR_STATS = ['con', 'str', 'agi', 'int', 'qi'] as const satisfies readonly StatKey[];

/** 큰 경지 r의 벽 = 그 경지 '극' 단계의 상한 */
export const realmWall = (r: number) => statCap(r * 3 + 3);
export const REALM_WALLS = REALMS.map((_, r) => realmWall(r));
/** 오각형 바깥 끝 = 마지막 벽(등선 극) */
export const RADAR_MAX = REALM_WALLS[REALM_WALLS.length - 1];


/** 값 → 반지름 비율. 벽 사이 간격이 실제로는 6~9뿐이라 그대로 그리면 겹이 붙어 보인다.
 *  그래서 첫 벽(삼류)까지는 0~0.4, 그 바깥은 벽마다 같은 간격으로 편다. 숫자는 라벨에 그대로 적는다 */
export const RADAR_INNER = 0.4;
export function radarScale(v: number): number {
  const w = REALM_WALLS;
  if (v <= w[0]) return RADAR_INNER * Math.max(0, v) / w[0];
  for (let k = 1; k < w.length; k++) if (v <= w[k]) return RADAR_INNER + (1 - RADAR_INNER) * (k - 1 + (v - w[k - 1]) / (w[k] - w[k - 1])) / (w.length - 1);
  return 1;
}

/** 아직 능력치 화면에서 보지 못한 돌파. 없으면 null */
export function pendingBreak(p: Pick<Player, 'stage' | 'seenRealm'>): { from: number; to: number } | null {
  const cur = realmIndex(p.stage);
  if (p.seenRealm == null || p.seenRealm >= cur) return null;
  return { from: p.seenRealm, to: cur };
}

/** 본 것으로 적는다. 예전 저장(값 없음)이나 경지가 떨어진 경우엔 연출 없이 지금 경지로 맞춘다. 바뀌었으면 true */
export function markRealmSeen(p: Pick<Player, 'stage' | 'seenRealm'>): boolean {
  const cur = realmIndex(p.stage);
  if (p.seenRealm === cur) return false;
  p.seenRealm = cur;
  return true;
}

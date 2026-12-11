// 액션 전투의 몸 충돌: 두 인물이 겹치지 않게 떼어 놓는다. three.js 없이 x·z만 다룬다.

export interface P2 { x: number; z: number }

/** 두 몸 중심 사이의 최소 거리(반지름 0.45 둘) */
export const BODY = 0.9;

/** 경기장 안으로 끌어들인다. 밀려났으면 true */
export function clampArena(p: P2, limit: number): boolean {
  const r = Math.hypot(p.x, p.z);
  if (r <= limit) return false;
  p.x *= limit / r; p.z *= limit / r;
  return true;
}

/**
 * 두 몸을 최소 거리만큼 떼어 놓고 경기장 안에 둔다(제자리에서 고친다).
 * - 완전히 겹치면(거리 0) fallback 방향(보통 0번이 바라보는 쪽)으로 1번을 민다.
 * - 한쪽이 경기장 벽에 몰려 있으면 다른 쪽이 나머지를 떠안는다.
 */
export function separate(a: P2, b: P2, limit: number, fallback: P2 = { x: 0, z: 1 }, min = BODY) {
  for (let pass = 0; pass < 3; pass++) {
    let dx = b.x - a.x, dz = b.z - a.z;
    let d = Math.hypot(dx, dz);
    if (d >= min - 1e-6) return;
    if (d < 1e-6) {
      const fl = Math.hypot(fallback.x, fallback.z) || 1;
      dx = fallback.x / fl; dz = fallback.z / fl; d = 0;
    } else { dx /= d; dz /= d; }
    const gap = min - d;
    // 벽에 붙은 쪽은 밀리지 않는다
    const aPinned = Math.hypot(a.x, a.z) >= limit - 1e-3 && (a.x * -dx + a.z * -dz) > 0;
    const bPinned = Math.hypot(b.x, b.z) >= limit - 1e-3 && (b.x * dx + b.z * dz) > 0;
    let wa = 0.5, wb = 0.5;
    if (aPinned && !bPinned) { wa = 0; wb = 1; } else if (bPinned && !aPinned) { wa = 1; wb = 0; }
    else if (aPinned && bPinned) {
      // 둘 다 벽에 몰렸다: 벽을 따라(접선으로) 1번을 비켜 놓는다
      const tx = -dz, tz = dx;
      b.x += tx * gap; b.z += tz * gap;
      clampArena(b, limit);
      continue;
    }
    a.x -= dx * gap * wa; a.z -= dz * gap * wa;
    b.x += dx * gap * wb; b.z += dz * gap * wb;
    clampArena(a, limit); clampArena(b, limit);
  }
}

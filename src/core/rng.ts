/** 시드 고정 난수 (mulberry32). 상태를 world.rng에 저장해서 저장·불러오기로 결과를 바꿀 수 없게 한다 */
export class Rng {
  state: number;
  constructor(state: number) { this.state = state; }
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  chance(p: number) { return this.next() < p; }
  int(min: number, max: number) { return min + Math.floor(this.next() * (max - min + 1)); }
  range(min: number, max: number) { return min + this.next() * (max - min); }
  pick<T>(arr: readonly T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  /** 가중치 [값, 무게][] */
  weighted<T>(items: readonly (readonly [T, number])[]): T {
    const total = items.reduce((s, [, w]) => s + w, 0);
    let r = this.next() * total;
    for (const [v, w] of items) if ((r -= w) < 0) return v;
    return items[items.length - 1][0];
  }
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    return arr;
  }
}

/** world.rng를 쓰고 돌려놓는다 */
export function withRng<T>(holder: { rng: number }, fn: (r: Rng) => T): T {
  const r = new Rng(holder.rng);
  const out = fn(r);
  holder.rng = r.state;
  return out;
}

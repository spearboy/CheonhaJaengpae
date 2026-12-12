// 브라우저 저장소(IndexedDB) 접근을 한곳에 모은다.
// 슬롯·명예의 전당처럼 클라우드와 맞추는 값은 바뀔 때마다 '언제 바뀌었는지(at)'를 따로 적어 둔다.
// base는 클라우드와 마지막으로 맞췄을 때의 at이다. at !== base면 이 기기에서 바뀐 것이다.
import { del, get, set } from 'idb-keyval';

export interface KV {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
}

let kv: KV = { get: (k) => get(k), set: (k, v) => set(k, v), del: (k) => del(k) };
/** 시험에서 메모리 저장소로 바꿔 끼운다 */
export const setKV = (x: KV) => { kv = x; };

export const slotKey = (n: number) => `cj-slot-${n}`;
export const HALL_KEY = 'cj-hall';
export const SYNC_KEYS = [slotKey(0), slotKey(1), slotKey(2), HALL_KEY] as const;
export type SyncKey = (typeof SYNC_KEYS)[number];
export const isSyncKey = (k: string): k is SyncKey => (SYNC_KEYS as readonly string[]).includes(k);

export interface KeyMeta { at: number; base?: number }
export interface SyncMeta { user?: string; keys: Partial<Record<SyncKey, KeyMeta>> }
const META = 'cj-sync';

export async function readMeta(): Promise<SyncMeta> {
  const m = (await kv.get(META)) as SyncMeta | undefined;
  return m && typeof m === 'object' && m.keys && typeof m.keys === 'object' ? m : { keys: {} };
}
let chain: Promise<unknown> = Promise.resolve();
/** 동기화 기록을 고친다. 여러 저장이 겹쳐도 차례대로 처리한다 */
export function updateMeta(fn: (m: SyncMeta) => void): Promise<void> {
  const p = chain.then(async () => { const m = await readMeta(); fn(m); await kv.set(META, m); });
  chain = p.catch(() => {});
  return p;
}

const listeners = new Set<(key: SyncKey) => void>();
/** 플레이어 행동으로 슬롯·전당이 바뀌면 부른다 (클라우드 올리기 예약용) */
export function onLocalChange(f: (key: SyncKey) => void) { listeners.add(f); return () => { listeners.delete(f); }; }

export const readKey = (key: string) => kv.get(key);

/** 플레이 중 저장·삭제. value가 null이면 지운다 */
export async function writeKey(key: string, value: unknown) {
  if (value === null || value === undefined) await kv.del(key); else await kv.set(key, value);
  if (!isSyncKey(key)) return;
  await updateMeta((m) => { const prev = m.keys[key]; m.keys[key] = { ...prev, at: Math.max(Date.now(), (prev?.at ?? 0) + 1) }; });
  listeners.forEach((f) => f(key));
}

/** 클라우드에서 받아 온 값을 쓴다. 바뀐 것으로 치지 않는다 */
export async function writeSynced(key: SyncKey, value: unknown, at: number) {
  if (value === null || value === undefined) await kv.del(key); else await kv.set(key, value);
  await updateMeta((m) => { m.keys[key] = { at, base: at }; });
}

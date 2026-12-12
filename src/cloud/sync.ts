// 이 기기 저장과 클라우드 저장을 맞추는 규칙. 네트워크는 Remote로 받아서 시험할 수 있게 한다.
//
// 각 키(슬롯 3개 + 명예의 전당)마다
//   at   : 이 기기에서 마지막으로 바뀐 시각
//   base : 클라우드와 마지막으로 맞췄을 때의 at (= 그때 클라우드 줄의 at)
//   r.at : 지금 클라우드 줄의 at
// at≠base면 이 기기에서, r.at≠base면 다른 기기에서 바뀐 것이다. 시계는 비교하지 않고 같은지만 본다.
// 한쪽만 바뀌면 그쪽을 따르고, 양쪽이 바뀌면 플레이어에게 묻는다.
import { decode, encode } from './codec';
import { HALL_KEY, SYNC_KEYS, readKey, readMeta, updateMeta, writeSynced, type SyncKey } from '../core/storage';
import type { GameState } from '../core/types';
import { slotMetaOf } from '../core/meta';
import { monthOf } from '../core/rules';

export interface Summary { name?: string; stage?: number; age?: number; date?: string; alive?: boolean; playMs?: number; count?: number }
export interface RemoteHead { key: SyncKey; at: number; meta: Summary | null; deleted: boolean }
export interface RemoteRow { key: SyncKey; at: number; data: string | null; meta: Summary | null }

export interface Remote {
  /** 이 사람의 줄 목록 (세이브 본문 없이) */
  list(): Promise<RemoteHead[]>;
  fetch(key: SyncKey): Promise<RemoteRow | null>;
  /** expect: null=새 줄만(이미 있으면 실패), 숫자=그 at일 때만 고침, 'force'=무조건. 썼으면 true */
  put(row: RemoteRow, expect: number | null | 'force'): Promise<boolean>;
}

export type Plan = 'none' | 'push' | 'pull' | 'adopt' | 'conflict';

/** 무엇을 할지 정한다. l.at이 없으면 동기화 기록이 생기기 전의 저장이다 */
export function decide(l: { exists: boolean; at?: number }, r: { exists: boolean; at: number } | null, base: number | undefined, same = false): Plan {
  const lChanged = l.at === undefined ? l.exists : l.at !== base;
  if (!r) return l.exists ? 'push' : 'none';
  const rChanged = r.at !== base;
  if (!lChanged && !rChanged) return 'none';
  if (lChanged && !rChanged) return 'push';
  if (!lChanged && rChanged) return 'pull';
  // 양쪽 다 바뀜
  if (l.exists === r.exists && (!l.exists || same)) return 'adopt';
  if (base === undefined && !l.exists) return 'pull'; // 이 기기에서 처음 맞추는데 여기엔 없다
  if (base === undefined && !r.exists) return 'push';
  return 'conflict';
}

/** 저장 요약. 지운 저장만 null이다 */
export function summarize(key: SyncKey, value: unknown): Summary | null {
  if (value === null || value === undefined) return null;
  if (key === HALL_KEY) return { count: Array.isArray(value) ? value.length : 0 };
  try {
    const g = value as GameState;
    const m = slotMetaOf(g);
    const mo = monthOf(g.world.day);
    return { name: m.name, stage: m.stage, age: m.age, date: `${g.world.startYear + Math.floor(mo / 12)}년 ${(mo % 12) + 1}월`, alive: m.alive, playMs: m.savedAt };
  } catch { return {}; } // 있는 저장의 요약은 null이 아니어야 한다 (null = 지움)
}

export interface Conflict { key: SyncKey; local: Summary | null; localAt: number; remote: Summary | null; remoteAt: number }
export type Outcome = { plan: 'none' | 'push' | 'pull' | 'adopt' } | { plan: 'conflict'; conflict: Conflict } | { plan: 'lost' };

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** 올린 뒤 기록. 올리는 사이 이 기기에서 또 바뀌었으면 at은 그대로 둔다 */
const markPushed = (key: SyncKey, sentAt: number, prevAt: number | undefined) =>
  updateMeta((m) => { const k = m.keys[key]; m.keys[key] = { at: k?.at === prevAt ? sentAt : (k?.at ?? sentAt), base: sentAt }; });

async function pull(remote: Remote, key: SyncKey, prevAt: number | undefined): Promise<boolean> {
  const row = await remote.fetch(key);
  if (!row) return false;
  const value = row.data === null ? null : await decode(row.data);
  const now = (await readMeta()).keys[key]?.at;
  if (now !== prevAt) return false; // 받는 사이 이 기기에서 저장했다. 다음 동기화에서 다시 본다
  await writeSynced(key, value, row.at);
  return true;
}

async function push(remote: Remote, key: SyncKey, expect: number | null | 'force', at?: number): Promise<boolean> {
  const prevAt = (await readMeta()).keys[key]?.at;
  const value = await readKey(key);
  const sentAt = at ?? prevAt ?? Date.now();
  const row: RemoteRow = { key, at: sentAt, data: value === undefined || value === null ? null : await encode(value), meta: summarize(key, value) };
  if (!(await remote.put(row, expect))) return false;
  await markPushed(key, sentAt, prevAt);
  return true;
}

export interface SyncOpts {
  /** 받아 오기를 허락하는가. 플레이 중에는 막는다 (돌고 있는 판 밑의 저장을 바꾸지 않게) */
  allowPull?: boolean;
}

/** 키 하나를 맞춘다. head는 list()로 얻은 클라우드 줄(없으면 null) */
export async function syncKey(remote: Remote, key: SyncKey, head: RemoteHead | null, opts: SyncOpts = {}): Promise<Outcome> {
  const allowPull = opts.allowPull ?? true;
  const km = (await readMeta()).keys[key];
  const value = await readKey(key);
  const l = { exists: value !== undefined && value !== null, at: km?.at };
  const r = head ? { exists: !head.deleted, at: head.at } : null;
  let plan = decide(l, r, km?.base);
  if (plan === 'conflict' && l.exists && r?.exists) {
    // 내용이 같으면 그냥 맞춘 것으로 친다 (같은 판을 두 곳에서 처음 맞출 때)
    const row = await remote.fetch(key);
    if (row?.data && sameJson(await decode(row.data), value)) plan = 'adopt';
  }
  const conflict = (): Outcome => ({ plan: 'conflict', conflict: { key, local: summarize(key, value), localAt: km?.at ?? 0, remote: head?.meta ?? null, remoteAt: head?.at ?? 0 } });
  switch (plan) {
    case 'none': return { plan };
    case 'adopt': await writeSynced(key, value ?? null, head!.at); return { plan };
    case 'push': return (await push(remote, key, head ? head.at : null)) ? { plan } : { plan: 'lost' };
    case 'pull':
      if (!allowPull) return conflict();
      return (await pull(remote, key, km?.at)) ? { plan } : { plan: 'lost' };
    case 'conflict': return conflict();
  }
}

/** 충돌을 플레이어가 고른 쪽으로 끝낸다 */
export async function resolveConflict(remote: Remote, c: Conflict, pick: 'local' | 'remote'): Promise<boolean> {
  if (pick === 'remote') return pull(remote, c.key, (await readMeta()).keys[c.key]?.at);
  const at = Math.max(Date.now(), c.localAt + 1, c.remoteAt + 1);
  return push(remote, c.key, 'force', at);
}

/** 계정이 바뀌면 맞춘 기록(base)을 버린다. 이 기기 저장은 그대로 두고 처음 맞추는 것처럼 다룬다 */
export async function bindUser(userId: string) {
  await updateMeta((m) => {
    if (m.user === userId) return;
    m.user = userId;
    for (const k of SYNC_KEYS) { const e = m.keys[k]; if (e) m.keys[k] = { at: e.at }; }
  });
}

/** 전부 맞춘다. 묻지 않고 처리한 결과와 남은 충돌을 돌려준다 */
export async function syncAll(remote: Remote, opts: SyncOpts = {}): Promise<{ outcomes: Partial<Record<SyncKey, Outcome>>; conflicts: Conflict[] }> {
  const heads = new Map((await remote.list()).map((h) => [h.key, h]));
  const outcomes: Partial<Record<SyncKey, Outcome>> = {};
  const conflicts: Conflict[] = [];
  for (const key of SYNC_KEYS) {
    let o = await syncKey(remote, key, heads.get(key) ?? null, opts);
    if (o.plan === 'lost') { // 그사이 다른 기기가 올렸다. 한 번만 다시 본다
      const h = (await remote.list()).find((x) => x.key === key) ?? null;
      o = await syncKey(remote, key, h, opts);
    }
    outcomes[key] = o;
    if (o.plan === 'conflict') conflicts.push(o.conflict);
  }
  return { outcomes, conflicts };
}


// 화면에서 쓰는 클라우드 저장 상태와 동작: 로그인·로그아웃·동기화·플레이 중 올리기
import { useSyncExternalStore } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { onLocalChange, type SyncKey } from '../core/storage';
import { ID_RULE, cloudConfigured, emailToId, getClient, idToEmail, normalizeId, supabaseRemote } from './supabase';
import { bindUser, resolveConflict, syncAll, syncKey, type Conflict, type Remote } from './sync';

export type CloudStatus = 'off' | 'signedOut' | 'idle' | 'syncing' | 'error';
export const cloud = {
  configured: cloudConfigured,
  ready: !cloudConfigured, // 저장된 로그인 확인이 끝났는가
  user: null as null | { id: string; name: string },
  status: (cloudConfigured ? 'signedOut' : 'off') as CloudStatus,
  error: '',
  lastSync: 0,
  /** 다른 기기와 엇갈려 플레이 중에는 올리지 않는 키. 타이틀에서 동기화하면 풀린다 */
  held: new Set<SyncKey>(),
};

let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version++; listeners.forEach((f) => f()); };
export const useCloud = () => { useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => version); return cloud; };

type Notify = (text: string, kind: 'info' | 'good' | 'bad' | 'warn') => void;
let notify: Notify = () => {};

let client: SupabaseClient | null = null;
let remote: Remote | null = null;

function setUser(u: { id: string; email?: string; user_metadata?: Record<string, unknown> } | null) {
  const prev = cloud.user?.id;
  cloud.user = u ? { id: u.id, name: String(u.user_metadata?.username ?? emailToId(u.email)) } : null;
  remote = u && client ? supabaseRemote(client, u.id) : null;
  if (!u) { cloud.status = 'signedOut'; cloud.held.clear(); pending.clear(); }
  else if (cloud.status === 'signedOut' || cloud.status === 'off') cloud.status = 'idle';
  if (prev !== cloud.user?.id) emit();
}

/** 앱 시작 때 한 번. 저장된 로그인이 있으면 이어 간다 */
export async function initCloud(n: Notify) {
  notify = n;
  if (!cloudConfigured) return;
  onLocalChange(schedulePush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flushCloud(); });
  try {
    client = await getClient();
    const { data } = await client.auth.getSession();
    setUser(data.session?.user ?? null);
    client.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null));
  } catch (e) {
    cloud.status = 'error'; cloud.error = (e as Error).message;
  }
  cloud.ready = true;
  emit();
}

function authError(e: { message?: string; code?: string } | null): string {
  const m = e?.message ?? '';
  if (e?.code === 'invalid_credentials' || /Invalid login credentials/i.test(m)) return '아이디나 비밀번호가 맞지 않다';
  if (e?.code === 'user_already_exists' || /already registered/i.test(m)) return '이미 있는 아이디다';
  if (e?.code === 'weak_password' || /Password should be/i.test(m)) return '비밀번호가 너무 짧거나 약하다 (6자 이상)';
  if (e?.code === 'email_not_confirmed') return '서버 설정에서 이메일 확인(Confirm email)이 켜져 있다. 관리자가 꺼야 한다';
  if (e?.code === 'over_request_rate_limit' || e?.code === 'over_email_send_rate_limit') return '요청이 너무 잦다. 잠시 뒤 다시 해 보자';
  if (/fetch|network/i.test(m)) return '서버에 닿지 못했다. 인터넷 연결을 확인하자';
  return m || '알 수 없는 오류';
}

export function checkId(id: string): string | null {
  return ID_RULE.test(normalizeId(id)) ? null : '아이디는 영문 소문자·숫자·밑줄(_) 3~20자로 짓자';
}

/** 가입. 성공하면 바로 로그인된 상태가 된다. 실패하면 사유 */
export async function signUp(id: string, password: string): Promise<string | null> {
  const bad = checkId(id);
  if (bad) return bad;
  if (password.length < 6) return '비밀번호는 6자 이상으로 하자';
  try {
    const c = client ?? await getClient();
    const { data, error } = await c.auth.signUp({ email: idToEmail(id), password, options: { data: { username: normalizeId(id) } } });
    if (error) return authError(error);
    if (!data.session) return '가입은 됐지만 서버 설정에서 이메일 확인(Confirm email)이 켜져 있어 로그인되지 않았다. 관리자가 꺼야 한다';
    return null;
  } catch (e) { return authError(e as Error); }
}

export async function signIn(id: string, password: string): Promise<string | null> {
  const bad = checkId(id);
  if (bad) return bad;
  try {
    const c = client ?? await getClient();
    const { error } = await c.auth.signInWithPassword({ email: idToEmail(id), password });
    return error ? authError(error) : null;
  } catch (e) { return authError(e as Error); }
}

/** 로그아웃. 올릴 게 남았으면 먼저 올린다. 이 기기 저장은 지우지 않는다 */
export async function signOut() {
  await flushCloud();
  await client?.auth.signOut();
}

// 맞추기와 올리기가 겹치지 않게 차례로 돌린다 (겹치면 같은 줄을 두 번 만들려다 부딪힌다)
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const p = queue.then(fn);
  queue = p.catch(() => {});
  return p;
}

export type AskConflict = (c: Conflict) => Promise<'local' | 'remote' | null>;

/** 타이틀에서 전부 맞춘다. 엇갈린 슬롯은 ask로 물어 본다. 바뀐 게 있으면 true */
let syncing: Promise<boolean> | null = null;
export function syncNow(ask: AskConflict): Promise<boolean> {
  syncing ??= exclusive(() => syncNowInner(ask)).finally(() => { syncing = null; });
  return syncing;
}
async function syncNowInner(ask: AskConflict): Promise<boolean> {
  if (!remote || !cloud.user) return false;
  const r = remote;
  if (timer) { clearTimeout(timer); timer = null; }
  pending.clear();
  cloud.status = 'syncing'; cloud.error = ''; emit();
  let changed = false;
  try {
    await bindUser(cloud.user.id);
    const { outcomes, conflicts } = await syncAll(r);
    changed = Object.values(outcomes).some((o) => o?.plan === 'pull');
    cloud.held.clear();
    for (const c of conflicts) {
      const pick = await ask(c);
      if (!pick) { cloud.held.add(c.key); continue; }
      if (!(await resolveConflict(r, c, pick))) { cloud.held.add(c.key); continue; }
      if (pick === 'remote') changed = true;
    }
    cloud.status = 'idle'; cloud.lastSync = Date.now();
  } catch (e) {
    cloud.status = 'error'; cloud.error = (e as Error).message;
  }
  emit();
  return changed;
}

// ───────── 플레이 중 올리기: 바뀐 키를 모아 15초에 한 번 ─────────
const PUSH_EVERY = 15_000;
const pending = new Set<SyncKey>();
let timer: ReturnType<typeof setTimeout> | null = null;

function schedulePush(key: SyncKey) {
  if (!cloud.user || cloud.held.has(key)) return;
  pending.add(key);
  timer ??= setTimeout(() => { timer = null; void flushCloud(); }, PUSH_EVERY);
}

/** 모아 둔 것을 지금 올린다 (직접 저장, 탭 숨김, 로그아웃 때) */
export function flushCloud(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = null; }
  return exclusive(flushInner);
}
async function flushInner(): Promise<void> {
  if (!remote || !pending.size) return;
  const r = remote;
  const keys = [...pending];
  pending.clear();
  try {
    const heads = new Map((await r.list()).map((h) => [h.key, h]));
    for (const key of keys) {
      if (cloud.held.has(key)) continue;
      const o = await syncKey(r, key, heads.get(key) ?? null, { allowPull: false });
      if (o.plan === 'conflict' || o.plan === 'lost') {
        cloud.held.add(key);
        notify('다른 기기에서 이 저장이 따로 바뀌었다. 타이틀로 나가면 어느 쪽을 쓸지 고를 수 있다', 'warn');
      }
    }
    if (cloud.status === 'error') { cloud.status = 'idle'; cloud.error = ''; }
    cloud.lastSync = Date.now();
  } catch (e) {
    keys.forEach((k) => pending.add(k)); // 다음에 다시
    const first = cloud.status !== 'error';
    cloud.status = 'error'; cloud.error = (e as Error).message;
    if (first) notify(`클라우드에 올리지 못했다: ${cloud.error}. 이 기기에는 저장되어 있다`, 'warn');
  }
  emit();
}

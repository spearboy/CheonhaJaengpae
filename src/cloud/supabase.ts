// Supabase 연결. 환경 변수가 없으면 클라우드 기능은 숨는다.
// 라이브러리는 로그인 기능을 쓸 때만 내려받는다 (첫 화면 용량을 늘리지 않게).
import type { SupabaseClient } from '@supabase/supabase-js';
import { isSyncKey } from '../core/storage';
import type { Remote, RemoteHead, RemoteRow, Summary } from './sync';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;
export const cloudConfigured = !!(URL && KEY);

const TABLE = 'cj_saves';
let clientP: Promise<SupabaseClient> | null = null;

export function getClient(): Promise<SupabaseClient> {
  if (!cloudConfigured) return Promise.reject(new Error('클라우드 저장이 설정되지 않았다'));
  clientP ??= import('@supabase/supabase-js').then((m) => m.createClient(URL!, KEY!, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  }));
  return clientP;
}

// 아이디·비밀번호 로그인. Supabase 계정은 이메일 형식이 필요해서 아이디를 '아이디@도메인' 모양으로 바꿔 쓴다.
// 이 주소로 메일을 보내지 않는다 (대시보드에서 Confirm email을 끈다). 그래서 비밀번호를 잊으면 되찾을 길이 없다.
const DOMAIN = (import.meta.env.VITE_AUTH_EMAIL_DOMAIN as string | undefined) || 'cheonha-jaengpae.vercel.app';
export const ID_RULE = /^[a-z0-9_]{3,20}$/;
export const normalizeId = (id: string) => id.trim().toLowerCase();
export const idToEmail = (id: string) => `${normalizeId(id)}@${DOMAIN}`;
export const emailToId = (email: string | undefined) => (email ?? '').split('@')[0];

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? '알 수 없는 오류'}`);
}

export function supabaseRemote(c: SupabaseClient, userId: string): Remote {
  return {
    async list() {
      // 본문(data)은 받지 않는다. 지운 슬롯은 data와 meta가 함께 null이다
      const { data, error } = await c.from(TABLE).select('key, at, meta').eq('user_id', userId);
      if (error) fail('클라우드 목록을 읽지 못했다', error);
      return (data ?? []).filter((r) => isSyncKey(r.key)).map((r) => ({ key: r.key, at: Number(r.at), meta: r.meta as Summary | null, deleted: r.meta === null }) as RemoteHead);
    },
    async fetch(key) {
      const { data, error } = await c.from(TABLE).select('key, at, data, meta').eq('user_id', userId).eq('key', key).maybeSingle();
      if (error) fail('클라우드 세이브를 받지 못했다', error);
      return data ? ({ key, at: Number(data.at), data: data.data, meta: data.meta } as RemoteRow) : null;
    },
    async put(row, expect) {
      const body = { user_id: userId, key: row.key, at: row.at, data: row.data, meta: row.meta, updated_at: new Date().toISOString() };
      if (expect === 'force') {
        const { error } = await c.from(TABLE).upsert(body, { onConflict: 'user_id,key' });
        if (error) fail('클라우드에 올리지 못했다', error);
        return true;
      }
      if (expect === null) {
        const { error } = await c.from(TABLE).insert(body);
        if (error?.code === '23505') return false; // 그사이 다른 기기가 먼저 만들었다
        if (error) fail('클라우드에 올리지 못했다', error);
        return true;
      }
      const { data, error } = await c.from(TABLE).update(body).eq('user_id', userId).eq('key', row.key).eq('at', expect).select('key');
      if (error) fail('클라우드에 올리지 못했다', error);
      return (data ?? []).length > 0;
    },
  };
}

-- 천하쟁패 클라우드 세이브: 로그인한 사람마다 슬롯 3개 + 명예의 전당 1개
-- 한 줄 = (사람, 키). 본인 줄만 읽고 쓸 수 있다 (RLS).
create table if not exists public.cj_saves (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  key        text        not null check (key in ('cj-slot-0', 'cj-slot-1', 'cj-slot-2', 'cj-hall')),
  at         bigint      not null,          -- 이 저장이 만들어진 시각(브라우저 ms). 충돌 판단용 판 번호로 쓴다
  data       text        check (data is null or length(data) < 4000000), -- gzip+base64 세이브. null = 지운 슬롯
  meta       jsonb,                         -- 충돌 창에 보여 줄 요약 (이름·경지·날짜)
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.cj_saves enable row level security;

drop policy if exists "cj_saves select own" on public.cj_saves;
drop policy if exists "cj_saves insert own" on public.cj_saves;
drop policy if exists "cj_saves update own" on public.cj_saves;
drop policy if exists "cj_saves delete own" on public.cj_saves;

create policy "cj_saves select own" on public.cj_saves for select to authenticated using ((select auth.uid()) = user_id);
create policy "cj_saves insert own" on public.cj_saves for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "cj_saves update own" on public.cj_saves for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "cj_saves delete own" on public.cj_saves for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.cj_saves from anon;
grant select, insert, update, delete on public.cj_saves to authenticated;

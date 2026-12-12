# 클라우드 세이브 설정 (Supabase + 아이디·비밀번호)

게임 코드는 로그인과 클라우드 저장을 이미 지원한다. 아래 설정을 마치기 전까지는
타이틀에 로그인 칸이 보이지 않고, 지금처럼 이 브라우저(IndexedDB)에만 저장된다.

이 문서는 **로컬 Claude Code에게 그대로 맡길 수 있게** 썼다.
사람 손이 꼭 필요한 단계(대시보드 로그인, Vercel 설정)는 `👤`로 표시했다.

> 비밀 값 규칙
> - 게임에 넣는 값은 **Project URL**과 **Publishable key**(`sb_publishable_...`, 옛 이름 anon key) 둘뿐이다. 둘 다 브라우저에 공개되는 값이고, 본인 줄만 보이게 하는 건 RLS가 맡는다.
> - **secret key / service_role key는 어디에도 넣지 않는다.** 저장소에 커밋하지 않고, Vercel에도 넣지 않는다.

## 가입 방식

- 이메일 없이 **아이디 + 비밀번호**로만 가입한다. 아이디는 영문 소문자·숫자·밑줄 3~20자, 비밀번호는 6자 이상.
- Supabase 계정은 이메일 형식이 필요해서, 게임이 아이디를 `아이디@cheonha-jaengpae.vercel.app` 모양의 가짜 주소로 바꿔 쓴다. 이 주소로는 메일이 가지 않는다(아래 1단계에서 이메일 확인을 끄기 때문).
- 그래서 **비밀번호 찾기는 없다.** 잊으면 그 계정의 클라우드 저장은 되찾을 수 없다(브라우저에 남은 저장은 그대로 쓸 수 있다). 관리자는 대시보드 Authentication → Users에서 그 사용자의 비밀번호를 직접 바꿔 줄 수 있다.
- 비밀번호 자체는 Supabase Auth가 해시로 보관한다. 게임은 비밀번호를 따로 저장하지 않는다.

## 정해진 이름

| 무엇 | 값 |
| --- | --- |
| 테이블 | `public.cj_saves` (SQL: `supabase/migrations/20261212000000_cj_saves.sql`) |
| 환경 변수 (필수) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` |
| 환경 변수 (선택) | `VITE_AUTH_EMAIL_DOMAIN` — 가짜 주소의 도메인. 기본값 `cheonha-jaengpae.vercel.app` |
| 운영 주소 | `https://cheonha-jaengpae.vercel.app` |

## 1. 👤 이메일 확인 끄기 (Supabase 대시보드)

Authentication → Sign In / Providers → **Email**
- **Enable Email provider**: 켬 (아이디·비밀번호 로그인이 이것을 쓴다)
- **Confirm email**: **끔** ← 꼭. 켜 두면 가입해도 로그인되지 않는다(게임이 "Confirm email이 켜져 있다"고 알려 준다)
- Secure email change 등 나머지는 상관없다.

Authentication → Sign In / Providers 위쪽 **Allow new users to sign up**: 켬.

(선택) Authentication → Rate Limits에서 가입 제한이 기본값으로 걸려 있다. 아무나 계정을 많이 만드는 게 걱정되면 Attack Protection의 CAPTCHA를 켤 수 있지만, 그러면 게임 코드도 고쳐야 한다.

## 2. 테이블과 권한(RLS) 만들기

둘 중 하나로 한다.

**A. Supabase CLI (Claude Code가 실행)**

```bash
npx supabase login                               # 👤 브라우저에서 승인
npx supabase link --project-ref <프로젝트 ref>   # 대시보드 주소 /project/<ref> 의 그 값
npx supabase db push                             # supabase/migrations 의 SQL을 적용
```

**B. 대시보드 SQL Editor (👤)**

SQL Editor → New query → `supabase/migrations/20261212000000_cj_saves.sql` 내용을 붙여 넣고 Run.

확인: Table Editor에 `cj_saves`가 있고, `cj_saves`에 RLS가 켜져 있으며 정책 4개(select/insert/update/delete own)가 보이면 된다.

## 3. 환경 변수 넣기

값 찾는 곳: Supabase 대시보드 → Project Settings → **API Keys**(Publishable key)와 **Data API**(Project URL, `https://<ref>.supabase.co`).

### Vercel (운영·미리보기)

👤 Vercel → 프로젝트 `cheonha-jaengpae` → Settings → Environment Variables에 두 개를 **Production, Preview 둘 다** 체크해서 넣는다. 또는 Claude Code가 Vercel CLI로:

```bash
npx vercel link                    # 👤 처음 한 번 로그인
for env in production preview; do
  printf '%s' 'https://<ref>.supabase.co' | npx vercel env add VITE_SUPABASE_URL $env
  printf '%s' 'sb_publishable_...'       | npx vercel env add VITE_SUPABASE_PUBLISHABLE_KEY $env
done
```

`VITE_` 값은 빌드할 때 박히므로, 넣은 뒤에는 **다시 배포**해야 한다 (Deployments → 최신 → Redeploy, 또는 main에 새 커밋).

### 로컬 개발

저장소 루트에 `.env.local`을 만든다 (`.gitignore`가 `.env*`를 막고 있어 커밋되지 않는다).

```
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

## 4. 확인

1. `npm run dev` → 타이틀 슬롯 아래에 **로그인 / 가입** 칸이 보인다 (안 보이면 환경 변수가 안 들어간 것).
2. 아이디·비밀번호를 넣고 **새로 가입** → 칸에 아이디와 "동기화됨"이 보인다.
   - "Email address ... is invalid" 같은 오류가 나면 Supabase가 가짜 주소의 도메인을 거부한 것이다. `VITE_AUTH_EMAIL_DOMAIN`에 다른 도메인(본인이 가진 도메인 권장)을 넣고 다시 빌드한다. **이미 가입한 계정이 있으면 도메인을 바꾸지 않는다**(바꾸면 그 계정으로 로그인할 수 없다).
3. 아무 슬롯이나 플레이하고 저장 → Table Editor의 `cj_saves`에 줄이 생긴다. Authentication → Users에 `아이디@도메인` 사용자가 보인다.
4. 다른 브라우저(또는 시크릿 창)에서 같은 아이디로 로그인 → 같은 슬롯이 보이고 이어서 할 수 있다.
5. 두 브라우저에서 같은 슬롯을 따로 진행한 뒤 타이틀로 오면 **어느 저장을 쓸까** 창이 떠서 고르게 한다.

## 동작 요약 (참고)

- 로그인 안 해도 지금처럼 이 브라우저에만 저장된다. 로그아웃해도 이 브라우저의 저장은 남는다.
- 로그인하면 슬롯 3개와 명예의 전당을 클라우드와 맞춘다. 플레이 중에는 15초에 한 번 꼴로, 그리고 직접 저장·탭 숨김·타이틀로 나가기 때 올린다.
- 한쪽만 바뀌었으면 자동으로 따라가고, 양쪽이 따로 바뀌었으면 묻는다. 고르지 않은 쪽은 사라진다.
- 로그인 전에 이 브라우저에 있던 저장은 처음 로그인할 때 그 계정으로 올라간다(클라우드 쪽이 비어 있으면 그대로, 둘 다 있으면 묻는다).
- 세이브는 gzip으로 압축해서 올린다(약 260KB → 40~55KB).
- 무료 Supabase 프로젝트는 일주일 동안 요청이 없으면 일시 정지된다. 그러면 로그인·동기화가 실패하고(게임은 로컬로 계속 된다) 대시보드에서 Restore를 눌러야 한다.

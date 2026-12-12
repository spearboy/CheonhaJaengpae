# 클라우드 세이브 설정 (Supabase + 구글 로그인)

게임 코드는 로그인과 클라우드 저장을 이미 지원한다. 아래 설정을 마치기 전까지는
로그인 버튼이 보이지 않고, 지금처럼 이 브라우저(IndexedDB)에만 저장된다.

이 문서는 **로컬 Claude Code에게 그대로 맡길 수 있게** 썼다.
사람 손이 꼭 필요한 단계(구글 클라우드 콘솔, 대시보드 로그인)는 `👤`로 표시했다.

> 비밀 값 규칙
> - 게임에 넣는 값은 **Project URL**과 **Publishable key**(`sb_publishable_...`, 옛 이름 anon key) 둘뿐이다. 둘 다 브라우저에 공개되는 값이고, 본인 줄만 보이게 하는 건 RLS가 맡는다.
> - **secret key / service_role key는 어디에도 넣지 않는다.** 저장소에 커밋하지 않고, Vercel에도 넣지 않는다.
> - 구글 OAuth의 Client secret은 Supabase 대시보드에만 넣는다.

## 정해진 이름

| 무엇 | 값 |
| --- | --- |
| 테이블 | `public.cj_saves` (SQL: `supabase/migrations/20261212000000_cj_saves.sql`) |
| 환경 변수 | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` |
| 운영 주소 | `https://cheonha-jaengpae.vercel.app` |
| 미리보기 주소 | `https://cheonha-jaengpae-*-spearboys-projects.vercel.app` |
| 로컬 개발 | `http://localhost:5173` |

## 1. 테이블과 권한(RLS) 만들기

이미 만들어 둔 Supabase 프로젝트에 테이블 하나를 더한다. 둘 중 하나로 한다.

**A. Supabase CLI (Claude Code가 실행)**

```bash
npx supabase login                 # 👤 브라우저에서 승인
npx supabase link --project-ref <프로젝트 ref>   # 대시보드 주소 /project/<ref> 의 그 값
npx supabase db push               # supabase/migrations 의 SQL을 적용
```

**B. 대시보드 SQL Editor (👤)**

Supabase 대시보드 → SQL Editor → New query → `supabase/migrations/20261212000000_cj_saves.sql` 내용을 붙여 넣고 Run.

확인: Table Editor에 `cj_saves`가 있고, Authentication → Policies에서 `cj_saves`에 정책 4개(select/insert/update/delete own)가 보이면 된다.

## 2. 구글 로그인 켜기

### 2-1. 👤 구글 클라우드 콘솔에서 OAuth 클라이언트 만들기

1. https://console.cloud.google.com/ → 프로젝트 선택(없으면 새로 만들기).
2. **Google Auth Platform → Branding**(또는 OAuth 동의 화면): 앱 이름 `천하쟁패`, 지원 이메일 입력. 대상은 **External**.
3. **Data Access**(Scopes): `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`만 둔다.
4. **Clients → Create client** → 유형 **Web application**.
   - Authorized JavaScript origins:
     - `https://cheonha-jaengpae.vercel.app`
     - `http://localhost:5173`
   - Authorized redirect URIs: **Supabase 콜백 주소 하나만** 넣는다.
     `https://<프로젝트 ref>.supabase.co/auth/v1/callback`
     (Supabase 대시보드 → Authentication → Sign In / Providers → Google 화면에 "Callback URL"로 그대로 나온다)
5. 만들어진 **Client ID**와 **Client secret**을 복사한다.
6. 테스트 모드에서는 Audience의 Test users에 넣은 계정만 로그인된다. 다른 사람도 쓰게 하려면 **Publish app**을 누른다(기본 범위만 쓰므로 심사 없이 바로 된다).

### 2-2. 👤 Supabase에 구글 공급자 넣기

Authentication → Sign In / Providers → **Google** → Enable → Client ID, Client secret 붙여 넣기 → Save.

### 2-3. 돌아올 주소 허용 (Supabase)

Authentication → **URL Configuration**

- Site URL: `https://cheonha-jaengpae.vercel.app`
- Redirect URLs에 추가:
  - `https://cheonha-jaengpae.vercel.app/**`
  - `https://cheonha-jaengpae-*-spearboys-projects.vercel.app/**` (PR 미리보기)
  - `http://localhost:5173/**`

여기에 없는 주소로는 로그인 뒤 돌아오지 않고 Site URL로 간다.

## 3. 환경 변수 넣기

값 찾는 곳: Supabase 대시보드 → Project Settings → **API Keys**(Publishable key)와 **Data API**(Project URL).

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

1. `npm run dev` → 타이틀 화면 아래에 **구글로 로그인** 버튼이 보인다 (안 보이면 환경 변수가 안 들어간 것).
2. 로그인 → 구글 계정 고르기 → 게임으로 돌아와 계정 이름과 "동기화됨"이 보인다.
3. 아무 슬롯이나 플레이하고 저장 → Supabase Table Editor의 `cj_saves`에 줄이 생긴다.
4. 다른 브라우저(또는 시크릿 창)에서 같은 계정으로 로그인 → 같은 슬롯이 보이고 이어서 할 수 있다.
5. 두 브라우저에서 같은 슬롯을 따로 진행한 뒤 타이틀로 오면 **세이브 충돌** 창이 떠서 어느 쪽을 쓸지 묻는다.

## 동작 요약 (참고)

- 로그인 안 해도 지금처럼 이 브라우저에만 저장된다. 로그아웃해도 이 브라우저의 저장은 남는다.
- 로그인하면 슬롯 3개와 명예의 전당을 클라우드와 맞춘다. 플레이 중에는 15초에 한 번 꼴로, 그리고 직접 저장·탭 닫기·타이틀로 나가기 때 올린다.
- 한쪽만 바뀌었으면 자동으로 따라가고, 양쪽이 따로 바뀌었으면 묻는다. 고르지 않은 쪽은 사라진다.
- 무료 Supabase 프로젝트는 일주일 동안 요청이 없으면 일시 정지된다. 그러면 로그인·동기화가 실패하고(게임은 로컬로 계속 된다) 대시보드에서 Restore를 눌러야 한다.

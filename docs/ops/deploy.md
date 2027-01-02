# 운영 절차 — 배포 준비 · 배포 · 되돌리기

근거: 스펙 [27](../spec/27-deploy-path.md), D-070-1, DC-22, 이슈 #153. 누가: **우영**. AI는 이 절차를 대신하지 않는다(훅이 막는다).

## 1. 준비 — 계정 → 시험 → 운영

번호 순서대로 한다. 시험 배포가 한 번 성공한 뒤에 운영(1-3)을 시작한다. 여기에는 비밀값의 **이름만** 적는다. 값·토큰·Hook 주소를 저장소·이슈·PR·채팅에 붙이지 않는다.

### 1-1. 새 Cloudflare 계정 (운영용, 2027-01-02 우영 결정)

1. 운영용 Cloudflare 계정을 **새로** 만들고 2단계 인증을 켠다. 지금 계정(`miru-staging`이 있는 곳)은 시험용으로 그대로 쓴다.
2. 새 계정의 `workers.dev` 이름을 정한다. 배포 검사는 이 이름이 시험과 같으면 같은 계정으로 보고 운영을 멈춘다.

왜 나누나: 시험 배포에는 승인이 없다. 같은 계정이면 시험 토큰으로 운영 Worker·D1을 바꿀 수 있다(스펙 27 정한 것 5).

### 1-2. 시험 (`staging`)

1. **Cloudflare(시험 계정)**: Worker `miru-backend-staging`이 없으면 대시보드에서 빈 Worker로 만든다. 배포 도구는 없는 Worker에 비밀값을 넣을 수 없어 이것이 먼저다. D1 `miru-staging`은 이미 있다.
2. **그 Worker의 Secrets**: `GOOGLE_CLIENT_ID` · `GOOGLE_CLIENT_SECRET` · `SIGNUP_COOKIE_SECRET` · `TESTER_EMAIL_SHA256` · `TEXT_KEY_V1` · `MIRU_DEMO_SECRET`. 글 열쇠는 사본 두 곳을 먼저 대조한다(D-073-4). 테스터 목록 만드는 법은 [remove-tester](remove-tester.md) 1번.
3. **Cloudflare API 토큰**: 권한은 Workers Scripts 편집 + D1 편집만. Account Resources는 **시험 계정 하나만** 고른다(All accounts 금지 — 배포 검사는 토큰의 범위까지 못 본다).
4. **Google 콘솔**: 되돌아올 주소 `https://miru-client.vercel.app/api/v2/auth/google/callback`.
5. **Vercel**: 지금 프로젝트(`miru-client`)를 저장소에 잇는다. Root Directory `apps/client`, Production Branch `dev`, 시스템 환경 변수 노출 켬. Deploy Hook을 만든다(브랜치 `dev`).
6. **GitHub → Settings → Environments → `staging`**: Deployment branches는 Selected → `dev` 하나. 비밀값 `CLOUDFLARE_API_TOKEN` · `CLOUDFLARE_ACCOUNT_ID` · `VERCEL_DEPLOY_HOOK_URL`.
7. **GitHub → Variables**: 저장소 변수 `DEPLOY_STG` = `on`.
8. **dev로 PR**: `apps/client/vercel.json`의 `miru-backend-staging.workers.invalid`를 진짜 Worker 주소로 바꾼다. 합치면 첫 시험 배포가 돈다.
9. 첫 배포는 열쇠 확인값에서 한 번 멈춘다. 2절을 하고 다시 돌려 끝까지 초록인지 본다.

### 1-3. 운영 (`production`)

시작하기 전에: 시험 배포 성공, #151 합쳐짐(아니면 배포 검사가 멈춘다).

1. **Cloudflare(새 계정)**: D1 `miru-prod`를 만들고 번호를 적어 둔다. Worker `miru-backend-production`을 빈 Worker로 만든다.
2. **Vercel**: 운영용 프로젝트를 **새로** 만든다. Root Directory `apps/client`, Production Branch `main`, 시스템 환경 변수 노출 켬. Deploy Hook을 만든다(브랜치 `main`). 화면 주소를 적어 둔다.
3. **Google 콘솔**: 운영용 클라이언트를 따로 만든다. 되돌아올 주소는 `https://<운영 화면 주소>/api/v2/auth/google/callback`.
4. **Worker의 Secrets**: `GOOGLE_CLIENT_ID` · `GOOGLE_CLIENT_SECRET` · `SIGNUP_COOKIE_SECRET` · `TESTER_EMAIL_SHA256` · `TEXT_KEY_V1`. 시험과 **다른 값**이다(테스터 목록은 같아도 된다). 글 열쇠는 사본 두 곳을 먼저 대조한다.
5. **Cloudflare API 토큰**: 새 계정에서 따로 만든다. 권한은 시험과 같고 **새 계정 하나만** 고른다.
6. **GitHub → Settings → Environments → `production`**: Deployment branches는 `main` 하나, Required reviewers에 우영, 관리자 우회 허용은 끈다. Prevent self-review는 **켜지 않는다**(혼자라 아무도 승인할 수 없다). 비밀값 `CLOUDFLARE_API_TOKEN` · `CLOUDFLARE_ACCOUNT_ID` · `VERCEL_DEPLOY_HOOK_URL`.
7. **dev로 PR**: `apps/backend/wrangler.jsonc`의 `SET-ME`(D1 번호)와 `miru-production.invalid`(화면 주소), `apps/client/vercel.json`의 운영 줄(화면 주소·Worker 주소)을 진짜 값으로 바꾼다. `AI_MODE`는 `off` 그대로 둔다.
8. dev → main PR을 합치고 승인한다(3절). 첫 배포는 시험처럼 열쇠 확인값에서 한 번 멈춘다(2절).

## 2. 열쇠 확인값 줄 (환경마다 한 번)

첫 배포는 표를 만든 뒤 "열쇠 확인값 줄이 없다"에서 **멈추는 것이 정상**이다.

1. 비밀번호 관리자에서 그 환경의 `TEXT_KEY_V1`을 복사하고 `pbpaste | node scripts/deploy/make-canary.mjs`를 돌린다. 끝나면 클립보드를 비운다.
2. 나온 `INSERT …` 한 줄을 Cloudflare 대시보드의 그 D1 콘솔에 붙여 넣는다(잠긴 글만 들어 있다).
3. Actions에서 멈춘 실행을 다시 돌린다.

## 3. 배포

- **시험**: dev에 합치면 저절로 돈다.
- **운영**: dev → main PR을 합치면 시험(테스트)이 먼저 돌고, 승인을 묻는다. 내가 방금 합친 것인지 보고 승인한다. **모르는 승인 요청은 거절한다.**
- 승인을 기다리는 사이 main에 또 합쳤으면 옛 실행을 거절하고 새 실행을 승인한다.
- 순서는 늘 DB 더하기 → 서버 → 화면이다. 옛 화면이 열린 채 서버가 바뀌므로 서버는 옛 형식도 받아야 한다(DC-22 더하기만).
- 마지막 "Check the screen"의 경고 `Sec-Fetch-Site`를 시험에서 한 번 본다(PR #190 남은 일). 직접 보려면 시험 화면 주소로 로그인한 뒤 다른 사이트에 둔 `/api/v2/auth/google` 링크를 눌러 보고, 뒤로 와서 로그인이 그대로인지 본다.
- "화면이 아직 … 아니다(지금 local)"이면 Vercel 프로젝트 설정에서 시스템 환경 변수 노출(Automatically expose System Environment Variables)을 켠다.
- 다른 커밋 번호로 끝나면 Hook이 화면을 만들지 못한 것이다. Vercel의 Deployments에 그 커밋이 있는지 본다. `git.deploymentEnabled: false`가 Hook까지 막는지는 Vercel 문서에 없어 시험 환경에서 처음 확인한다.

## 4. 깨졌을 때 — 화면부터 되돌린다

1. **화면**: Vercel 대시보드에서 앞 배포로 되돌린다(Instant Rollback).
2. **서버**: 새 DB와 맞는 판만 되돌린다. Cloudflare 대시보드 → Worker → Deployments에서 앞 판을 고른다. DB는 더하기만 했으므로 바로 앞 판은 맞는다.
3. main에 되돌리는 PR을 합쳐 저장소와 운영을 맞춘다. **마이그레이션 파일은 되돌리지 않는다**(이미 적용됐다, DC-22). 합치기 전에 Vercel에서 되돌리기를 푼다 — 되돌린 상태에서는 새 배포가 운영 주소에 붙지 않을 수 있다(확인 못 함, 시험에서 한 번 연습한다).
4. **DB 전체를 과거로 되돌리지 않는다**(Time Travel 안 씀): 지운 글이 살아나고 새 글이 사라진다.

**"줄이 줄어든 표"로 멈췄을 때**: 마이그레이션은 이미 적용됐고 서버는 아직 옛 판이다. 다시 돌리면 비교가 그냥 통과하므로 먼저 원인을 본다. 학생이 그 몇 초 사이에 직접 지웠을 수도 있다(대화 정리·탈퇴·청소). 마이그레이션 파일이 지운 것이면 서비스를 닫고 알린 뒤, **시험 D1에서 검증한 수정 SQL**만 적용한다.

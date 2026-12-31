# 진행 기록 (세션 인계)

> 새 기록은 **맨 위**에 더한다. 세션을 시작하면 위 2~3개만 읽는다.
> 형식:
>
> ```
> ## YYYY-MM-DD · #이슈 · 한 줄 요약
> - 한 것:
> - 상태: (PR #, 테스트 통과 여부)
> - 다음:
> - 발견: (범위 밖에서 본 것 — 손대지 않음)
> - 물을 것:
> ```

## 2026-12-31 · #104 · 공통 껍데기(헤더·메뉴 창·푸터·본문 폭·단계 표시)

- 한 것: D-076 이후 첫 구현 스펙 `docs/spec/01-app-shell.md`(AC 18개). `lib/nav.ts`(메뉴·푸터·단계 순서 한 곳), `AppShell`/`AppShellView`/`GuestShell`/`Page`/`Steps`/`ComingSoon`, 모바일 메뉴 창(Radix Dialog), 빈 자리 페이지 7개, `/`·`/login`을 껍데기에. 화면 주소·푸터 링크·PC 40px는 우영 결정.
- 상태: PR (feat/104-app-shell → dev), 🟡. 검증 통과. 스토리 테스트 6개는 `pnpm test`에 안 들어 있어 따로 돌림(`vitest --project storybook`).
- 다음: 순서표 #157.
- 발견: `screen-check`의 44px 검사가 폭을 구분하지 않아 PC 40px(키트)도 걸림 — 시안도 15개 걸림. 768 미만만 44를 보게 고치는 하네스 이슈 필요. / `pnpm test`가 스토리북 테스트(play)를 돌리지 않음 — CI에 넣을지. / 이슈 #103은 PR #161로 합쳐졌지만 base가 dev라 자동으로 닫히지 않음. / 로그인 상태 저장(`.harness/auth.json`)을 만드는 길이 없어 로그인 화면은 스토리북으로만 찍을 수 있음.
- 물을 것: 꾸러미 3개(/about 껍데기, PC 44 범위, 로그인 전 [문의 메일]).

## 2026-12-31 · 하네스 v2 · 토비 방식(spec·adr·plan·domain)으로 맞추기

- 한 것: 문서 폴더를 `docs/spec · domain · adr · plan · review` + `writing-guide.md`로. D-076 초안(구현 스펙만 저장소로). `harness:check testids`(새 테스트 이름은 규칙 번호로 시작, 옛 72개는 줄어들기만 하는 목록). `miru-task`에 스펙 먼저·빨간불 이유·한 단계씩·넣어 본 결함·이해 확인 3문제. AGENTS 보고 규칙 4줄. 불변조건 13줄을 반드시/절대 말투로. `/miru-reflect` 회고 스킬. 작업 일지(journal)는 우영 결정으로 뺌.
- 상태: PR 두 개(구조 → 동작), 🔴. 검증 통과.
- 다음: 우영이 D-076을 정하면 #104부터 그 이슈에 필요한 스펙만 `docs/spec/`으로 옮기고, 그 기능의 테스트부터 번호를 붙인다.
- 정함(2026-12-31 우영, 추천대로): D-076 결정 / I5를 "성공한 AI 답이 있으면 다시 부르지 않는다"로 / 이해 확인 3문제 시작, 이슈 5개 뒤 다시 봄.
- 물을 것: `docs/domain/invariants.md` 맨 아래 질문 2~5(추천 있음) / 설계 원본(`.design/`)의 I5·D-075 문장에도 이 결정을 적을지(AI는 원본을 못 고침).
- 발견: `logout.test.ts:99` `쿠키가 없으면 401`은 상태 코드만 본다(이유 확인 없음) — 그 기능을 고칠 때.

## 2026-12-29 · #153 일부 · 보안 CI와 시험 서버

- 한 것 — 액션 고정, 설치 스크립트 차단, 변경 커밋 비밀값과 새 의존성 검사, 시험 서버 상태 확인 전용 설정과 테스트.
- 상태 — feat/153-security-ci → dev. 시험 배포는 DB와 로그인 없는 별도 진입점을 쓴다.
- 다음 — #153의 운영 승인·토큰, 화면 연결, 마이그레이션과 정식 배포 경로는 별도 작업이다. 기본 구성은 로컬 DB용이므로 운영에 배포하지 않는다.

## 2026-12-28 · #103 · 디자인 토큰을 화면 코드로

- 한 것: `app/tokens.css`(설계 tokens.css와 같은 값 — 시험), shadcn 변수를 MIRU 토큰에 연결, Tailwind 이름(text-fs-15·text-fg-3·rounded-card…), Geist·next-themes·`.dark` 뺌, 버튼 크기(PC 40·작은 32·큰 48, 모바일 44)·변형, 입력 #868b97, 움직임 줄이기 0, 손글씨 "MIRU Hand"(나눔손글씨 펜 서브셋 12KB, OFL), Storybook 토큰 견본.
- 상태: PR (feat/103-tokens → dev), 검증 전부 통과
- 다음: 순서표 #157 (#104 껍데기가 이제 열림)
- 발견: 이슈 #103 발췌 댓글에 키트 0~4절이 빠져 있었음 → 보충 댓글 올림. 다른 이슈 발췌에도 "N~M절" 범위 힌트가 빠진 곳이 있을 수 있음. Button에 loading(돌기 + aria-busy) 상태가 아직 없음 — 첫 저장 버튼 화면(SC-07)에서. 키트 1-2 경고 글자(#6b4600·#7a5600)와 tokens.css `--c-warning`(#8a5a00)이 다름 — 배너 만들 때(우영에게 물음).
- 물을 것: 설계 원본 tokens.css에 `--c-input-line: #868b97` 한 줄 더하기(우영), 경고 글자 색 어느 값인지

## 2026-12-28 · #102 · 화면을 정적 내보내기로

- 한 것: `next build`는 언제나 `out/` 정적 파일(개발 서버에서만 export 끔 — rewrites 때문), cacheComponents·partialPrefetching 끔, 로그인 오류 문구를 브라우저에서 읽음, `apps/client/vercel.json`(rewrite 자리 `workers.invalid` + IF-05 CSP + no-store), 빌드 뒤 `static-build-check`(Next가 실제로 쓴 output 확인), `harness:check static`(Route Handler·proxy·middleware·'use server'·자리 표시 주소), 시험 7개.
- 상태: PR (feat/102-static-export → dev), 검증 전부 통과
- 다음: 순서표 #157 (#103 · #105 · #106 · #108 · #117)
- 발견: `apps/client/components/ui/chart.tsx`의 `dangerouslySetInnerHTML`(shadcn 스타일 주입)이 IF-05 "0건" 규칙과 부딪힘 — 차트를 쓸 때(그래프 이슈) 다시 본다. `app/layout.tsx`가 아직 `lang="en"`·제목 "Create Next App" — 껍데기 이슈(#104)에서.
- 물을 것: Vercel 프로젝트 Root Directory가 `apps/client`인지(아니면 vercel.json이 무시됨), 지금 PR 미리보기 배포가 켜져 있는지.

## 2026-12-28 · 하네스 후속 2 · 우영 결정 반영 + 이슈 보강

- 한 것: 우영 결정 4개 반영 — ① 노트북 Cloudflare 로그인 없음 확인(`wrangler whoami` = 로그인 안 됨) ② AI는 어느 등급이든 PR을 합치지 않음: 훅이 PR 합치기·API 합치기·브랜치 보호 변경을 막음(시험 5개) + GitHub 브랜치 보호(main·dev: PR 필수·CI validate 필수·force push·삭제 금지·관리자도 적용) ③ 저장소 파일 이름 `<기능>.repo.ts` 고정(architecture.md + harness:check naming) ④ 시안 속 이름은 그대로. 비밀값 검사가 yml도 보게.
- 이슈 16개 보강(설계 문서 전체에서 구현에 필요한 지식): 쓰기 검사 순서 403→415→401→404, 오류에도 no-store, AAD = 주인·표·줄 UUID(이슈가 "주인·줄"로 잘못 적었던 것 고침), 허용 목록은 `email` 범위·`email_verified`·정규화 해시, 15분 로그아웃의 탭 공유·pageshow·늦은 응답 버리기, 202/409 동시 전송, batch 0줄 문제와 batch_token, 한도 예약 순서와 되돌리기, 비상 스위치 중 정리·저장 열어 둠, 배포 순서·되돌리기·수정 SQL 복구, 지우기 안내(7일·30일).
- 상태: PR #159에 더함
- 물을 것: 없음 — 이슈에서 정할 것 6개도 우영이 추천대로 정함(docs/adr/README.md 맨 아래 "구현 전에 정한 것", 이슈 본문 "✅ 정한 것").

## 2026-12-28 · 하네스 후속 · 다른 컴퓨터에서도 일하기 + 리뷰 반영

- 한 것: 이슈 55개에 "📎 설계 원본 발췌" 댓글(그 이슈가 읽을 원본 절을 그대로). AGENTS.md·miru-task·세션 시작 훅이 `.design/` 대신 발췌 댓글을 먼저 읽게. 독립 리뷰(#158 사후)가 찾은 훅 우회 22가지를 막고 시험으로 고정. pr-risk 빈틈·오탐을 고치고 시험 16개.
- 상태: PR (chore/harness-followup → dev)
- 다음: 순서표 #157
- 물을 것: (위 "후속 2"에서 모두 답 받음)

## 2026-12-28 · 하네스 구축

- 한 것: AGENTS.md/CLAUDE.md(지도), docs/(핵심 믿음·불변조건·아키텍처·결정·디자인 시스템·작업 흐름), docs/design/(시안 HTML·상태별 캡처 79장·원래 프로토타입·토큰), .claude/(스킬 miru-task·miru-screen, 에이전트 invariant-reviewer·screen-evaluator, 훅 5개), 경계 lint 규칙, harness:check·harness:screen·harness:test.
- GitHub: 옛 이슈 88개 삭제(백업: 우영 바탕화면 `miru-v2_옛이슈_백업_20261228.json`). 설계 기준 새 이슈 55개 #102~#156(마일스톤 M0~M7, 라벨), 순서표 #157(고정).
- 상태: 로그인(PR #95~#101)은 `dev`에 있음 — 설계와 다른 곳만 M1 이슈(#109~#116)로.
- 다음: 순서표 #157. 바로 시작 가능: #102 · #103 · #105 · #106 · #108 · #117 (우영: #151 · #156).
- 로컬 메모: 이 노트북 셸에 `pnpm`이 PATH에 없어 `corepack pnpm`으로 돌림. 하네스 훅은 `node_modules/.bin`을 직접 써서 상관없음.
- 발견:
  - 기존 `users`·`login_sessions`는 시각을 초(`mode: 'timestamp'`)로 저장 — 설계는 epoch 밀리초(DC-32). 테이블 맞추기 이슈에서 다룸.
  - 로그아웃 경로가 `/api/v2/logout` — 설계는 `/api/v2/auth/logout`(API-03). 로그인 맞추기 이슈에서 다룸.
  - 화면은 shadcn 기본 테마 — MIRU 토큰으로 바꿔야 함.
  - `next.config.ts`에 `cacheComponents` — 정적 내보내기(D-070-2)와 맞는지 확인 필요.
- 물을 것: 없음

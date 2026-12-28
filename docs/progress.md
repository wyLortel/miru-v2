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

## 2026-12-28 · 하네스 후속 · 다른 컴퓨터에서도 일하기 + 리뷰 반영

- 한 것: 이슈 55개에 "📎 설계 원본 발췌" 댓글(그 이슈가 읽을 원본 절을 그대로). AGENTS.md·miru-task·세션 시작 훅이 `.design/` 대신 발췌 댓글을 먼저 읽게. 독립 리뷰(#158 사후)가 찾은 훅 우회 22가지를 막고 시험으로 고정. pr-risk 빈틈·오탐을 고치고 시험 16개.
- 상태: PR (chore/harness-followup → dev)
- 다음: 순서표 #157
- 물을 것: 노트북 Cloudflare 로그인 유지 여부, AI가 PR을 합쳐도 되는지, repo 파일 이름 `*.repo.ts` 고정, 디자인 시안 속 이름 공개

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

# #111 로그아웃을 설계에 맞추기: /auth/logout · 모든 기기 로그아웃 · 세션 쿠키 (API-03·04)

누가 주도하나: 🔴 로그인·세션 — 계획은 우영 확인 뒤 진행, 구현은 AI, PR 전 우영 확인.

## 왜 (D/BR/DC 번호와 한 줄씩)

- API-03·BR-113 — 원본 경로 `/auth/logout`으로 옮긴다(운영 전, 2027-01-01 우영 결정 — 스펙 02의 "지금 코드 경로"를 이 이슈에서 바꿈). 옛 `/logout`은 목록 밖 404.
- API-03 응답 칸·모듈2 S3 — 로그아웃 204에도 `Clear-Site-Data`를 붙인다(지금은 401에만 있음).
- D-039-4·API-04 — `POST /auth/logout-all` 하나: 내 세션 모두에 `revoked_at`. 기기 목록 없음(D-045-6).
- BR-104 — 이 기기 로그아웃은 그대로 이 기기만(기존 시험 유지).
- BR-110 — 모든 기기 끊기도 쓰기 → `requireSession` + `requireCsrf`. 남이 시키면 학생이 모든 곳에서 튕긴다.
- D-041 — 세션 쿠키에서 `maxAge`를 뺀다. 7일·2시간은 DB 만료가 본다.
- D-045-6 — 401은 지금처럼 세션 쿠키를 가져온 요청에만 `Clear-Site-Data`.
- DC-04 — DB 세션이라 끊기가 즉시 된다. 줄을 지우지 않고 끊은 시각만 찍는다.

## 범위 / 범위 밖

- 범위: `auth/logout.ts`(logout-all 더함), `auth/session.ts`(`revokeAllSessions`, `maxAge` 뺌), `create-app.ts`(경로), `test/api-list.ts`·스펙 02 표, 화면의 로그아웃 호출 경로 2곳(`auth-gate.tsx`, `lib/consent.ts`)과 그 시험, 경로를 쓰는 기존 시험(server-skeleton·signup-consent·logout), 주석 속 경로 예.
- 범위 밖: SC-13 버튼(#116), SC-02 화면, 기기 목록.

## 건드리는 불변조건

I6 — 진짜 D1에서 세션 줄을 본다.

## 테스트 이름 (AC와 1:1)

`apps/backend/test/logout-all.test.ts` (AC-11.8만 `signup-consent.test.ts` — 콜백·가입 동의 도우미가 거기 있다)

- [AC-11.1] 이 기기 로그아웃은 /auth/logout이고 옛 /logout은 404다
- [AC-11.2] 이 기기 로그아웃 204는 쿠키와 사이트 저장소를 지우게 하고 다른 기기는 그대로다
- [AC-11.3] 모든 기기 로그아웃 뒤 다른 기기의 세션도 401이다
- [AC-11.4] 모든 기기 로그아웃 응답은 204이고 쿠키와 사이트 저장소를 지우게 한다
- [AC-11.5] 모든 기기 로그아웃은 다른 학생의 세션을 끊지 않는다
- [AC-11.6] 세션이 없거나 이미 모두 끊었으면 모든 기기 로그아웃은 401이다
- [AC-11.7] 위조 방지 값이 없거나 다른 출처면 403이고 어떤 세션도 끊기지 않는다
- [AC-11.8] 로그인 쿠키에 Max-Age·Expires가 없다 (콜백·가입 동의 둘 다)

## 단계

1. [x] 스펙 11 + 계획 — 검증: 우영 확인
2. [x] 시험 먼저 → 빨간 이유 기록 — 검증: 새 시험이 빨강, 이유 한 줄씩
3. [x] 서버: 경로 옮기기 + logout-all + Clear-Site-Data + maxAge 뺌 — 검증: 새 시험·기존 logout/server-skeleton/signup-consent 초록, 경로 목록 시험 초록
4. [x] 화면: 호출 경로 2곳 + 시험 — 검증: client 시험 초록
5. [x] 전체 검증 → pr-risk → invariant-reviewer(opus) → 넣어 본 결함 → PR

## 물을 것

- 없음(경로는 2027-01-01 우영이 정함: 원본대로 `/auth/` 아래).

## 결정 기록

- (2027-01-01 우영) #111은 PR 없이 닫혀 있었음 → 다시 열고 #116보다 먼저. 경로는 원본대로 `/auth/logout`·`/auth/logout-all`.
- 빨간 이유(구현 전): 새 시험 AC-11.1 `404 대신 204`(옛 경로가 아직 살아 있음), AC-11.2~11.7 `204/401/403 대신 404`(경로 없음), AC-11.8 세션 쿠키에 `Max-Age`가 붙음. 경로 목록 시험은 `POST /api/v2/logout`이 목록 밖이라 빨강. AC-11.7 중 "Origin 없음"·"다른 사이트 Origin" 두 줄은 바깥 originCheck가 어느 POST든 막아 처음부터 초록 — 퇴행 막기용으로 둔다.
- 기존 시험(logout·signup-consent·server-skeleton)은 경로 글자만 바꿈, 단언은 그대로. 옛 이름 시험은 baseline에 그대로 있다(it 제목은 안 바꿈).
- 가입 대기 쿠키만 있는 로그아웃(SC-03 나가기)에도 204라서 `Clear-Site-Data`를 붙였다(API-03 응답 칸은 204를 가르지 않음).
- 넣어 본 결함(커밋 뒤, 모두 빨강 → 되돌림): ① revokeAllSessions 주인 조건 뺌 → 11.5 ② logout-all이 이 기기만 끊음 → 11.3·11.6 ③ requireCsrf 뺌 → 11.7(세 줄) ④ logout-all Clear-Site-Data 뺌 → 11.4 ⑤ 가입 대기만 204의 Clear-Site-Data 뺌 → 04 AC-4.1 ⑥ 세션 로그아웃 Clear-Site-Data 뺌 → 11.2 ⑦ maxAge 되살림 → 11.8 ⑧ 옛 `/logout` 되살림 → 11.1·경로 목록.
- invariant-reviewer(Opus 5.5) 상 0·중 2·하 3, 사람에게 넘길 것 없음:
  - [1] 중 가입 대기만 204의 Clear-Site-Data 시험 없음 → 고침: 04 AC-4.1에 단언 한 줄(결함 ⑤로 확인).
  - [2] 중 넣어 본 결함 기록 없음 → 고침: 위 8개. `isNull(revokedAt)`를 뺀 경우(이미 끊긴 줄의 시각을 덮음)는 해가 작아 시험 안 더함.
  - [3] 하 "204에는 Clear-Site-Data 없음" 전제의 글(idle.ts 주석, 스펙 09 정한 것 1) → 고침.
  - [4] 하 401·403 시험이 상태만 봄 → 고침: 오류 코드까지.
  - [5] 하 BR-110 순서 시험에 logout-all 없음 → 고침: 403 줄·415 줄에 경로 더함.

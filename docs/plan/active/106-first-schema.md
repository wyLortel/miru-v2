# #106 1차 표 전체 만들기와 DB가 거절해야 하는 것 시험

누가 주도하나: 🔴 단계마다 우영 확인 (DB 변경·로그인) — 결정 4개는 2027-01-01 우영이 정함(스펙 03 "정한 것")

## 왜 (D/BR/DC 번호와 한 줄씩)

- DC-22 — 막는 것이 DB 규칙이라 → 시험은 vitest-pool-workers의 진짜 로컬 D1에서, 거절 이유(CHECK·FOREIGN KEY·UNIQUE·STRICT)까지 본다.
- 05 14-0 M2·M3 — D1은 외래 키를 못 끈다 → `users` 다시 만들기는 자식 표가 없는 `0002_users_align.sql` 한 번뿐, 그 뒤 부모 표 DROP은 harness가 막는다.
- DC-32 — 시각은 epoch ms → 모든 `*_at` INTEGER + `>= 1600000000000` CHECK, Drizzle `timestamp_ms`.
- D-074 — 동의해야 학생 줄이 생긴다 → `ai_consent_version`·`ai_consent_at` NOT NULL, 콜백은 처음 온 계정을 만들지 않는다(#109 전까지).
- D-045-1 — 이메일 저장 안 함 → `email CHECK (email IS NULL)`.
- DC-33·DC-37 — 줄 번호는 앱 UUID v4, 묶음 표시는 `batch_token` → 14절 CHECK 그대로.
- DC-08 — 진짜 삭제 → `users` 한 줄 지우기가 CASCADE로 모든 표 0줄.

## 범위 / 범위 밖

- 범위: 마이그레이션 `0002_users_align.sql`·`0003_first_tables.sql`, `schema.ts`, session·google 콜백의 시각 단위·처음 계정 막기, 기존 시험을 새 칸에 맞춤, harness M3 검사, 스펙 03.
- 범위 밖: 표를 쓰는 서비스 코드, 가입 동의 흐름(#109), 설계 원본(`.design/`) 고치기(우영).

## 건드리는 불변조건

I1 · I2 · I3 · I4 · I5 · I6 · I8 · I13

## 테스트 이름 (먼저 씀, AC와 1:1)

`test/schema.test.ts`

- [AC-1.1] 마이그레이션을 적용하면 1차 표 16개가 모두 STRICT로 있다
- [AC-1.2] schema.ts의 표와 칸 이름·타입·NOT NULL이 진짜 D1과 같다
- [AC-1.3] 처음 settings는 꺼진 스위치 한 줄이고 ops_heartbeat는 세 줄이다
- [AC-2.1] 학생 글 칸에 평문을 넣으면 DB가 거절한다
- [AC-2.2] 패딩·표준 base64·40자 암호문은 거절하고 41자는 받는다
- [AC-2.3] 다른 대화의 학생 말을 가리키는 AI 답은 DB가 거절한다
- [AC-2.4] 부모 대화와 주인이 다른 말은 DB가 거절한다
- [AC-2.5] 같은 대화에 같은 전송 번호로 학생 말을 두 번 넣으면 DB가 거절한다
- [AC-2.6] 같은 학생 말에 AI 답을 두 개 넣으면 DB가 거절한다
- [AC-2.7] 시각 칸에 초 단위 값이나 ISO 글자를 넣으면 DB가 거절한다
- [AC-2.8] 탐색 대화에 되묻기 대상을 넣으면 DB가 거절한다
- [AC-2.9] settings에 두 번째 줄을 넣으면 DB가 거절한다
- [AC-2.10] 다른 학생의 문장을 되묻기 대상으로 삼으면 DB가 거절한다
- [AC-2.11] 전송 번호 칸에 아무 글이나 대문자 UUID를 넣으면 DB가 거절한다
- [AC-2.12] turn_kind에 띄어쓰기·대문자 값을 넣으면 DB가 거절한다
- [AC-2.13] 새 학생 줄에 이메일을 넣으면 DB가 거절한다
- [AC-2.14] 같은 학생·문항에 대화를 두 개 넣으면 DB가 거절한다
- [AC-2.15] 같은 학생·문항에 답변을 두 개 넣으면 DB가 거절한다
- [AC-2.16] 동의 판·시각 없이 학생 줄을 넣으면 DB가 거절한다
- [AC-2.17] 대화·답변 표에는 상태 칸이 없다
- [AC-3.1] 학생을 지우면 그 학생의 모든 표 줄이 0개가 된다
- [AC-3.2] 대화를 지우면 말과 칸 상태는 0개이고 칸 초안은 글이 남고 출처만 빈다
- [AC-3.3] 답변 문장을 지우면 그 문장을 되묻던 대화와 말이 0개가 된다

`test/auth-callback.test.ts`

- [AC-4.1] 처음 온 계정은 학생 줄과 세션 없이 signup_not_ready로 돌려보낸다
- [AC-1.5] 로그인하면 세션 시각이 epoch 밀리초로 저장된다

`scripts/harness/test/` (M3)

- 부모 표 DROP TABLE이 있는 새 마이그레이션이면 harness:check가 실패한다 / 0002_users_align은 예외

## 단계

1. [x] 스펙 03 + 계획 — 검증: 우영 확인(결정 4개는 받음)
2. [x] 시험 먼저 `schema.test.ts`·콜백 시험 → 돌려 빨간 이유 기록 — 검증: 표가 없어서 실패
3. [x] `0002_users_align.sql`(login_sessions·users 비우고 다시 만듦) + `0003_first_tables.sql`(14절) — 검증: `pnpm db:migrate` 로컬 적용, `db:status`
4. [x] `schema.ts` 16표, users·sessions `timestamp_ms` — 검증: AC-1.2
5. [x] google 콜백 처음 계정 막기 + 기존 시험·도우미를 동의 칸에 맞춤 — 검증: auth 시험 초록
6. [x] harness M3 검사 + 시험 — 검증: `pnpm harness:test`
7. [ ] 전체 검증 → pr-risk → invariant-reviewer(opus) → 넣어 본 결함 → PR

## 물을 것

- (정함) 결정 4개 — 스펙 03 "정한 것".

## 결정 기록

- 2027-01-01 파일을 둘로 나눔(0002 맞추기 / 0003 새 표): M3 예외를 "파일 하나"로 좁게 두려고. 설계의 `0000_users_align`·`0001_init`과 같은 나눔, 번호만 기존 0000·0001 뒤로.
- 2027-01-01 새 표의 시각 칸은 Drizzle에서 `number`(epoch ms, `readNow()`와 같은 단위), users·login_sessions는 기존 코드가 `Date`를 써서 `timestamp_ms`. 버린 대안: 전부 Date — 서비스 코드의 `cutoffFor(now)`가 숫자 계산이라.
- 2027-01-01 처음 빨간불(구현 전): schema.test 22개 모두 실패 — `no such table: settings`·`table users has no column named ai_consent_version`·`users strict 0`·AC-2.16은 동의 없는 줄이 **들어감**. 기대한 이유와 같음.
- 2027-01-01 우영 지적: 일치 시험이 칸 이름만 보면 어긋남을 놓친다 → AC-1.2를 이름·타입·NOT NULL 비교로 강화. "기존 마이그레이션 고치지 않기"는 글 대신 `harness:check migrations`가 dev와 비교해 막음.
- 2027-01-01 기존 시험 고침(우영 허락, 결정 2): 학생 줄 만들기를 `studentValues()`(동의 칸 채움)로 모음, 콜백 로그인 시험은 계정을 먼저 만듦, "로그인만으로 AI 전송 동의를 켜지 않는다" → [AC-4.1]로 바뀌어 testids-baseline에서 그 줄 뺌(목록은 줄어드는 쪽). me "만료된 세션"은 새 CHECK(`expires_at >= created_at`) 때문에 세 시각을 함께 과거로.
- 2027-01-01 줄이 있는 옛 DB에서 0000→0003 적용(sqlite3, foreign_keys=ON): 오류 없음, users 1→0, foreign_key_check 0건.
- 2027-01-01 넣어 본 결함 5개 모두 빨개짐: 암호문 CHECK 빼기→AC-2.1·2.2 / 답장 복합 FK→단일→AC-2.3 / schema.ts NOT NULL 빼기→AC-1.2 / 콜백이 처음 계정 만들기→AC-4.1 / 초안 SET NULL→CASCADE→AC-3.2. 되돌림.
- 2027-01-01 독립 리뷰(invariant-reviewer, claude-opus-5-5) "고치고 합침", 상 0·중 1·하 6:
  [1]중 migrations 검사 우회(RENAME 뒤 DROP, "main"."users", 줄바꿈, DELETE FROM) → 고침: 주석 뺀 파일 전체를 한 줄로 보고 접두·따옴표 허용, RENAME·DELETE FROM 부모 표·DROP COLUMN도 막음, 시험 8개 더함.
  [2] `db:generate` 살아 있음 → 고침: 이유를 알리고 실패하게. [3] staging 적용 순서 → PR 꾸러미(우영). [4] signup_not_ready 안내 문구 → 고침(login-error.tsx).
  [5] idle 만료 시험 없음 → 고치지 않음: `logout.test.ts:138`이 이미 가짜 시계로 본다. [6] 거절 시험이 칸까지 안 봄 → 고침: D1 메시지의 CHECK 식·UNIQUE 칸으로 좁히고, 동의 시각 초 단위 거절을 더함. [7] CI 비교 대상 → 고침: `MIGRATIONS_BASE=origin/<base_ref>`.

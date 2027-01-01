# #115 탈퇴: 내 모든 줄 지우기 (API-25)

누가 주도하나: 🔴 DB 삭제 — 계획은 우영 확인 뒤 진행, 구현은 AI, PR 전 우영 확인.

## 왜 (D/BR/DC 번호와 한 줄씩)

- BR-510·DC-08 — 진짜 삭제 → 숨김 칸을 두지 않고 `DELETE` 한다.
- BR-511·5-9 — 모든 표 0줄 → `DELETE FROM users` 한 줄 + FK CASCADE. 시험은 표 이름을 DB(`sqlite_master`)에서 읽어, 새 표가 생기면 그 표도 센다.
- D-074 — 동의 철회 = 탈퇴 → 옛 판 동의 학생도 지울 수 있다(판 검사 없음).
- API-25 — 204 + `Clear-Site-Data` + 쿠키 지우기, 다시 오면 401(화면은 성공으로 봄).
- I6 — 탈퇴 뒤 남은 줄은 "남의 글" 위험 → 진짜 D1에서 센다. 다른 학생 줄은 그대로.
- BR-110 — 지우기는 쓰기 → `requireCsrf`(출처 + 위조 방지 값). 남이 시킨 탈퇴는 큰일 2(쓴 글이 사라진다).

## 범위 / 범위 밖

- 범위: `src/account/account.ts`(`deleteAccount` + `DELETE /me` 경로), `create-app.ts`에 붙이기, 스펙 10, 시험.
- 시험 도우미: `schema.test.ts`의 합성 줄 만들기(`fullStudent` 등)를 `test/rows.ts`로 옮겨 함께 쓴다(시험 내용은 그대로).
- 범위 밖: SC-14 화면·"탈퇴" 두 글자 입력·삭제 안내 문구(#116).

## 건드리는 불변조건

I6 (진짜 D1).

## 테스트 이름 (AC와 1:1)

`apps/backend/test/account-delete.test.ts`

- [AC-10.1] 탈퇴하면 모든 학생 표에서 그 학생 줄이 0개다
- [AC-10.2] 탈퇴한 학생의 다른 기기 세션도 401이다
- [AC-10.3] 다른 학생의 줄은 그대로다
- [AC-10.4] 탈퇴 응답은 204이고 쿠키와 사이트 저장소를 지우게 한다
- [AC-10.5] 탈퇴를 다시 보내면 401이다
- [AC-10.6] 위조 방지 값이 없거나 다른 출처면 403이고 아무 줄도 지워지지 않는다
- [AC-10.7] 동의서 판이 옛것인 학생도 탈퇴할 수 있다

## 단계

1. [x] 스펙 10 + 계획 — 검증: 우영 확인
2. [x] `test/rows.ts`로 도우미 옮기기 — 검증: `schema.test.ts` 그대로 초록
3. [x] 시험 먼저 → 빨간 이유 기록 — 검증: 경로가 없어 404
4. [x] `account/account.ts` + 경로 — 검증: account-delete.test 초록, 경로 목록 시험 초록
5. [ ] 전체 검증 → pr-risk → invariant-reviewer(opus) → 넣어 본 결함 → PR

## 물을 것

- 없음.

## 결정 기록

- (2027-01-01 우영) 계획 그대로 진행, 도우미는 `test/rows.ts`로 옮김.
- 빨간 이유(구현 전): 7개 모두 `404 NOT_FOUND 대신 204/403` — 경로가 없음. 처음 표 목록을 `sqlite_master` + `pragma_table_info(name)` 묶음으로 읽었더니 D1이 `SQLITE_AUTH`로 막음 → `pragma_table_list`로 표를 읽고 표마다 `pragma_table_info(?)`로 바꿈(schema.test와 같은 길).
- `schema.test.ts` 23개는 도우미를 옮긴 뒤에도 23개 초록(단언은 안 바꿈).

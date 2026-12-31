# #105 서버 뼈대: 요청 번호·같은 404·보안 헤더·입력 검사·허락 키만 받는 로그

누가 주도하나: 🔴 단계마다 우영 확인 (I1·I6, 로그인 경로를 새 미들웨어 아래로 옮김)

스펙: [docs/spec/02-server-skeleton.md](../../spec/02-server-skeleton.md)

## 왜 (D/BR/DC 번호와 한 줄씩)

- DC-21·I1 — 기록은 `logging/log.ts` 한 곳, 허락 키만 통과 → 새 키는 기본으로 버려진다(금지 목록은 1인이 못 따라잡음). `auth/google.ts`의 `console.error` 3줄은 결과 코드(`c.set('result', …)`)로 바꾸고 기록 줄은 `accessLog` 하나가 쓴다.
- 모듈9 L-4 — `app.onError` 한 곳에서 원래 메시지를 버리고 고정 문구 500. 기록엔 결과 코드 + 표준 오류 이름만(`JSON.parse` 오류 메시지엔 받은 글이 그대로 들어간다).
- DC-12·I6·BR-106 — 없는 것·남의 것은 `shared/errors.ts`의 `notFound()` 한 함수.
- BR-113(D-070-4) — 경로 목록 시험: Hono에 등록된 경로·메서드 ⊆ API 목록 34개 + 예외 2개.
- BR-110 — 쓰기 검사 순서 403(Origin) → 415(JSON) → 401(세션) → 404 → 409·422. 앞에서 걸리면 세션을 읽지 않는다 → `originCheck`를 라우트보다 바깥 미들웨어로.
- API 목록 5-1 4번 — 보안 헤더는 오류 응답까지 → 바깥 미들웨어가 `next()` 뒤에 붙인다(onError·notFound 응답도 지나감).
- API 목록 5-4 — 오류 한 모양 `{error:{code,message,request_id}}`(2026-12-31 우영 결정).
- 5-1 8번 — Zod `strict()`, 422엔 칸 이름 + 규칙 이름만.

## 범위 / 범위 밖

- 범위: `src/app/`(createApp·requestId·accessLog·securityHeaders·safeErrors·originCheck·validate), `src/shared/`(clock·ids·errors), `src/logging/log.ts`, `src/routes/ops.ts`(자리), 기존 auth·me·logout을 새 미들웨어 아래로, 화면 `apiWrite`가 늘 JSON 헤더, 시험 도우미 `test/helpers.ts`.
- 범위 밖: 새 API, 성공 `{data}` 감싸기, 로그아웃 204의 `Clear-Site-Data`, bodyLimit, `invocation_logs`·`redact_query_string`, cron 감싸기(cron이 아직 없음).

## 건드리는 불변조건

I1(기록에 학생 글 없음) · I6(같은 404)

## 테스트 이름 (먼저 씀)

`apps/backend/test/server-skeleton.test.ts`

- `[AC-1.1] 서버에 등록된 경로와 메서드는 모두 API 목록 안에 있다`
- `[AC-1.2] 목록에 없는 경로는 404이고 본문에 경로 정보가 없다`
- `[AC-1.3] 잘못된 메서드와 옛 관리자 주소는 404다`
- `[AC-2.1] 오류 응답에 요청 번호가 있고 스택·SQL이 없다`
- `[AC-2.2] 오류 응답에도 Cache-Control: no-store가 있다`
- `[AC-2.3] 모든 응답의 X-Request-Id가 오류 본문의 request_id와 같다`
- `[AC-3.1] Origin이 다르면 403이고 세션을 읽지 않는다`
- `[AC-3.2] JSON이 아닌 쓰기 요청은 415다`
- `[AC-3.2] 본문 없는 로그아웃도 JSON 헤더가 없으면 415다`
- `[AC-3.3] 끝난 세션 쿠키를 가져오면 401과 함께 쿠키와 사이트 자료를 지운다`
- `[I6] 남의 자료와 없는 자료의 404는 요청 번호 말고는 같다`
- `[AC-5.1] log()에 허락되지 않은 키를 넘기면 그 키는 기록에 남지 않는다`
- `[AC-5.2] 요청마다 기록 한 줄이고 경로는 틀 모양만 남는다`
- `[I1] 학생 글을 보낸 요청이 실패해도 응답과 기록에 그 글이 없다`
- `[AC-6.1] 모르는 칸이 있으면 422이고 응답에 받은 값이 없다`
- `[AC-7.1] 운영 점검은 학생 세션이 아니라 전용 토큰으로만 열린다`

## 단계

1. [x] 스펙·계획 — 검증: 우영 결정 4개가 스펙 "정한 것"과 맞다.
2. [x] 시험 먼저 + 도우미 — 검증: 구현 전 빨간불, 이유를 결정 기록에.
3. [x] `shared/`·`logging/` — 검증: AC-5.1 초록.
4. [x] `app/` 미들웨어 + `createApp` + 기존 라우트 옮기기 — 검증: 새 시험 + 기존 시험 전부 초록.
5. [x] google.ts `console` 3줄 → 결과 코드 — 검증: lint에서 eslint-disable 0.
6. [x] 화면 `apiWrite` JSON 헤더 — 검증: 화면 시험.
7. [x] 전체 검증 + 넣어 본 결함(3-1) + 리뷰(🔴 opus).

## 물을 것

- (모두 답 받음, 아래 결정 기록)

## 결정 기록

- 2026-12-31 우영 결정(추천대로) ① 오류 본문은 5-4 모양 → 기존 시험 기대값 2줄(me.test.ts:52, logout.test.ts:241)을 새 모양으로 ② 기존 로그아웃 시험 요청 도우미에 JSON 헤더, 화면 `apiWrite`는 본문이 없어도 JSON 헤더(기대 상태 코드는 그대로) ③ 경로 목록은 지금 코드 경로(API-01 `/auth/google`, API-03 `/logout`) ④ 목록 밖 예외는 `/api/v2/health`·`/api/v2/orm-test`(개발만) 둘, `/`·`/health`는 지움.
- 2026-12-31 I6 "본문이 한 글자도 다르지 않다"(5-2)와 "모든 오류에 요청 번호"(5-4)가 부딪힌다 → 요청 번호(요청마다 새 무작위 값, 자료와 무관)만 빼고 같게 시험한다. 검토 꾸러미에 올림.
- 2026-12-31 운영 점검 토큰 헤더 이름은 원본에 없어 `X-Ops-Token`으로 둠(API-26 "`OPS_HEALTH_TOKEN` 헤더"). 내용은 운영 이슈.
- 2026-12-31 기록 줄은 요청마다 `accessLog` 하나. 라우트·서비스는 `c.set('result', 코드)`만 한다 → "서비스는 로그를 직접 쓰지 않고 결과 코드만"(이슈 왜 7번)과 같은 모양.
- 2026-12-31 처음 빨간불(빈 껍데기 모듈로 돌림): AC-1.1 `['GET /', 'GET /health']`가 목록 밖 / AC-1.2·1.3 404 본문이 JSON이 아님 / AC-2.1 500 본문이 "Internal Server Error" 글 / AC-2.2 `no-store 대신 null` / AC-3.1 `403 대신 200` / AC-3.2 `415 대신 200`·`415 대신 204` / AC-3.3·I6 `code가 undefined` / AC-5.1·5.2 기록 0줄 / AC-6.1·7.1 경로 없음. 화면 `[BR-110]` 시험은 옛 api.ts로 `application/json 대신 undefined`.
- 2026-12-31 화면 시험은 `[AC-3.2]` 대신 `[BR-110]` — AC 번호가 스펙 파일마다 1부터라 스펙 01의 AC-3.2(가로 스크롤)와 겹친다(progress "발견").
- 2026-12-31 넣어 본 결함(되돌림): log 허락 목록 검사를 끔 → AC-5.1 빨강 / originCheck의 Origin 줄을 뺌 → AC-2.2·AC-3.1 빨강 / 500에 `err.message`를 넣음 → AC-2.1·I1 빨강.
- 2026-12-31 첫 전체 실행에서 시간 초과 2개(logout 총시간 한도·AC-1.2, 각 24초 이상) → 다시 두 번 돌리면 77개 통과. 처음 변환(zod) 때만 난 것으로 봄. 다시 나면 원인을 본다.
- 2026-12-31 `src/app/env.ts` 이름은 훅이 비밀값 파일로 막아 `app-env.ts`로 바꿈.

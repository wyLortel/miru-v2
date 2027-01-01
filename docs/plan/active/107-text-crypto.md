# #107 학생 글 잠그기: sealText·openText·열쇠 확인값

누가 주도하나: 🔴 단계마다 우영 확인 (암호·DB 쓰기 길)

## 왜 (D/BR/DC 번호와 한 줄씩)

- DC-06·I1·BR-512 — DB에 학생 글 평문이 없어야 한다 → 잠그기는 `crypto/textCrypto.ts`의 `sealText` 한 곳, 저장소는 `Sealed` 브랜드 타입만 받는다.
- BR-513·DC-06 7절 — 옮겨 붙인 암호문이 풀리면 남의 글이 보인다 → AAD = 주인|표|줄 UUID|열 이름(길이 접두, 02 3-6). 열 이름은 2026-12-28 우영 결정.
- BR-517·모듈3 5-2 — 틀린 열쇠로 잠근 글이 쌓이면 되돌릴 수 없다 → 잠글 열쇠는 `key_canaries` 확인을 통과해야만 얻는다. 실패면 `KeyError` → 503 `KEY_UNAVAILABLE`.
- 모듈1 Q5·02 Q-L6 — CPU 10ms → `CryptoKey`와 확인 통과를 isolate마다 한 번. 실패는 기억하지 않는다.
- BR-514 ④·DC-21 — 풀기 실패 기록에 표·열쇠 판·결과 코드만 → `log.ts` 허락 키에 `table`·`key_version`을 더한다(값 모양도 좁게).
- 05 0절 — 암호문 꼴 `v1:` + base64url(IV‖암호문+태그) → DB CHECK(41자 이상, base64url)와 맞는다.

## 범위 / 범위 밖

- 범위: `src/crypto/textCrypto.ts`(aadOf·sealText·openText·Sealed), `keyring.ts`(v1, 판으로 고르는 모양), `canary.ts`(assertCanary → 잠글 열쇠), `KeyError` → 503 매핑, `log.ts` 허락 키 2개, `.dev.vars.example`·`wrangler.jsonc` secrets 이름 `TEXT_KEY_V1`, 시험 설정의 시험 열쇠.
- 범위 밖: 열쇠 교체(B-04), 읽기 503, `/ops/health canary_ok`, 확인값 줄을 만드는 도구(로컬·staging·운영) — progress "다음"에 적음.

## 건드리는 불변조건

I1 (진짜 D1에서 시험)

## 테스트 이름 (`test/text-crypto.test.ts`)

- `[AC-1.1] 같은 글도 잠글 때마다 다른 v1 암호문이 되고 IV는 12바이트다`
- `[AC-1.2] 잠근 글은 같은 주인·같은 줄 번호로만 풀린다`
- `[AC-1.3] 다른 학생의 줄로 옮긴 암호문은 풀리지 않는다`
- `[AC-1.4] 같은 학생이라도 다른 표의 줄로 옮긴 암호문은 풀리지 않는다`
- `[AC-1.5] 같은 줄의 다른 칸으로 옮긴 암호문은 풀리지 않는다`
- `[AC-1.6] 학생 글 칸에 평문을 넣으면 DB가 거절하고 sealText 값은 받는다`
- `[AC-1.7]` — 타입 시험: `@ts-expect-error`로 string을 Sealed 자리에 넣으면 타입 오류(test:typecheck가 지킴). 이름: `[AC-1.7] 저장소 자리에 그냥 문자열을 넣으면 타입 검사가 막는다`
- `[AC-2.1] 열쇠 확인값이 안 풀리면 쓰기는 503이고 아무 줄도 안 생긴다` (틀린 열쇠·줄 없음·비밀값 없음·짧은 열쇠 네 경우)
- `[AC-2.2] 확인값이 맞으면 같은 쓰기 길로 잠근 줄이 생기고 풀린다` (503 시험이 다른 이유로 빨개지지 않게 하는 짝)
- `[AC-2.3] 확인값이 한 번 통과하면 같은 isolate에서는 다시 읽지 않고, 실패는 다음 요청이 다시 확인한다`
- `[AC-3.1] 풀기 실패 기록에 평문·AAD·줄 id가 없다`

## 단계

1. [ ] 스펙 05 + 계획 → 우영 확인 (검증: 물을 것 2개 답함 ✅)
2. [ ] 시험 먼저 쓰고 빨간불 이유 기록 (검증: 모든 시험이 "모듈 없음"이 아닌 이유로 실패하도록 빈 껍데기 export 뒤 돌림)
3. [ ] textCrypto·keyring·canary 구현 (검증: AC-1.x 초록)
4. [ ] KeyError → 503, log 허락 키 (검증: AC-2.x·3.1 초록)
5. [ ] 전체 검증 + 넣어 본 결함(IV 고정, AAD에서 열 빼기, 확인값 건너뛰기) (검증: 각 결함에 빨간 시험)
6. [ ] pr-risk → invariant-reviewer(opus) → PR

## 물을 것

- ✅ 열쇠 이름: `TEXT_KEY_V1` 하나(2027-01-01 우영).
- ✅ 503 범위: 학생 글 쓰기만(2027-01-01 우영).

## 결정 기록

- 2027-01-01 503 쓰기 길 시험은 아직 학생 글 쓰기 API가 없어, `createApp(register)`로 시험 전용 경로(확인값 → 잠그기 → talk_messages INSERT)를 붙여 진짜 미들웨어·오류 처리·D1로 본다.

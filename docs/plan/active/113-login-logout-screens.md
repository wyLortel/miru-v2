# #113 SC-01 로그인 · SC-02 로그아웃 완료 화면을 시안대로

누가 주도하나: 🟢/🟡 화면 모양은 AI가 끝까지, 우영은 끝에서 — 다만 로그아웃·만료 뒤 어디로 보내나(AuthGate·SC-03)가 로그인 흐름에 닿아 꾸러미에 올린다. 결정 4개는 2027-01-01 우영이 정함(스펙 08 "정한 것").

## 왜 (D/BR/DC 번호와 한 줄씩)

- D-015 공용 PC — SC-01에 게스트 창 안내를 늘 보이고, SC-02는 "가렸다"고만 말하며 Google 로그아웃·게스트 창 닫기를 권한다. 로그인된 채 "로그아웃했어요"를 보이지 않게 SC-02가 `/me`를 한 번 본다(스펙 08 AC-4.1).
- D-048 테스트 참여자 — `not_invited`에 노란 띠 + [다른 Google 계정으로 시작하기](서버가 늘 `prompt=select_account`라 같은 주소).
- UC-01 X2 — Google이 안 될 때 다른 로그인 길은 없다 → "잠시 뒤 다시 와 주세요"만, 다른 버튼 없음.
- BR-108·OV-03 — 401 만료는 글을 가리고 SC-02 만료 문구로 → AuthGate·SC-03 새 판의 만료 행선지를 `/logged-out?state=expired`로.
- D-068·키트 4-1 — SC-01은 모음·설정(갈림길 그림 + 손글씨 제목 + 낱말 하나 겹밑줄), SC-02는 약속 화면(손그림 없음).
- 키트 3절 — 누르는 곳 44px 이상(큰 버튼 48).

## 범위 / 범위 밖

- 범위: `/login` 다시 그림(상태: 기본·로딩·실패·Google 안 됨·테스트 참여자 아님·가입 오류 둘), `/logged-out` 새 화면(직접·자동·만료·탈퇴), AuthGate·SC-03의 로그아웃·만료 행선지, 겹밑줄 부품, 갈림길 그림 옮기기, 스토리(상태별 캡처), 스펙 08(+ 스펙 06 두 줄).
- 범위 밖: 15분 자동 로그아웃 타이머(OV-01), 탈퇴 뒤 보내기(#116), 앱 안 브라우저 안내(1차는 공지), 서버 변경 없음.

## 건드리는 불변조건

없음(이슈). AC-4.1·5.1은 큰일 1(공용 PC)을 막는 화면 쪽 줄.

## 테스트 이름 (먼저 씀, AC와 1:1)

`apps/client/lib/login.test.ts`

- [AC-2.1] 취소·요청 만료·확인 실패·모르는 코드는 로그인하지 못했다는 빨간 띠다
- [AC-2.2] google_not_configured는 Google 로그인이 안 된다는 빨간 띠다
- [AC-2.3] not_invited는 노란 띠이고 주 버튼이 다른 Google 계정으로 시작하기다
- [AC-2.4] signup_expired·signup_not_ready는 지금 문구 그대로다

`apps/client/lib/logged-out.test.ts`

- [AC-3.1] 상태 없음은 로그아웃했어요와 가렸다는 말만 하고 지웠다고 하지 않는다
- [AC-3.2] auto는 15분 자동 로그아웃 문구와 가렸다는 줄이다
- [AC-3.3] expired는 로그인이 끝났다는 문구와 가렸다는 줄이다
- [AC-3.4] withdrawn은 모든 글과 계정을 지웠다고 하고 다시 로그인 버튼이 없다
- [AC-3.8] 모르는 state는 직접 로그아웃 문구다
- [AC-4.1] /me가 200이면 완료 문구 없이 /로 보낸다
- [AC-4.2] /me가 401이거나 확인이 실패하면 문구를 보인다

`apps/client/lib/auth-guard.test.ts`

- [AC-5.1] 로그아웃이 성공하면 /logged-out으로 보낸다
- [AC-5.2] 쓰던 중 401이면 /logged-out?state=expired로, 처음부터 로그인 안 했으면 /login으로 보낸다

`apps/client/lib/consent.test.ts` (스펙 06 AC-2.3·3.3을 스펙 08 AC-5.3이 바꿈 — 기존 두 시험의 기대 행선지를 바꾼다)

- [AC-2.3] 새 판 동의는 위조 방지 값을 붙이고 401이면 SC-02 만료로 간다
- [AC-3.3] 새 판 로그아웃은 위조 방지 값을 붙이고 다른 탭에 알린 뒤 SC-02로 간다

스토리(`_components/login.stories.tsx`·`logged-out.stories.tsx`, play 검사 + 상태별 캡처)

- [AC-1.1] 기본 모양은 그림·손글씨 제목·주 버튼 하나·공용 PC 안내다 (AC-1.2·1.3 함께)
- [AC-2.3] 테스트 참여자 아님은 노란 띠와 다른 계정 버튼이다 (옛 login-error 스토리를 옮김)
- [AC-2.5] 로딩 중에는 버튼이 aria-busy이고 눌러도 아무 일 없다
- [AC-3.1]·[AC-3.2]·[AC-3.3]·[AC-3.4] SC-02 상태별 문구·버튼 (AC-3.5·3.6 함께)
- [AC-1.4]·[AC-3.7] 헤더 로고만·손글씨 없음 — 캡처로 본다(시험 아님)
- [AC-6.1] 모바일 — `harness:screen` 310/375/글꼴 120%로 본다(시험 아님)
- [AC-2.5] 뒤로 가기 캐시에서 다시 누를 수 있음 — `pageshow` 배선은 React 시험 환경이 없어 시험 밖(코드 읽기)

## 단계

1. [x] 스펙 08 + 스펙 06 두 줄 + 계획 — 검증: 우영 결정 4개 반영
2. [x] 시험 먼저 → 돌려 빨간 이유 기록 — 검증: 구현이 없어서 실패
3. [x] `lib/login.ts`·`lib/logged-out.ts` — 검증: login.test·logged-out.test
4. [x] `redirectTarget`·`lib/consent.ts` 행선지 — 검증: auth-guard.test·consent.test
5. [x] 겹밑줄 부품·그림·`/login` 보기·`/logged-out` 보기와 화면·스토리 — 검증: typecheck, storybook play
6. [x] `harness:screen` SC-01·SC-02 ✓, 시안·캡처와 나란히 — 검증: 비교표
7. [x] 전체 검증 → pr-risk → 리뷰(등급만큼 + screen-evaluator) → PR

## 물을 것

- (정함) 주소·만료 행선지 / SC-02 `/me` 확인 / 로딩 문구 / 오류 문구 묶기 — 스펙 08 "정한 것".

## 결정 기록

- 2027-01-01 처음 빨간불(구현 전, `lib/login.ts`·`lib/logged-out.ts` 빈 자리): 15개 실패 — `loginNotice/loggedOutCopy/afterMe is not a function`, auth-guard `expected '/login' to be '/logged-out'`·`expected '/login?error=session_expired' to be '/logged-out?state=expired'`, consent 두 시험은 옛 행선지(`/login`·`session_expired`).
- 2027-01-01 코드 → 문구는 `Map`(객체 표가 아니라) — `?error=toString`·`?state=constructor`가 객체 기본 속성을 꺼내 빈 띠·깨진 화면이 되지 않게. 시험에 그 값을 넣었다.
- 2027-01-01 로딩은 링크 대신 `aria-disabled` 버튼으로 바꿔 그린다 — 링크는 잠글 수 없다. 뒤로 가기 캐시 복원(`pageshow` persisted)에서 풀린다. 버린 대안: 링크에 `pointer-events-none` — 키보드 Enter는 막지 못한다.
- 2027-01-01 SC-02는 `/me` 401을 받은 뒤에만 문구를 보인다(확인 중 "확인하고 있어요…"). 뒤로 가기 캐시 복원 때도 다시 본다. 확인 실패면 보인다(스펙 08 AC-4.2).
- 2027-01-01 옛 `login-error.tsx`·그 스토리를 지우고 `login-view.tsx`로 합침. SC-03 스토리 `[AC-4.2]`는 쿼리 대신 코드를 넘기게만 바꿈(확인 문장 그대로).
- 2027-01-01 `hw-title` 줄높이 1.3 → 1.1(시안 hand.css). 1.3이면 겹밑줄이 글자에서 떨어지고 제목이 14px쯤 밀렸다. 이 유틸을 쓰는 화면은 아직 SC-01뿐.
- 2027-01-01 갈림길 그림은 1536px 469KB → 600px 98KB(`sips -Z 600`)로 `public/img/`에. 보이는 폭은 300px(2배 화면까지).
- 2027-01-01 화면 검사(스토리 iframe, 커밋 7075cca 뒤): SC-01 기본·실패·테스트 참여자 아님·로딩, SC-02 직접·자동·만료·탈퇴 8상태 — 310/375/310-font120 ✓, axe 0. 1280 ✗는 8상태 모두 공통 껍데기의 로고(80×32)·푸터 링크 3개 44px 미만(#110 발견 ⑤와 같음, #104 것 — 이 이슈 밖). 시안·캡처 01-01~01-04와 나란히 봄: 배치·문구·색 같음. 주 버튼 글자가 시안보다 조금 굵어 보임(같은 600, 공통 Button — 이 이슈 밖).
- 2027-01-01 넣어 본 결함 5개 모두 빨강: afterMe가 로그인돼도 보임→[AC-4.1], 로그아웃 뒤 /login→[AC-5.1], 만료를 옛 행선지로→[AC-5.2], "가렸어요"→"지웠어요"→[AC-3.1], Map 대신 객체(toString)→[AC-2.1]. 되돌림.
- 2027-01-01 우영: 로그인 공용 PC 안내의 둘째 줄 "비밀번호는 만들지 않아요. Google 계정으로만 들어와요."를 뺌(이상하게 읽힘) — 스펙 08 "정한 것" 5. 스토리는 그 줄이 없음을 확인.
- 2027-01-01 screen-evaluator(Sonnet 5.5): 통과, 하 5. 고침: [3] 제목 위 여백 `mt-4`→`mt-2`. 정함: [4] 실패 띠 빨강 유지 — design-system 2절에 "오류 띠는 탈퇴 버튼 규칙과 별개" 한 줄(우영). 남김: [1] 주 버튼 글자 굵기(공통 Button), [2] 안내 첫 줄 색(둘째 줄을 빼 한 줄뿐), [5] 로딩 회색(일부러).
- 2027-01-01 invariant-reviewer(Opus 5.5): 중 2·하 4. 고침: [1] SC-02가 뒤로 가기 캐시에 "로그아웃했어요"를 남김 → `pagehide`에서 `flushSync`로 확인 중 모양으로(AuthGate와 같은 방식). [3] 다른 탭 로그아웃 알림을 받은 탭은 `/login`으로 갔다 → 우영 결정으로 `/logged-out`(스펙 08 AC-5.4, 시험 먼저: `expected '/login' to be '/logged-out'`). [4] AuthGate 이동 중 문구 "로그인 화면으로 이동할게요" → "화면을 가렸어요. 이동하고 있어요…"(행선지를 말하지 않음). [6] e00dfea 뒤 검증 다시 돌림.
- 남겨 둔 것: [2] 화면 배선(`LoggedOutScreen`의 `router.replace`, `pageshow`·`pagehide`, `LoginScreen` busy 풀기)은 시험 밖 — 순수 함수(`afterMe`·`loggedOutCopy`·`loginNotice`)만 시험. 스토리에서 fetch를 가짜로 바꾸는 틀이 아직 없다(progress "발견"). [5] `/login?error=…`는 JS가 읽기 전 잠깐 띠 없는 기본 모양(같은 링크라 기능 문제 없음).

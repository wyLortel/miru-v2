# 진행 기록 (세션 인계)

> **2027-01-02부터 여기에 쓰지 않는다(읽기만).** 새 인계 기록은 PR마다 `docs/progress/YYYY-MM-DD-<이슈>.md` 새 파일 — [progress/README](progress/README.md). 아래는 2027-01-01까지의 기록이다.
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

## 2027-01-02 · #119 · SC-04 질문 리스트 화면 — 첫 화면이 진짜 목록이 됨

- 한 것: `/`에 영역 탭·상태 칩·한 줄 카드·[이어서 하기]·"처음이라면"(`app/question-list-view.tsx`·`question-list-screen.tsx`, 규칙은 `lib/question-list.ts`), 손그림 부품 `_components/hand-marks.tsx`, 스펙 18. #103까지의 시험 화면(문장 고르기·가상 메모)은 내림. `usePrivateQuery`의 첫 사용처.
- 상태: PR (feat/119-question-list → dev), 🔴(스토리의 `localStorage` 때문). 검증 통과. invariant-reviewer(Claude Opus 5.6) 중 2·하 5, screen-evaluator 통과(중 1·하 4) — 중은 모두 고침.
- 다음: 우영 이해 확인 3문제와 합치기(꾸러미 1~4는 우영 결정 2027-01-02, 모두 추천대로 예). #130·#135·#137은 `question-list-screen.tsx`의 `notReady`만 바꾼다. #126은 `onErase`를 넘겨 [지금 지우기]를 켠다. 학생 글·대화를 바꾸는 이슈는 끝나고 `private` 아래 `questions`를 무효화한다(스펙 18 정한 것 6).
- 발견: ① API-07에 `starter` 표시가 없어 "처음이라면" 세 코드가 화면과 문항 파일 두 곳에 있다 → 응답에 칸 더하기를 추천. ② `apps/client/app/sentence-picker.tsx`는 부르는 곳 없는 옛 파일. ③ `harness:screen`이 1280에서 공통 머리줄·바닥줄 7개를 44px 미만으로 잡는다(#104의 것). ④ pr-risk가 스토리 파일의 `localStorage`(시각만)도 🔴로 본다. ⑤ `pnpm`이 PATH에 없어 임시 shim을 씀.
- 물을 것: 없음(꾸러미 1~4 답함). 이해 확인 3문제만 남음.
## 2027-01-02 · #120 · SC-05 로드맵 (발차 안내판 · 계절 4종)

- 한 것: `app/roadmap/`(안내판 PC·휴대폰, 전철·탑승·클리어 연출), `lib/roadmap.ts`(순수 규칙), 계절 그림 29장(`public/img/roadmap/`, `scripts/roadmap/build-scenes.mjs`가 시안에서 뽑음), 계절 토큰, 스토리(가짜 서버 배선 포함). 스펙 19. 마이그레이션·API 변경 없음.
- 상태: PR (feat/120-roadmap → dev), 🔴(기계 규칙: 스토리의 localStorage·`fetch`·eslint 예외 한 줄). 검증·리뷰 결과는 PR 본문.
- 다음: 우영 확인(이해 확인 3문제). #130 전에는 학생에게 공개하지 않는다. #130·#135가 `roadmap-screen.tsx`의 `board` 한 곳에 이동을 잇는다(문항 코드는 주소에 넣지 않는다). #126이 `RestNote`에 [지금 지우기]를 더한다.
- 발견: ① **`auth-gate.tsx`의 `recheck`는 그릴 때마다 새 함수**라 effect 의존값에 넣고 부르면 `/me`가 끝없이 되풀이되어 탭이 멈춘다. 로드맵은 화면에서 막았다. 뿌리는 `recheck: g.verify` 한 줄 — #119 등 같은 모양으로 쓰는 화면을 볼 것. ② 가짜 서버가 바로 답하면 이런 결함이 가려진다 — 배선 시험의 `/me`는 늦게 답하게 둔다. ③ `gcTime` 기본 5분이라 긴 대화 뒤에는 클리어 연출이 안 나온다(#130에서 정함). ④ `Toaster`가 가드 밖이라 가린 화면 위에도 알림이 뜬다 — 로드맵은 막았고, 다른 화면의 알림은 따로 볼 것. ⑤ 스토리 시험은 CI에 없다(#121 발견 ⑥과 같음). ⑥ 1280 껍데기 44px 미만 7개(#104).
- 물을 것: 없음 — 꾸러미 1~5를 우영이 추천대로 정함(2027-01-02). 이해 확인 3문제만 남음.
## 2027-01-02 · #139 · AI 재료와 출력 검사 — context · guard · composeReply

- 한 것: `talk/context.ts`(뺄 것을 먼저 빼고 재료 만들기), `aiGateway/sources.ts`(보내기 직전 DB의 제외 표시 확인), `guard/`(번호·말 검사, 응답 출구 하나, 고정 문구, 준비된 물음), `turnPolicy/`의 `prefilter`·`careWords`(빈 목록)·`midRecap`, `catalog/cautions.v1.ts`. 스펙 22. 마이그레이션·새 API 없음. 아직 부르는 곳은 없다(#123이 잇는다).
- 상태: PR (feat/139-context-guard-compose → dev), 🔴. 결과는 PR 본문.
- 우영 결정(2027-01-01): [넘길게요] 뒤 준비된 물음은 연속 3번 상한의 예외다. 다음 턴이 중간 정리이고, 못 내면 되짚기 → 초대, care면 care 문장(스펙 16 정한 것 7, 스펙 22 정한 것 9·10).
- 다음: #123은 스펙 22 "부르는 쪽이 지킬 것" 차례로 잇는다. #126은 넘기기 때 `composeReply({ path: 'prepared' })`, #128은 `limit` 길과 다시 보낸 답의 `helpNeeded`, #142·#143·#144·#146은 `sources`와 `Say`를 넓힌다. **#151 낱말이 들어오기 전에는 실제 AI를 켜지 않는다** — 목록이 비어 있어 도움 두 줄이 안 나온다.
- 발견: ① 위험한 낱말 목록이 비면 배포가 실패해야 한다(D-045-5)는데 그 검사를 맡은 곳이 없다(#151 또는 #153). ② 준비된 보기 물음 4개는 과거형 문항에 맞춘 글이라 미래형 문항("처음 시작할 때, 가장 막혔을 때…")에 어색하다. ③ 노트북이 배터리로 잠들면 긴 검증이 멈춘 것처럼 보인다 → `caffeinate`로 감싼다. ④ `pnpm`이 PATH에 없어 임시 shim을 또 썼다.
- 리뷰 뒤 고친 것: care 턴의 대상 칸을 보통 턴과 같게, 줄바꿈으로 나뉜 위험한 낱말, 그 사이 닫힌 칸의 옛 초안, 기다리는 사이 지워진 초안(스펙 22 AC-22.7·9·15·20).
- 발견(이어서): ⑤ 대화가 지워지면 초안의 출처가 비어, 한 조각을 뺀 말의 다른 조각이 다음 대화 재료에 들어올 수 있다(추정) → #127에서 볼 것.
- 우영 결정(2027-01-02): 꾸러미 1~5 모두 추천대로. 이어 열기 첫마디의 위험한 낱말 검사는 `resumeLine`이 있는 #122(PR #191)와 만나는 곳에서 한다 — 둘 중 나중에 합쳐지는 PR.
- 물을 것: 없음.
## 2027-01-01 · #122 · 대화 시작·이어 열기와 7일 만료 (API-09·10)

- 한 것: `POST/GET /question/talk` — `talk/talk.service.ts`·`talk.repo.ts`·`resumeLine.ts`(순수), `cleanup/expiry.ts`에 `cutoffFor`, `cleanup/cleanup.repo.ts`(끝난 대화 지우기 + 조각 번호 뒷정리, #129가 같이 쓸 자리). 끝난 대화 지우기·새 대화·칸 상태·첫 말이 한 묶음, 두 탭은 `uk_talks_q`가 가른다. 읽기 503 `TEXT_UNAVAILABLE`(스펙 05의 빈칸). 스펙 20.
- 상태: PR (feat/122-open-talk → dev), 🔴. invariant-reviewer(Opus 5.6) 중 2·하 4 모두 고침. 우영 결정 2027-01-02: 꾸러미 1~5 모두 추천대로.
- 다음: 우영 확인(이해 확인 3문제). 합쳐지면 #157에서 #122 체크. #123은 `loadTalk`의 만료 조건과 `cutoffFor`를 그대로 쓴다. #140이 `PROMPT_VERSION`을 지침 파일 판으로 바꾼다(`resume` 첫 물음은 그 뒤에도 코드가 낸다).
- 발견: ① 로컬·시험 환경 DB에 열쇠 확인값 줄(`key_canaries`)을 만드는 도구가 없다 → 줄이 없으면 `pnpm dev`에서 대화 시작이 503이다(#107 "다음"). #130 화면 전에 필요. ② 이어 하기 첫마디는 위험한 낱말이 든 학생 원문도 그대로 되읽는다("마지막에 '…'라고 했어요"). `prefilter`가 생기는 #139에서 그때는 칸 이름만 말하게 한다(우영 결정, #139). ③ 이슈의 `limits/kst.ts`는 만들지 않았다 — 같은 계산이 `shared/clock.ts`(#138)·`cleanup/expiry.ts`(#118)에 있다. ④ [빼기](#127)로 초안을 지워도 첫마디에 인용된 같은 문장은 대화가 지워질 때까지 잠긴 채 남는다 → #127에서 함께 정리한다(우영 결정). ⑤ `pnpm`이 PATH에 없으면 커밋 훅이 실패한다 — corepack을 부르는 한 줄 `pnpm`을 PATH에 두면 된다.
- 물을 것: 없음(꾸러미 1~5 정함).

## 2027-01-01 · #179 · 로그인 시작 요청이 남은 앞 학생 세션을 끊는다

- 한 것: `auth/google.ts` — 시작 요청이 남은 세션을 폐기하고 세션·가입 대기 쿠키를 지운다. `Sec-Fetch-Site: cross-site`면 그대로 둔다(링크로 로그아웃시키지 못하게). 콜백은 이미 가입한 학생 길에서도 앞 세션을 폐기하고, 가입 대기 쿠키를 보이는지 묻지 않고 늘 지운다. 스펙 21.
- 상태: PR (feat/179-login-start-drops-session → dev), 🔴. invariant-reviewer(Opus 5.6) 중 2·하 1 모두 고침. 우영 결정 2027-01-01 4개(cross-site, 콜백 폐기, 가입 대기 늘 지움, 기존 시험 한 줄 바꿈).
- 다음: 우영 확인(이해 확인 3문제). staging에서 Vercel rewrite가 `Sec-Fetch-Site`를 Worker까지 넘기는지 한 번 본다(안 넘기면 늘 끊김 — 안전한 쪽). 합쳐지면 #157에서 #179 체크.
- 발견: ① `SameSite=Strict` 쿠키는 Google에서 돌아오는 콜백에 실려 오지 않는다. 시험이 쿠키를 손으로 붙이면 실제 브라우저에서 안 되는 것이 통과한다. 콜백 시험을 쓸 때 볼 것. ② `pnpm`이 PATH에 없으면 커밋 훅(`.husky/pre-commit`)이 127로 멈춘다 — `corepack pnpm`을 부르는 `pnpm`을 PATH에 두면 된다.
- 물을 것: 없음.

## 2027-01-01 · #138 · aiGateway — 밖으로 나가는 한 곳(동의·비상 스위치·한도·4초)

- 한 것: `src/aiGateway/`(`callAI` 하나, OpenAI Responses 호출, 출력 모양), `src/settings/settings.ts`(비상 스위치), `src/limits/usage.ts`(한도 예약 묶음), `shared/clock.ts`에 `dayKst`, 403 `CONSENT_NEEDED`, `openai.ts`·`usage.ts`를 밖에서 못 부르게 하는 lint. 스펙 17. 마이그레이션 없음.
- 상태: PR (feat/138-ai-gateway → dev), 🔴. 검증 전부 통과. invariant-reviewer(Claude Opus 5.6) 중 4·하 3 — 5 고침, 2는 꾸러미 → 우영 결정 2027-01-01(1~4 추천대로).
- 다음: 우영 확인(꾸러미 + 이해 확인 3문제). 로컬에서 mock을 써 보려면 D1 `settings.ai_calls_enabled`를 1로 켜야 한다(처음 값 0). #123은 `callAI`의 `reason`으로 늦음·멈춤·한도를 가르고, 옛 판 동의는 409가 아니라 **403** `CONSENT_NEEDED`로 준다. #128은 월 한도(`total_month`)면 "다음 달 1일"로 안내한다. #139는 `callAI`에 `assertEligible`을 더한다.
- 발견: ① #138 발췌에 DC-27·35·42가 없었다(27은 #105, 42는 #128에 있음, 35는 못 찾음). ② `globalThis.fetch`와 동적 `import()`는 경계 lint를 지나간다. ③ `wrangler.jsonc` 기본 설정이 `APP_ENV: production` + `AI_MODE: mock` — 그대로 운영에 나가면 정해진 물음이 교수님 말처럼 나온다(배포 점검에서). ④ `ops_heartbeat.ai_auth_error`를 쓰는 일을 맡은 이슈가 없다. ⑤ `pnpm`이 PATH에 없어 커밋 훅이 실패 → 임시 shim 또 씀. ⑥ 훅이 `test/env.d.ts` 읽기와 `OPENAI` 글자가 든 grep을 비밀값·배포 명령으로 잘못 막았다. ⑦ `server-skeleton.test.ts` `[AC-5.2]`가 가끔 우연히 실패한다: 로그에 `abc`(주소의 쿼리)가 없는지 보는데 무작위 16진수 요청 번호에 `abc`가 나올 수 있다(약 140번에 한 번, PR #188 CI에서 실제로 남). 16진수에 없는 글자(예 `zzq`)로 바꾸면 된다 — #105의 시험이라 손대지 않음.
- 물을 것: 없음(꾸러미 1~4 답함). 이해 확인 3문제만 남음.

## 2027-01-01 · #121 · SC-15 자기분석이란? 안내(로그인 전에도) · SC-16 1:1 문의

- 한 것: `/about`을 AuthGate에서 꺼내 새 `PublicGate`(`_components/auth-gate.tsx`) + `PublicShell`에 둠 — 글은 늘 보이고 헤더·시작 버튼만 로그인에 따라 바뀜, 로그인한 동안은 로그아웃·15분 시계 그대로. 규칙은 `lib/public-view.ts`(순수). 시안 `landing.css`를 `app/about/landing.css`로(색은 토큰), 손글씨 서브셋 121자(28.6KB), 그림 WebP 3장. `/ask`는 메일 링크 하나(`lib/contact.ts` 값이 null이라 꺼짐). 배선까지 보는 스토리(가짜 fetch). 스펙 15.
- 상태: PR (feat/121-about-ask → dev), 🔴. dev(#118·#125)를 합친 뒤 검증 전부 통과(백엔드 349·화면 109·스토리 55, harness:check). harness:screen 310·375·310-font120 ✓, 1280은 셸 7개만 ✗(#104). invariant-reviewer(Opus 5.6) 중 3·하 2, screen-evaluator(Sonnet 5.6) 중 1·하 3 모두 고침. 앞 학생 세션이 남는 뿌리는 #179. 우영 결정 2027-01-01: 꾸러미 1~5 모두 추천대로.
- 다음: 우영 확인(이해 확인 3문제). #179에서 남은 세션을 끊는다. 합쳐지면 #157에서 #121 체크. 문의 메일을 정하면 `CONTACT_EMAIL` 한 줄 + 스펙 01 AC-2.2(푸터 링크)·`/ask` 공개 여부를 함께.
- 발견: ① 손글씨 서브셋(`miru-hand-subset.woff2`·`hw-glyphs.txt`)은 병렬 PR이 함께 고치면 충돌한다 — `hw-text.txt`를 합친 뒤 스크립트를 다시 돌릴 것. ② 이 컴퓨터의 python3는 fonttools가 x86이라 안 돌아 venv로 만들었다. ③ `harness:screen`은 전체 캡처라 `loading="lazy"` 그림이 빈 자리로 찍힌다. 또 움직임 줄이기로만 찍어 그려지는 선의 결함을 못 본다. ④ 1280 껍데기 44px 미만 7개(#104, 다섯 번째). ⑤ 가짜 fetch로 가드 배선을 보는 법은 `about.stories.tsx` Wired…를 본뜨면 된다(#113·#114·#116 발견의 답). 단 `meta.story(…)`를 도우미 함수 안에서 만들면 Storybook이 세지 않아 조용히 안 돈다 — 시험 개수를 볼 것. ⑥ 스토리 시험은 `pnpm test`·CI(unit만)에 들어 있지 않다 — 공개 화면의 로그아웃 배선을 지키는 시험이 CI에서 안 돈다. 넣을지 `/miru-reflect`에서.
- 물을 것: 없음(꾸러미 1~5 정함).

## 2027-01-01 · #125 · turnPolicy 순수 함수 — 칸 닫기·턴 종류·연속 질문 상한·단계

- 한 것: `src/turnPolicy/` — `limits`(칸 닫기), `turnKind`(`allowedTurnKinds` 허용 → `classifyTurn` 판정 → `settleTurn` 어기면 코드가 바꿈), `counters`, `phase`, `wrapupSuggest`, `progressSignal`, 숫자는 `devices.ts` 한 곳. 스펙 16. 부르는 차례는 스펙 16에 있다.
- 상태: PR (feat/125-turn-policy → dev). 검증·리뷰 결과는 PR 본문.
- 다음: #123(한 턴 진행)·#126(넘기기)·#139(글 붙이기)가 이 함수를 부른다. `lastKind`에는 늦음 안내(`delay`)를 건너뛴 바로 앞 턴을 넘긴다.
- 발견: ① **옮긴 문장을 구별할 자료가 DB에 없다** — 단계 계산(BR-416)은 "학생이 옮긴 문장"을 빼야 하는데 옮기기(#127)는 `slot_drafts.slot_key`만 바꾼다. 칸을 하나 더하거나 다른 방법이 필요하다(#123·#127). ② [넘길게요] 뒤 코드가 내는 준비된 물음은 질문 3번 뒤에도 나갈 수 있어 4번째 질문이 된다 — 원본이 정하지 않음(#126). ③ 중간 정리(D-056)가 나가는 때를 맡은 이슈가 "할 일"에 없다 — #139에서 함께 할지.
- 물을 것: PR 꾸러미.
- 발견: ① **옮긴 문장을 구별할 자료가 DB에 없다** — 단계 계산(BR-416)은 "학생이 옮긴 문장"을 빼야 하는데 옮기기(#127)는 `slot_drafts.slot_key`만 바꾼다. 칸을 하나 더하거나 다른 방법이 필요하다(#123·#127). ② [넘길게요] 뒤 코드가 내는 준비된 물음은 질문 3번 뒤에도 나갈 수 있어 4번째 질문이 된다 — 원본이 정하지 않음(#139). ③ 중간 정리(D-056)가 나가는 때를 맡은 이슈가 "할 일"에 없다 — #139에서 함께 할지.
- 물을 것: 없음 — 꾸러미 5개를 우영이 정함(2027-01-01). 발견 ①은 #127, ②·③은 #139에서. 기록은 스펙 16·계획.

## 2027-01-01 · #118 · 진행 상태 계산과 질문 리스트 API (GET /questions · GET /question)

- 한 것: `progress/progress.ts`(순수: `cardState`·`questionState`·`filledSlots`·`pickResume`), `progress/progress.repo.ts`(`loadFacts` — 수·시각만 읽는 SELECT 셋을 batch 하나로), `cleanup/expiry.ts`(`expiresAt`·`isExpired`, 7일째 밤 12시 KST), `questions/questions.service.ts`, `routes/questions.ts`. 마이그레이션 없음. 스펙 14.
- 상태: PR (feat/118-progress-questions → dev), 🔴(repo·cleanup 경로). 결과는 PR 본문. 넣어 본 결함 24개 모두 빨강. invariant-reviewer(Opus 5.6) 중 3·하 2 — 3개 고침, 2개는 꾸러미 → 우영 결정 2027-01-01(1~4 추천대로, 1번은 코드에 넣음).
- 다음: 우영 확인(꾸러미 + 이해 확인 3문제). 합쳐지면 #157에서 #118 체크. #119(SC-04): `resume_code: null`이 곧 첫 방문은 아니다 — 첫 방문은 모든 카드가 `시작 전`일 때. #122·#123·#129는 기한을 `cleanup/expiry.ts`에서 가져다 쓴다(SQL에 쓸 `cutoffFor(now)`도 거기에).
- 발견: ① 맨 `pnpm`이 없는 셸에서 커밋 훅이 실패해 `/tmp/pnpm-shim`을 또 씀(여덟 번째). ② `X-Question-Code` 헤더가 Cloudflare 플랫폼 기록에 남는지는 확인하지 못했다 — 배포 전 점검 때 볼 것(P1, D-045). ③ "쉬는 대화가 없을 때 [이어서 하기]"가 원본끼리 다르다(API-07 "가장 최근에 말한 문항" / #120 "가장 최근 이야기 중") → 우영 결정: 하다 만 문항 먼저. #120도 이 규칙(`resume_code`)을 쓴다.
- 물을 것: 꾸러미 5번(스펙 14 원본 절 공개).

## 2027-01-01 · #117 · 문항 파일 v1 — 36문항·칸 정의·준비된 물음(catalog)

- 한 것: `src/catalog/` — `types.ts`(모양), `questions.v1.ts`(07 2장 표 36문항 + 유형별 기본 칸·공통 물음, 판 1), `catalog.ts`(`buildCatalog`·`getQuestion(code, version?)`·`listQuestions`·`canStartNew`·`preparedQuestions`). 칸 키 과거형 `trigger·action·reason·meaning` / 미래형 `future_scene·now_doing·criteria·ahead`(우영). 준비된 물음 = 유형별 공통(과거형은 원본 문장, 미래형 8문장 Claude 초안) + 앞일·다른 뜻 칸 13곳 전용(Claude 초안, 우영). 첫 물음은 시안 `questions.js`의 `first`. v1 전체 스냅샷. 스펙 13.
- 상태: PR (feat/117-question-catalog → dev), 🟡. 검증 전부 통과(백엔드 174·화면 98, harness:check). invariant-reviewer(Sonnet 5.6) 중 2·하 4 모두 고침(자료 36/36 원본과 일치 확인).
- 다음: 우영 확인(꾸러미 — Claude 초안 물음 문장). 합쳐지면 #157에서 #117 체크.
- 발견: ① `/tmp/pnpm-shim` 또 씀(일곱 번째) — `/miru-reflect`에서 훅·스크립트를 `corepack pnpm`으로. ② `graph_scene`(숨은 문항)·L4 `guide`·준비된 보기 물음(D-056)·판끼리 칸 키 검사(`removedSlots`)는 아직 없다 — 각 이슈(그래프·M5·대화 엔진·v2)에서. ③ 시험 스냅샷은 `vitest -u`로 바로 고쳐질 수 있다 — v1을 고쳐 통과시키지 않는다는 규칙을 기계로 막으려면 harness:check에 "배포한 판 파일·스냅샷은 바뀌면 실패"를 더할지.
- 물을 것: PR 꾸러미.

## 2027-01-01 · #116 · SC-13 내 계정 · SC-14 탈퇴 확인 · 동의서 보기(/account/consent)

- 한 것: `/account`(동의 읽기 줄 + [모든 기기에서 로그아웃] + [탈퇴와 전체 삭제]), `/account/consent`(SC-03 본문 보기 모양, 돌아가기 하나), `/account/delete`("탈퇴" 입력 → DELETE /api/v2/me). 가드에 `logoutAll`·`withdrawn`·`allowOutdatedConsent`·`canShow`(그릴 때 판도 봄). 탈퇴 흐름은 `lib/account.ts` `submitWithdraw`. 스펙 12, 스펙 10 AC-10.5 화면 쪽 고침(401 = 만료, 우영).
- 상태: PR (feat/116-account-screens → dev), 🔴. 검증 전부 통과(백엔드 162·화면 unit 98·스토리 36, harness:check). harness:screen 4장면 310·375·310-font120 ✓, 1280은 셸 7개만 ✗(#104). 넣어 본 결함 17개 중 16개 빨강 — 못 잡은 1개: 탈퇴 page.tsx의 `allowOutdatedConsent` 빼기(꾸러미 1번). invariant-reviewer(Opus 5.5) 중 3 고침·하 2, screen-evaluator(Sonnet 5.6) 2 고침.
- 다음: 우영 확인(꾸러미 + 이해 확인 3문제). 합쳐지면 #157에서 #116 체크.
- 발견: ① 탈퇴 401 뒤(그리고 원래 만료 뒤) 다른 탭은 이유 없는 logout 알림을 받아 "로그아웃했어요"를 본다(`auth-guard.ts` verify 401의 broadcast에 reason 없음) — 만료 문구로 맞출지. ② 1280 셸 44px 미만 7개 네 번째(#104). ③ `/tmp/pnpm-shim` 또 씀. ④ 셸 명령 속 `env` 글자 훅 막음 세 번째 — `/miru-reflect` 후보. ⑤ `harness:screen --mock`에 `?state=`를 못 줘 시안의 상태별(sc03 view 등) 그림을 기본 상태와만 비교함. ⑥ page.tsx 배선(AuthGate 옵션)을 보는 시험 틀이 없다.
- 물을 것: PR 꾸러미.

## 2027-01-01 · #111 · 로그아웃 /auth/logout · 모든 기기 로그아웃 API-04 · 세션 쿠키 Max-Age 뺌

- 한 것: #116을 시작하다 API-04가 없는 것을 찾음 — #111은 PR 없이 닫혀 있었다 → 다시 열고 먼저(우영). `POST /api/v2/auth/logout-all`(requireSession → requireCsrf, 내 세션 모두 `revoked_at`, 204 + 쿠키 지우기 + Clear-Site-Data). API-03을 `/auth/logout`으로 옮김(우영: 원본대로, 스펙 02의 12-31 "지금 코드 경로"를 바꿈), 옛 `/logout`은 404. 로그아웃 204(가입 대기만 있어도)에 Clear-Site-Data. `setSessionCookie`에서 `maxAge` 뺌(D-041). 화면 호출 2곳 경로. 스펙 11, 스펙 02·04·06·09 경로·글 맞춤.
- 상태: PR (feat/111-logout-all → dev), 🔴. 검증 전부 통과(백엔드 162·화면 84). 넣어 본 결함 8개 모두 빨강. invariant-reviewer(Opus 5.5) 중 2·하 3 모두 고침.
- 다음: 우영 확인(꾸러미 + 이해 확인 3문제). 합쳐지면 #157에서 #111 체크 → #116(SC-13·SC-14). #116 정한 것(댓글): SC-13 동의 줄은 시안대로 날짜·판 없이. [모든 기기에서 로그아웃]은 `/api/v2/auth/logout-all`(JSON 헤더 + 위조 방지 값), 204·401 모두 끝난 것으로 보고 `/logged-out`으로.
- 발견: ① 셸 명령 속 `env` 글자를 비밀값 훅이 또 막음(두 번째, #109) — 시험 파일 편집은 편집 도구로. `/miru-reflect`에서 훅이 명령 글자가 아니라 읽는 파일 이름을 보게 할지. ② `/tmp/pnpm-shim` 또 씀(여섯 번째). ③ 아래 2026-12-28 하네스 구축 기록의 "로그아웃 경로가 `/api/v2/logout`" 발견은 이것으로 해결.
- 물을 것: PR 꾸러미.

## 2027-01-01 · #115 · 탈퇴 API-25 — 한 줄 DELETE, FK가 모든 학생 표를 지움

- 한 것: `src/account/account.ts`(`deleteAccount` = `DELETE FROM users` 한 줄, 나머지는 ON DELETE CASCADE — 5-9) + `DELETE /api/v2/me`(requireSession → requireCsrf, 204 + Clear-Site-Data + 쿠키 지우기, 판 검사 없음 — D-074). 시험은 학생 표를 D1에서 읽고(`pragma_table_list`), 학생 번호 없는 표는 목록으로 못 박아 분류 안 된 새 표·주인 칸만 비우는 표를 잡는다. 합성 줄 도우미를 `schema.test.ts` → `test/rows.ts`로 옮김(글자 그대로). 스펙 10.
- 상태: PR (feat/115-account-delete → dev), 🔴. 검증 전부 통과(백엔드 150·화면 84). 넣어 본 결함 9개 모두 빨강. invariant-reviewer(opus) 중 2·하 3 — 4개 고침, [2](Clear-Site-Data 출처)는 같은 출처 rewrite라 해당 없음(이유 계획에).
- 다음: 우영 확인(꾸러미 + 이해 확인 3문제). 합쳐지면 #157에서 #115 체크 → #116(SC-14 화면)이 이 API를 부른다: 본문 없는 DELETE에도 JSON 헤더(415), 401은 성공으로 본다, 끝나면 `/logged-out?state=withdrawn`.
- 발견: ① D1은 `sqlite_master`와 `pragma_table_info(name)`를 묶은 질의를 `SQLITE_AUTH`로 막는다 — 표마다 `pragma_table_info(?)`로. ② `/tmp/pnpm-shim` 또 씀(다섯 번째).
- 물을 것: PR 꾸러미.

## 2027-01-01 · #114 · 15분 무활동 자동 로그아웃과 13분 경고(OV-01)

- 한 것: `lib/idle.ts`(시계 `miru.lastActive` 숫자 하나, 13분 경고·15분 끝, 끝난 시계는 활동으로 안 살아남, 탭마다 1초마다 같은 숫자를 읽어 공유). `AuthGuard`에 `autoLogout`(지우기→알리기→서버 요청, 기다리지 않음)과 열 때·뒤로 가기·탭 복귀의 시계 검사(`/me`만 부르고 개인 화면은 안 만듦), `reason: 'auto'` → `/logged-out?state=auto`. AuthGate에 활동 감지(`_components/idle-activity.ts`)와 경고 창(`idle-warning.tsx`, 뒤는 흐림 + `inert`). 시계 거는 곳: SC-01·SC-02 로그인 버튼, SC-03 처음 가입 동의 성공. SC-03 새 판은 활동만 셈. 스펙 09(+ 08 한 줄).
- 상태: PR (feat/114-idle-logout → dev), 🔴. 검증 전부 통과(백엔드 142·화면 84·스토리 27). 넣어 본 결함 7개 모두 빨강. invariant-reviewer(opus) 상 2·중 1·하 5 — 6개 고침(시험 먼저), [3]은 후속 #179, [8]은 남김.
- 다음: 우영 확인(꾸러미 + 이해 확인 3문제). 합쳐지면 #157에서 #114 체크. #179(로그인 시작 때 남은 세션 끊기)는 순서표 #157에 아직 없다 — 넣을 자리를 우영이 정할 것.
- 발견: ① React 배선(이벤트 리스너·`inert`·`router.replace`)을 시험할 틀이 없다(#113 ①과 같음, 두 번째) — 스토리에서 fetch·저장소를 가짜로 바꾸는 도우미를 만들 때. ② 공통 껍데기 1280 로고·푸터 44px 미만(세 번째, #104). ③ 맨 `pnpm`이 없는 셸 문제로 `/tmp/pnpm-shim`을 또 씀(네 번째) — `/miru-reflect`에서 훅을 `corepack pnpm`으로. ④ 지표(경고 뒤 [계속하기] 비율 등, D-024)를 셀 서버 숫자 표가 없다.
- 물을 것: PR 꾸러미.

## 2027-01-01 · #113 · SC-01 로그인 · SC-02 로그아웃 완료 화면을 시안대로

- 한 것: `/login` 다시 그림(갈림길 그림·손글씨 제목·겹밑줄, 오류 코드를 시안 두 문구로 묶음, not_invited 노란 띠 + 다른 계정 버튼, 누르면 로딩·뒤로 가기에서 풀림, 공용 PC 안내 둘째 줄은 우영 결정으로 뺌). 새 `/logged-out`(직접·auto·expired·withdrawn, `/me`가 200이면 `/`로, `pagehide`에서 문구 거둠). 로그아웃·401 만료·다른 탭 로그아웃 → SC-02(AuthGate·SC-03 새 판). `Alert` error·warn·neutral, `hw-title` 줄높이 1.1. 스펙 08(+ 06 두 줄), design-system에 "오류 띠는 탈퇴 버튼 규칙과 별개".
- 상태: PR (feat/113-login-logout-screens → dev), 🔴. 검증 전부 통과(백엔드 142·화면 64·스토리 25). 넣어 본 결함 6개 모두 빨강. invariant-reviewer(opus) 중 2·하 4 — 4개 고침, 2개 남김(이유 계획에). screen-evaluator(Sonnet) 통과, 하 5.
- 다음: 우영 확인(꾸러미 4개 + 이해 확인 3문제). 합쳐지면 #157에서 #113 체크. OV-01(15분 자동 로그아웃)은 `/logged-out?state=auto`로, #116(탈퇴)은 `?state=withdrawn`으로 보내면 된다.
- 발견: ① 화면 배선(`router.replace`·`pageshow`·`pagehide`)을 시험할 틀이 없다 — 스토리에서 fetch를 가짜로 바꾸는 도우미를 만들면 SC-02·SC-03·AuthGate 배선을 덮을 수 있다. ② 공통 껍데기 1280의 로고(80×32)·푸터 링크가 44px 미만(#110 ⑤와 같음, 두 번째) — #104 쪽에서 고칠 것. ③ 공통 Button 글자가 시안보다 굵어 보임(같은 600). ④ 커밋 훅·`pnpm check`가 맨 `pnpm`을 찾아 corepack만 있는 셸에서 실패(세 번째, `/tmp/pnpm-shim`으로 PATH에 둠) — `/miru-reflect`에서 훅을 `corepack pnpm`으로 바꿀지.
- 물을 것: PR 꾸러미.

## 2027-01-01 · #112 · 테스트 참여자 허용 목록(not_invited) + CI 문서 범위(#176)

- 한 것: 콜백이 ID 토큰 검사 뒤, 학생 줄·가입 대기 쿠키 전에 허용 목록 대조(`auth/invite.ts`: `email_verified === true`, 공백 제거·소문자·SHA-256, `TESTER_EMAIL_SHA256` 쉼표 목록). 없으면 `/login?error=not_invited`, 남은 다른 학생 세션·가입 대기 쿠키도 지움(`dropLeftovers`). scope `openid email`. 목록 없으면 닫힘. 비밀값 이름 `secrets.required`·`.dev.vars.example`. 로그인 문구 `not_invited`. 운영 절차 `docs/ops/remove-tester.md`(즉시 끊기 = 모든 세션 폐기). 스펙 `docs/spec/07-tester-allowlist.md`. 따로 CI PR #176: 문서만 바뀐 PR은 설치·린트·타입·테스트·빌드를 건너뜀(푸시는 늘 전체).
- 상태: PR (feat/112-tester-allowlist → dev), 🔴. 검증 전부 통과(백엔드 142·화면 50). 넣어 본 결함 6개 모두 빨강. 독립 리뷰(opus) 중 1·하 4 모두 고침/반영(우영 결정 2개). CI PR #176 🔴, 리뷰(opus) 중 2·하 4 모두 고침.
- 다음: **`TESTER_EMAIL_SHA256`을 staging·운영에 넣기 전에는 배포가 멈춘다**(secrets.required) — 값 넣기는 #153 Actions로(우영). 이제 `SIGNUP_COOKIE_SECRET`을 넣을 조건(허용 목록 + SC-03)이 다 찼다. 합쳐지면 #157에서 #112 체크.
- 발견: ① 가짜 Google 토큰을 만드는 코드가 시험 파일 셋에 따로 있다(auth-callback·signup-consent·tester-allowlist) — 다음에 로그인 시험을 고칠 때 helpers로 모을 것. ② CI 문서 범위는 실제 Actions에서 아직 안 돌려 봄 — 다음 문서 PR 로그에서 건너뛴 단계가 skipped인지 볼 것.
- 물을 것: PR 꾸러미.

## 2027-01-01 · #110 · SC-03 가입 동의 화면 — 처음 · 새 판

- 한 것: `/consent`(AuthGate 밖, 로고만 껍데기, 손그림 없음). `/me` 401 → 처음 가입 [동의하고 시작하기]/[동의하지 않고 나가기], outdated → 새 판 안내 + [동의하고 계속하기]/[로그아웃]/[탈퇴하기 → /account/delete], current → `/`. 흐름은 `lib/consent.ts`(나가기 실패면 나간 척 안 함 — 공용 PC에 가입 대기 쿠키가 남지 않게). `apiWrite` csrfToken `string | null`(가입 대기만 null). AuthGuard `needs-consent`(me 비움) + `redirectTarget`. 로그인 오류 `signup_expired`. 화면 판 상수를 서버 파일과 글자로 비교하는 시험. 스펙 `docs/spec/06-consent-screen.md`.
- 상태: PR (feat/110-consent-screen → dev), 🔴. 검증 전부 통과(백엔드 132·화면 50·스토리 5). 넣어 본 결함 4개 모두 빨강. invariant-reviewer(opus) 중 1 고침·중 1 꾸러미·하 5(1 고침, 4 이유 계획에), screen-evaluator 지적 반영.
- 다음: 우영 확인(꾸러미). 합쳐지면 #157에서 #110 체크. 이 PR 뒤 `SIGNUP_COOKIE_SECRET`을 넣을 조건 중 "SC-03 화면"이 채워진다(허용 목록 D-048은 남음).
- 발견: ① 서버가 AI 호출·쓰기 때 동의 판을 보지 않는다(판 확인은 /me·동의 경로뿐) — aiGateway 이슈 완료 조건에 "판이 옛것이면 외부 호출 0번". ② #116: `/account/delete`는 outdated 학생도 들어가야 한다(AuthGate 돌려보내기 밖). ③ 판을 올리는 배포 때 Workers·Vercel 사이 422 — 판을 처음 올리는 이슈에서 순서. ④ 만료 세션 쿠키 + 가입 대기에서 logout이 403(보통 콜백이 지움). ⑤ 공통 껍데기 1280에서 로고·푸터 링크가 44px 미만(harness:screen ✗, #104 것). ⑥ 스토리북은 `components`·`_components`만 읽어 `app/` 옆에 스토리를 둘 수 없다.
- 정함(2027-01-01 우영): 꾸러미 5개 모두 추천대로(스펙 06 정한 것 4~8). #138 완료 조건에 판 확인 테스트를 더함.
- 물을 것: 없음. 이해 확인 3문제 답을 단 뒤 합침.

## 2027-01-01 · #108 · README를 지금 설계로 다시 씀

- 한 것: README를 36문항(D-055-3)·버튼 네 개(D-001)·정리 확인·내 답변·면접 연습·모티베이션 그래프(D-052)·D-074·D-075 기준으로 다시 씀. 화면 흐름 캡처 6장(docs/design), 큰일 4가지 표, 일부러 만들지 않는 것, 하네스 안내, 순서표 #157 링크. 옛 "40→35문항", "외부 전송을 거절해도 끝까지"(D-074와 어긋남), v1 학과 사용 이야기·측정 계획(근거 문서 없음)은 뺌.
- 상태: PR (docs/108-readme → dev), 🟡. 검증 전부 통과. invariant-reviewer(Sonnet) 지적 5개 모두 고침.
- 다음: 우영이 읽고 확인. 합쳐지면 #157에서 #108 체크.
- 발견: ① adr 요약의 DC-06이 옛 표현(주인·줄 번호) — #107 결정(주인·표·줄·열)으로 맞출 것. ② adr 요약에 "D-055-3 문항 36개" 줄이 없다. ③ D-044 "넷뿐"은 탈퇴(DC-08)·답변 문장 빼기(D-045-3)를 빼고 말한다 — 문장 범위가 "저장하지 않은 대화"임을 adr에 적을지.
- 물을 것: PR 꾸러미.

## 2027-01-01 · #107 · 학생 글 잠그기 — sealText·openText·열쇠 확인값

- 한 것: `src/crypto/` 셋. `sealText`(AES-256-GCM, 새 12바이트 IV, `v1:`+base64url) / `openText` / `aadOf`(주인|표|줄 UUID|열 이름, 길이 접두). 잠글 열쇠(`SealKey`)는 `sealKeyFor`가 `key_canaries` v1을 풀어 본 뒤에만 줌 → 실패면 `KeyError` → 503 `KEY_UNAVAILABLE`(학생 글 쓰기만). `Sealed<'표.열'>`이라 다른 칸용 암호문·평문은 저장소 자리에 못 들어감. CryptoKey·확인 통과는 isolate마다 한 번(실패는 기억 안 함). 풀기 실패 기록은 `{result, table, key_version}`만(`log.ts` 허락 키 2개 더함). 비밀값 이름 `TEXT_KEY_V1`(base64 32바이트, 모든 환경 같은 이름). 스펙 `docs/spec/05-text-crypto.md`.
- 상태: PR (feat/107-text-crypto → dev), 🔴. 검증 전부 통과(백엔드 132·화면 35). 넣어 본 결함 14개 + 타입 1개 모두 빨강. 독립 리뷰(opus) 중 3·하 4 중 5개 고침.
- 다음: **운영·staging·로컬에 `TEXT_KEY_V1`을 넣는 것은 우영** — 로컬에서 만들고 사본 두 곳 확인 뒤(D-073-4) 넣는다. `secrets.required`에 이름을 더해서, 값 없이 `wrangler.jsonc`로 배포하면 wrangler가 멈춘다(리뷰 [1], 지금 CI는 health Worker dry-run만). **확인값 줄을 만드는 도구가 없다**(`makeCanary`만 있음) — 학생 글 쓰기 API를 운영에 내기 전에 필요(06 G1). 합쳐지면 #157에서 #107 체크.
- 발견: ① 읽기 길의 열쇠 오류(`KeyringError`)·풀기 오류(`TextOpenError`)는 지금 500 — 읽기 API 이슈에서 503 "잠시 열 수 없어요"로(API-21). ② 결함 넣기 스크립트가 `git checkout`으로 되돌려 커밋 안 한 수정까지 지움(다시 적용함) — 결함 넣기는 커밋 뒤에. ③ gitleaks 로컬 없음.
- 물을 것: PR 꾸러미.

## 2027-01-01 · #109 · 가입 동의 흐름 — 동의 전에는 학생 줄 0, 서명한 가입 대기 쿠키

- 한 것: 콜백은 처음 온 계정에 학생 줄·세션 없이 `__Host-miru_signup`(HMAC 서명 Google 번호 + 만료, Max-Age 없음, SameSite=Strict) + 302 `/consent`. 이 브라우저에 남은 앞 학생 세션은 끊고 지움. `PUT /me/consent {version}`: 가입 대기면 D1 batch 한 번(학생 줄 `ON CONFLICT(google_sub)` + 세션), 세션이면 판·시각만(CSRF), 둘이 함께 오면 401. `/me` = `{loggedIn, consent: current|outdated, csrfToken}`. 로그아웃이 가입 대기 쿠키도 지움. `CONSENT_VERSION='2026-12-28'`. 스펙 `docs/spec/04-signup-consent.md`.
- 상태: PR #171 (feat/109-signup-consent-2 → dev), 🔴. #170은 첫 커밋의 시험용 가짜 비밀값을 CI gitleaks가 잡아 닫고 커밋 하나로 다시 올림(force push 금지). 검증 전부 통과(백엔드 120·화면 35). 넣어 본 결함 11개 모두 빨개짐. 독립 리뷰(opus) 상 1·중 2 고침(우영 결정), 하 2개 남김(이유 계획에).
- 다음: **`SIGNUP_COOKIE_SECRET`(32자 이상)은 초대 허용 목록(D-048)과 SC-03 화면이 합쳐진 뒤에 staging·운영에 넣는다(우영).** 그 전까지 새 계정은 `signup_not_ready`로 닫혀 있다. `secrets.required`에 이름을 더해서 배포 때 빠진 값을 wrangler가 막는지는 확인 못 함. 합쳐지면 #157에서 #109 체크 → #110·#112·#138.
- 발견: ① 세션 쿠키가 `maxAge`(7일)를 가진다 — API-02 발췌는 "Max-Age 없음(D-041)". 세션 이슈에서 볼 것. ② 화면 `login-error.tsx`의 `signup_not_ready` 문구("아직 새 계정을 만들 수 없어요…")는 이제 비밀값이 없을 때만 나온다 — SC-03 이슈에서 다시 볼 것. ③ 가입 대기 쿠키 하나로 10분 안 세션 여러 개 가능(값을 빼내야 함, 과해서 둠). ④ 셸 명령 속 `env` 글자를 비밀값 훅이 막아 시험 파일 편집은 편집 도구로(우회 안 함). 커밋 훅의 `pnpm` PATH 문제는 그대로(/tmp shim).
- 물을 것: PR 꾸러미.

## 2027-01-01 · #106 · 1차 표 16개 + DB가 거절해야 하는 것을 진짜 D1에서 시험

- 한 것: `0002_users_align.sql`(users·login_sessions를 STRICT·ms·동의 NOT NULL로 다시 만듦, 기존 줄 비움 — M2 한 번뿐) + `0003_first_tables.sql`(05 14절 DDL 그대로). `schema.ts` 16표는 타입용, `[AC-1.2]`가 이름·타입·NOT NULL을 진짜 D1과 비교. 15-2 각 줄·UK①④·지우기 S1·S4·S5 시험 23개(거절한 CHECK 식·UNIQUE 칸까지 봄). Google 콜백은 처음 온 계정을 만들지 않음(`/login?error=signup_not_ready`, #109 전까지). `harness:check migrations`(부모 표 DROP·RENAME·DELETE FROM, DROP COLUMN, 기존 마이그레이션 고치기 금지). `db:generate`는 실패하게. 스펙 `docs/spec/03-first-schema.md`.
- 상태: PR (feat/106-first-schema → dev), 🔴. 검증 전부 통과(백엔드 103·화면 35). 넣어 본 결함 5개 모두 빨개짐. 독립 리뷰(opus) 지적 7개 중 6개 고침, 1개(staging 적용 순서) 우영 확인.
- 다음: 합쳐지면 순서표 #157에서 #106 체크 → #107·#109 시작 가능(선행 #106).
- 발견: ① staging D1에 0002를 적용하면 시험 계정이 0이 되고 #109 전까지 아무도 로그인 못 함 — #109와 같은 배포에서 "워커 → 마이그레이션" 순서 추천. ② 05 설계 문서 1절 `login_sessions`를 코드 모양(id UUID + token_hash + expires_at)으로 고칠 것(우영, `.design/`). ③ 이슈 #106 예시 "다른 대화의 학생 말을 칸 초안이 가리키면 DB가 거절한다"는 DDL(단일 칸 FK, DC-34)로는 못 막음 — 칸 담기 코드(각 이슈)의 일. ④ 커밋 훅이 `pnpm`을 PATH에서 찾는다 — corepack만 있는 셸에서는 실패(우회하지 않고 PATH에 shim을 둠).
- 물을 것: PR 꾸러미.

## 2026-12-31 · #105 · 서버 뼈대(요청 번호·같은 404·보안 헤더·쓰기 검사 순서·허락 키 기록)

- 한 것: `createApp` 한 곳에서 requestId → accessLog → securityHeaders → onError → originCheck(403→415) → 라우트. 오류 한 모양 `{error:{code,message,request_id}}`, `notFound()` 하나. `log.ts` 허락 키 + 값 모양 검사, 요청마다 한 줄(경로 틀만). Google `console.error` 3줄 → 결과 코드(eslint-disable 0). Zod strict `validateJson`(422는 칸·규칙 이름만). `/ops/health` 자리(전용 토큰). 경로 목록 시험(34개 + 예외 2). `/`·`/health` 지움. 화면 `apiWrite`는 늘 JSON 헤더. 스펙 `docs/spec/02-server-skeleton.md`.
- 상태: PR (feat/105-server-skeleton → dev), 🔴. 검증 전부 통과(백엔드 79·화면 35). 독립 리뷰(opus) 지적 6개 고침, 1개 우영 확인.
- 다음: 순서표 #157.
- 발견: ① AC 번호가 스펙 파일마다 1부터라 겹친다(스펙 01 AC-3.2 ↔ 02 AC-3.2) — 화면 시험은 `[BR-110]`으로 피함. 스펙 README에 파일 번호를 붙일지(예 `AC-02-3.2`) 정할 것. ② 첫 전체 `pnpm test`에서 시간 초과 2개(다시 돌리면 통과) — 또 나면 원인 보기. ③ `invocation_logs = false`·`redact_query_string`(5-5·모듈9 L-6), 본문 한도 16KB(5-1 7번), 로그아웃 204의 `Clear-Site-Data`(API-03) — 운영·각 이슈에서. ④ 파일 이름 `env.ts`·셸 명령 속 `env`를 비밀값 훅이 막는다(우회 안 함, `app-env.ts`로).
- 물을 것: PR 꾸러미 2개(쓰기 메서드의 목록 밖 경로가 403·415여도 되나 / I6 같은 404에서 request_id만 달라도 되나).

## 2026-12-31 · 하네스 · AI 리뷰 강도를 위험도에 맞춤(토큰)

- 한 것: 🔴 opus · 🟡 sonnet 한 번 · 🟢 리뷰어 없음(새 화면만 screen-evaluator). 리뷰어는 받은 검사 결과·캡처를 다시 돌리지 않음(캡처는 마지막 커밋 뒤에 찍은 것만). 이슈 하나 = 세션 하나. CodeRabbit 자동 리뷰 끔. 🟢의 구멍을 pr-risk 규칙으로 메움: 시험 폴더의 기존 파일에서 줄을 지우거나 바꾸면 🟡, 화면에서 주소·이동·동적 링크를 다루면 🟡.
- 상태: PR (chore/review-cost → dev), 🔴. harness:check·harness:test 통과.
- 다음: 합쳐지면 #104 PR(#166)부터 새 강도로. 다음 이슈는 새 세션에서.
- 발견: "로그아웃 뒤 같은 탭에 앞 학생 글이 0건" 동작 시험이 없음 — 모듈 변수·전역 상태에 남는 글은 pr-risk 패턴으로 못 잡는다(리뷰어). 첫 학생 글 화면(SC-06/07) 이슈에서 시험으로.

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

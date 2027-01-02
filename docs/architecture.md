# 아키텍처 — 층, 의존 방향, 폴더

> 원본: `.design/02_내부설계/02_비즈니스_로직.md` 1~2절(층·폴더·코드 vs AI), 5절(트랜잭션), `08_클래스_설계.md`, `.design/02_내부설계/07_보안_설계_설명.md`.

## 전체 모양

```
브라우저 ──> Vercel(Next.js 정적 파일) ──rewrite /api/v2/*──> Cloudflare Workers(Hono) ──> D1
                                                                     └── aiGateway ──> OpenAI (한 곳)
```

- **학생 글을 다루는 코드는 Workers 한 곳뿐**이다. 화면은 정적 내보내기, Vercel에는 서버 코드·Server Actions·비밀값이 0개다(D-070-2).
- 화면 → 서버 경로는 모두 `/api/v2/...`. 개발 중에는 `next.config.ts` rewrite가 `BACKEND_URL`로 넘긴다.

## 서버 의존 방향 (위 → 아래로만)

```
routes (Controller: 입력 검사 → 서비스 → 응답 모양)
  └─> services (talk · wrapup · answers · consent · account · graph)
        ├─> policy 순수 함수 (turnPolicy · guard · progress · context)   ← DB·AI·시계 모름
        ├─> repo (SQL 묶음 만들기) ─> D1
        ├─> aiGateway (밖으로 나가는 한 곳) ─> settings · limits ─> OpenAI
        └─> crypto (sealText · openText · canary)
catalog (문항 파일) ─> policy 에서만 읽음
shared (clock · ids · errors · batch · log)  ← 누구나
```

**자동으로 막는 규칙** (`apps/backend/eslint.config.mjs`, 어기면 lint 실패 + 고치는 법 안내):

| 규칙                                                                                                      | 왜                                                                                                                   |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `policy`·`turnPolicy`·`guard`·`progress`·`catalog`는 `repo`·`aiGateway`·`crypto`·`db`를 import하지 않는다 | 순수 함수라야 1초 안에 테스트하고, AI 판단과 코드 판단이 섞이지 않는다                                               |
| `routes`는 `db`·`*.repo.ts`를 직접 import하지 않는다                                                      | Controller는 얇게. 규칙 판단은 서비스에서                                                                            |
| `fetch`는 `aiGateway/`·`auth/`·`ops/slack.ts`에서만                                                       | 밖으로 나가는 길이 하나여야 동의·한도·스위치를 한 곳에서 본다(I7, I12). `ops/slack.ts`는 고정 코드만 보낸다(스펙 34) |
| `console.*` 금지 (`logging/`만 예외)                                                                      | 학생 글이 로그로 새는 길을 막는다(I1, DC-21). `log()`는 허락된 키만 받는다                                           |

## 폴더 (파일 하나 = 일 하나)

```
apps/backend/src/
  index.ts        Hono 조립, fetch·scheduled 내보내기
  app/            requestId · safeErrors · securityHeaders · originCheck · requireSession · validate(Zod strict) · accessLog
  routes/         auth · me · questions · talk · wrapup · answer · graph · ops
  auth/           (있음) session · google · logout
  consent/        가입 동의 · 새 판 동의 (끄기 없음, D-074)
  catalog/        문항 파일 questions.v{n}.ts · 주의 항목 cautions.v{n}.ts
  progress/       상태 계산(순수) + 재료 읽기
  questions/      질문 리스트·문항 첫 판단 조립 (progress는 순수 층이라 repo를 부르는 서비스를 밖에 둔다)
  talk/           턴 진행 순서 · talk.repo.ts · 조각 나누기(순수) · 이어 하기 첫 문장(순수) · AI 재료(순수)
  turnPolicy/     prefilter · 칸 닫기 · 단계 · 턴 종류 · 진행 신호  (모두 순수)
  aiGateway/      gateway(유일한 출구) · openai(HTTP 4초) · schemas(Zod 엄격)
  guard/          AI 출력 검사(순수) · composeReply(응답 출구 하나)
  wrapup/         정리 확인 · 저장 묶음 SQL
  answers/        내 답변 · 검토
  graph/          모티베이션 그래프 (D-052)
  crypto/         textCrypto · keyring · canary
  cleanup/        7일 청소(Cron과 대화 열기가 같이 씀)
  limits/         호출 한도 · KST 날짜(순수)
  ops/            운영 점검 숫자 · 오류 세기 · Slack 알림(스펙 34)
  settings/       비상 스위치(읽기 실패 = 꺼짐)
  logging/        허락 키만 받는 기록 함수
  account/        탈퇴 묶음
  shared/         clock · ids · errors · batch(표시 찍기) · runtime-cache
```

**저장소(SQL을 만드는 곳) 파일 이름은 `<기능>.repo.ts` 하나로 고정**한다(예 `talk/talk.repo.ts`). `repo.ts`·`repo/` 폴더는 쓰지 않는다 — 경계 lint와 PR 위험도가 이름으로 저장소를 알아보므로, 이름이 갈리면 검사에서 빠지는 파일이 생긴다(2026-12-28 우영 결정). 설계 문서의 `talk/repo.ts` 표기는 `talk/talk.repo.ts`로 읽는다.

폴더는 **필요해질 때** 만든다. 빈 폴더를 미리 만들지 않는다.

## 코드가 정하는 것 vs AI가 정하는 것 (요약)

| 결정                                                                 | 누가                                   |
| -------------------------------------------------------------------- | -------------------------------------- |
| 넘긴 칸 닫기, 그만하기, 빈 칸 세 번 닫기, 닫힌 칸을 AI 재료에서 빼기 | 코드                                   |
| 이번 턴에 질문해도 되나(연속 3번 상한), 턴 종류 판정                 | 코드                                   |
| 무엇을 물을지, 받아 주는 말                                          | **AI**                                 |
| 어느 조각이 어느 칸인가                                              | **AI는 번호만**, 원문은 서버가 복사    |
| 면접 주의 해당 여부                                                  | **AI는 항목 번호만**, 문구·횟수는 코드 |
| 위험한 말 알아채기 + 도움 두 줄                                      | 코드(고정 목록·고정 문구, 기록 없음)   |
| 그래프 높이·시기                                                     | 학생이 누른 값만                       |
| 부를지 말지(스위치·동의·한도)                                        | 코드(`aiGateway`)                      |

자세한 표: `.design/02_내부설계/02_비즈니스_로직.md` 2절.

## 쓰기 = 묶음(batch) 하나

- 여러 SQL은 D1 `batch`로 "모두 되거나 모두 안 되게".
- 첫 SQL이 표시(`batch_token`)를 찍고, 뒤 SQL은 그 표시가 있을 때만 움직인다(0줄 UPDATE는 오류가 아니라서).
- 고치는 요청은 본 버전(`*_version`)을 함께 보낸다. 다르면 409, 아무것도 안 바뀜(P3).
- 쓰기 길 목록과 순서: `.design/02_내부설계/02_비즈니스_로직.md` 5절. **새 쓰기 길을 만들기 전에 거기 있는지 본다.**

## API 원칙 (원본 `01_API_목록.md` 1절)

| #   | 원칙                                                                                                                                            |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | 주소에 문항 코드·줄 번호를 넣지 않는다. 문항 코드는 헤더 `X-Question-Code`, 줄 번호는 본문 (플랫폼 로그에 "그 시각 그 문항"이 남지 않게, D-045) |
| P2  | 남의 것과 없는 것은 한 함수가 만든 같은 404                                                                                                     |
| P3  | 고치는 요청은 본 버전을 함께. 다르면 409                                                                                                        |
| P4  | AI를 부르는 API는 4개뿐(턴·관찰·검토·되묻기 시작), 모두 `aiGateway` 한 곳                                                                       |
| P5  | AI가 실패해도 200. `reply.kind='delay'`·`ai_status`로 늦음/멈춤 안내(D-075)                                                                     |

API는 34개가 전부다. 목록 밖의 경로는 404(BR-113). 새 API가 필요해 보이면 만들지 말고 우영에게 묻는다.

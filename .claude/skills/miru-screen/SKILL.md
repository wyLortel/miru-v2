---
name: miru-screen
description: MIRU 화면(SC-01~SC-21, OV-01~OV-10)을 설계 시안대로 구현하거나 검사한다. 시안 HTML·화면 설계 09·디자인 키트 13·토큰을 읽고, 구현 뒤 310/375/1280px·글꼴 120%로 시안과 나란히 캡처해 44px·대비·가로 스크롤을 자동 검사한다. "SC-04 만들어", "화면 구현", "화면 검사", "디자인대로", "/miru-screen" 요청에 사용.
---

# MIRU 화면 구현·검사

토스 앱인토스 하네스와 같은 생각: **AI가 처음부터 디자인 기준을 알고 만들고, 기계가 점검하고, 문구는 사람이 확인한다.**

## 1. 만들기 전에 읽기

1. `docs/design-system.md` (전부 — 짧다)
2. `.design/01_외부설계/09_화면_설계.md` 에서 해당 SC 절: 목적·요소·**상태 목록**·모바일·관련 BR/D. 맨 위 D-074·D-075 블록과 맨 끝 "디자인 반영" 절도.
   2-1. **상태별 캡처**: `docs/design/README.md`의 그 SC 표에 있는 PNG를 모두 Read로 본다(기본·빈·오류·모바일 등 최종 그림). 원래 프로토타입 `docs/design/prototype-pages/`도 짜임이 헷갈릴 때.
3. 시안 HTML `docs/design/app/scXX.html` 와 그 CSS(`app.css`, `hand.css`, `overlay.css`). **브라우저로 열어 본다**:
   `pnpm harness:screen --sc SC-XX --url about:blank` 를 돌리면 `.harness/screens/SC-XX/mock-*.png`가 생긴다. 이 그림을 Read로 본다.
4. `.design/01_외부설계/13_디자인_키트.md` 4절(부품과 상태), 4-1(손그림 양).
5. 용어: `.design/01_외부설계/06_용어집.md` — 화면 문구는 용어집 말만.

## 2. 만들 때

- **토큰만**: 색·여백·글자 크기는 토큰(`var(--c-…)`, Tailwind 토큰 클래스). 값 직접 쓰기 금지 → `harness:check`가 잡는다.
- 크기는 rem. 터치 44×44 이상. 310px에서 가로 스크롤 없음.
- 시안의 **모든 상태**(기본·빈·로딩·오류·409·422·모바일)를 만든다. 상태마다 어떻게 보는지(쿼리·스토리북)를 PR에 적는다.
- 부품은 `apps/client/components/ui`(shadcn) → MIRU 토큰으로 연결된 것을 쓴다. 같은 부품을 두 번 만들지 않는다.
- 학생 글이 보이는 곳: 공용 PC — 로그아웃·401 때 먼저 가린다(`auth-gate`). 기본 접힘 규칙(그래프 [내 글 보이기])을 지킨다.
- 손그림은 화면 종류별 양만(design-system 4절). 약속·오류·창에는 쓰지 않는다.
- 문구를 시안과 다르게 써야 하면 **바꾸기 전/후 표**를 PR에 넣는다. 혼자 바꾸지 않는다.

## 3. 검사

```sh
pnpm dev   # 또는 apps/backend: wrangler dev, apps/client: next dev
pnpm harness:screen --sc SC-XX --url http://localhost:3000/<경로> [--storage .harness/auth.json]
```

- 로그인이 필요한 화면: 한 번 로그인한 브라우저 상태를 `.harness/auth.json`에 저장해 `--storage`로 넘긴다(Playwright `storageState`). `.harness/`는 gitignore.
- 결과: `✓`가 아니면 고친다. 캡처 `impl-*.png`와 `mock-*.png`를 **Read로 나란히 보고** 다른 점을 목록으로 만든다(배치·간격·글자 크기·색·빠진 요소·문구).
- 남은 차이는 "일부러 다름(이유)" 또는 "고칠 것"으로 나눠 PR에 적는다.
- **새 화면**(새 `page.tsx`, 또는 시안의 상태를 처음 구현)이면 최종 확인은 `screen-evaluator` 에이전트(만든 쪽과 분리된 눈)에게 맡긴다. 이미 있는 화면의 모양만 고치면 위 검사 ✓로 끝(review-policy "AI 리뷰 강도"). 맡길 때는 마지막 커밋 뒤 찍은 캡처 경로와 커밋 해시를 넘긴다.

## 4. PR에 붙일 것

- 310 / 1280 캡처(구현·시안 나란히) — `.harness/`의 그림을 PR 댓글에 올리거나 경로 안내
- 자동 검사 결과 줄
- 상태별 확인 방법
- 문구 바꾸기 전/후 표(있으면)

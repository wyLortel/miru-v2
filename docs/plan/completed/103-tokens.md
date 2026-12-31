# #103 디자인 토큰을 화면 코드로 옮기고 shadcn 테마를 MIRU 색으로 연결하기

## 왜 (D/BR/DC 번호와 한 줄씩)

- D-051·D-068 — 흰 바탕 + 파랑 `#3f5bd8` 하나 → shadcn 기본(검정 버튼·Geist)을 MIRU 토큰에 연결한다.
- DK-01 — 토큰 한 벌: `app/tokens.css`가 `docs/design/tokens.css`와 같은 값(시험으로 고정), 부품은 역할 이름만 쓴다.
- DK-02 · 키트 1-6 — 가장 흐린 읽는 글자 `#6b7180`, 입력 테두리 `#868b97`(UI 3:1). `#868b97`은 키트 1-1·3절에 있지만 tokens.css에 빠져 있어 `--c-input-line`으로 더한다.
- D-039 — 크기는 rem(글꼴 120%), `prefers-reduced-motion`이면 움직임 0.
- 키트 2절 R8 — 손글씨(나눔손글씨 펜, SIL OFL)는 쓰는 글자만 잘라 직접 호스팅. 30px 이상 제목만.
- 키트 3절 — 버튼 PC 40·작은 32·큰 48, 모바일 44, 모서리 버튼·입력 8 · 칸·배너 12 · 카드 16 · 칩 pill.
- 키트 2절 — 다크 모드는 1차 범위 밖 → `.dark`·next-themes 뺀다.

## 범위 / 범위 밖

- 범위: tokens.css, globals.css(shadcn 변수·Tailwind @theme), layout 글꼴, sonner(next-themes 빼기), Button·Input·Textarea·Alert 크기·모양, 손글씨 서브셋, Storybook 토큰 견본.
- 범위 밖: 화면별 손그림 부품(hand.css), 로드맵 계절 팔레트(SC-05), `lang="ko"`·제목(껍데기 #104).

## 건드리는 불변조건

없음

## 테스트 이름

- `앱 토큰은 설계 토큰(docs/design/tokens.css)의 모든 값을 그대로 가진다`
- `움직임 줄이기면 움직임 시간 토큰이 모두 0이다`
- `shadcn 색 변수는 모두 MIRU 토큰을 가리킨다(oklch·hex 직접 값 없음)`
- `주 버튼 글자와 바탕 대비가 4.5 이상이다` (키트 1-6)
- `손글씨 서브셋에 hw-text.txt의 모든 글자가 들어 있다`
- 캡처: Storybook 토큰 견본·버튼·카드·칩·입력 ↔ kit.html

## 단계

1. 시험 먼저(`lib/tokens.test.ts`).
2. tokens.css, globals.css, layout, sonner.
3. Button·Input·Textarea·Alert.
4. 손글씨 서브셋 스크립트 + woff2 + OFL.
5. Storybook 견본, 캡처 비교.

## 물을 것

없음 (입력 테두리는 키트 원문 값으로)

## 결정 기록

- 2026-12-28 손글씨 글꼴 이름을 "MIRU Hand"로 — 나눔손글씨 펜은 OFL "Reserved Font Name"(Nanum…)이 있어 잘라 낸 수정본은 그 이름을 못 쓴다(OFL 3조). `--font-hw`만 설계 값과 다르고, 시험이 이 하나만 허용한다.
- 2026-12-28 `--c-input-line: #868b97` 더함 — 키트 1-1·1-6·3절 값인데 설계 tokens.css에 빠져 있음. UI 3:1(흰 위 3.41).
- 2026-12-28 `app/tokens.css`는 prettier에서 뺌 — 설계 파일과 글자 그대로 비교하려고(prettier가 `.48`→`0.48`처럼 바꿈).
- 2026-12-28 다크 모드: `.dark` 변수를 지우고 `@custom-variant dark (&:is(.dark *))`만 남김 — 부품에 남은 `dark:`가 OS 다크 설정으로 켜지지 않게(Tailwind v4 기본은 prefers-color-scheme).
- 2026-12-28 손글씨 서브셋은 시안 제목 글자 56자(12KB). 새 손글씨 제목은 `fonts/hw-text.txt`에 더하고 `scripts/fonts/subset-hw.py` 다시 — 빠진 글자는 시험이 잡는다.
- 2026-12-28 캡처 비교: Storybook `Design/Tokens` ↔ `docs/design/kit.html` (1280·375). 주 버튼 rgb(63,91,216)·8px·40px(모바일 44), 입력 #868b97·8px, 카드 16px, 손글씨 글꼴 로드 확인, 375 가로 넘침 0.
- 2026-12-28 (화면 평가 [1]) `cn`이 `text-fs-15`를 글자 **색**으로 보고 `text-primary-foreground`를 지움 → 주 버튼 글자 대비 2.96. `lib/cn.ts`(`createCn`)에 크기·모서리·그림자 이름을 알려 주고 모든 부품이 그것을 쓴다. 시험 `lib/cn.test.ts`.
- 2026-12-28 (화면 평가 [2]) 도움 칩은 Badge가 아니라 Button `variant="chip"`(36, 모바일 44, pill, fg-2, line-strong). Badge는 상태 꼬리표(24·13px·600).
- 2026-12-28 (화면 평가 [5]·리뷰 [1]) 꺼진 버튼 gray-100 바탕 + gray-400 글자(DK-02 금지 조합 제거). `aria-disabled`면 Enter·Space·클릭 모두 막음(`lib/aria-disabled.ts`).
- 2026-12-28 (화면 평가 [6]·[7]·[8]·[9]) 버튼 줄바꿈 허용 + min-h, 카드 테두리·그림자·여백 24(모바일 16)·15px, 입력 min-h 44·자리 글자 fg-mute, 위험 hover danger-ink.
- 2026-12-28 (리뷰 [2]·[4]) checkbox·tabs·badge·scroll-area의 흐린 포커스 링(ring-ring/50, 약 2.2:1)을 빼고 전역 :focus-visible 하나로. 탭 `text-foreground/60`(4.49) → fg-mute. 시험이 다시 들어오는 것을 막음.
- 2026-12-28 (리뷰 [3]) 손글씨 글꼴을 `app/fonts/`로 옮겨 상대 경로 → `_next/static/media/`(캐시됨). `/fonts/`는 no-store라 매번 깜빡였음.
- 2026-12-28 (리뷰 [5]·[6]) 움직임 줄이기 전역 0.01ms(0ms면 transitionend가 안 옴), woff2 sha256을 hw-glyphs.txt에 적어 시험이 파일까지 봄.
- 2026-12-28 Tailwind 기본 팔레트(zinc-500 등)를 harness tokens 검사가 막음 — 데모 화면의 zinc를 토큰으로 바꿈. `lang="ko"`.

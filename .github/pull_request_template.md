Closes #

## 👀 사람 검토 꾸러미

<!-- docs/review-policy.md. 위험도는 `node scripts/harness/pr-risk.mjs --base origin/dev --md` 결과를 붙인다. 내리지 않는다. -->

위험도: 🔴 must / 🟡 skim / 🟢 auto · 읽을 시간: 약 N분

### 꼭 볼 것 (최대 5개, 없으면 "없음 — 합쳐도 됩니다")

1. `file:line` — 무엇이 애매한가 / 틀리면 생기는 큰일 / 추천: … → **정할 것: 예/아니요**

### AI가 확인한 것 (안 봐도 됨)

-

### AI가 확인 못 한 것

-

---

## 무엇을

## 왜 (설계 근거)

- D-0xx:
- BR-xxx:

## 건드린 불변조건과 테스트

- I?: `테스트 이름`

## 확인한 것

- [ ] `pnpm check` / `pnpm test:typecheck` / `pnpm test` / `pnpm build`
- [ ] `pnpm harness:check`
- [ ] 화면 작업: `pnpm harness:screen` 결과와 310·1280 캡처(구현·시안)
- [ ] 독립 리뷰(`invariant-reviewer`, 화면이면 `screen-evaluator`) 지적 반영 또는 이유 기록

## DB·API 칸을 지우거나 이름을 바꿨나?

- [ ] 아니요 (예면 합치지 않는다 — DC-22, 더하기만)

## 문구를 바꿨나? (바꾸기 전 → 후)

## 🧠 이해 확인 3문제 (🔴는 우영이 답한 뒤 합친다)

<!-- 구조·원리를 묻는다. Ctrl-F로 답이 나오는 질문은 내지 않는다. 답은 접어 두고, 틀리면 다시 읽을 곳을 적는다. -->

1. 질문
   <details><summary>답</summary>답 · 다시 읽을 곳: `file:line`, D/BR 번호</details>
2.
3.

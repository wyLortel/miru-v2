---
name: miru-task
description: MIRU GitHub 이슈 하나를 계획 → 테스트 먼저 → 구현 → 검증 → 독립 리뷰 → PR까지 처리한다. "이슈 N 해줘", "#N 시작", "다음 이슈", "/miru-task N" 요청에 사용. 이슈 본문의 설계 근거(.design/ 원본 절, D/BR/DC 번호)를 읽고 그 이유를 PR에 남긴다.
---

# MIRU 이슈 처리

이 스킬은 `docs/workflow.md`의 순서를 그대로 따른다. 아래는 빠뜨리기 쉬운 것만 짚는다.

## 0. 이슈 고르기

- 번호를 받았으면 그 이슈. "다음 이슈"면:
  순서표 `gh issue view 157`(고정된 이슈)에서 체크 안 된 것 중 **← 뒤의 선행 이슈가 모두 닫힌** 가장 위 번호.
  선행이 닫혔는지는 `gh issue view <선행> --json state`로 확인한다.
- 이슈 본문의 "선행" 칸에 열린 이슈가 있으면 시작하지 말고 알린다.
- `needs-decision` 라벨은 우영이 정할 일이다. AI는 초안·틀만 만들고 결정을 대신하지 않는다.
- PR이 합쳐지면 순서표의 그 줄을 체크한다(`gh issue edit 157 --body-file …`, 다른 줄은 건드리지 않는다).

## 1. 읽기 (코드 쓰기 전, 순서대로)

1. `gh issue view <N>` — 목표, 왜, 설계 근거, 완료 조건, 범위 밖.
2. `gh issue view <N> --comments`로 댓글 **"📎 설계 원본 발췌"**를 읽는다 — 이 이슈가 읽어야 할 원본 절이 다 들어 있다(다른 컴퓨터에서도 됨). `.design/` 링크가 있는 노트북이면 발췌가 가리키는 BR·DC·API·SC를 원본에서 더 찾아볼 수 있다.
   - 문서끼리 다르면 맨 위 "D-0xx 반영" 블록 중 가장 최신이 이긴다.
3. `docs/domain/invariants.md`에서 이 이슈가 건드리는 I-번호.
4. 화면 이슈면 `docs/design-system.md` + 시안 `docs/design/app/scXX.html` + 상태별 캡처(`docs/design/README.md` 표).
5. 관련 기존 코드(`apps/...`). 이미 있는 것을 다시 만들지 않는다.

## 2. 계획 파일

`docs/plan/active/<N>-<짧은이름>.md` (형식: workflow.md 1절). 특히:

- **왜** 칸: 이슈의 D/BR/DC 번호마다 "그래서 코드에서 무엇을 하나" 한 줄.
- **테스트 이름**: 한국어 문장, 완료 조건과 1:1.
- **물을 것**: 설계가 비었거나 서로 다른 곳. 있으면 **여기서 멈추고 우영에게 묻는다**(AskUserQuestion, 추천안 포함).
- 파일 5개 이상·DB 변경·새 화면이면 계획 요약을 보여 주고 확인받은 뒤 진행.

## 3. 브랜치

```sh
git fetch origin && git switch -c feat/<N>-<짧은-이름> origin/dev
```

## 4. 테스트 먼저 → 구현

- 백엔드 테스트는 `apps/backend/test/`의 기존 모양을 따른다(vitest-pool-workers, 진짜 로컬 D1, `apply-migrations.ts`).
- 테스트를 먼저 실패하게 쓰고 → 구현 → 통과.
- 고칠 때마다 훅이 prettier·eslint를 돌린다. 경계 규칙 메시지가 나오면 "고치는 법"대로 고친다. 규칙을 끄지 않는다.
- 학생 글 시험 데이터는 **합성**만(D-048-4). 실제 학생 말·이름 금지.

## 5. 검증

```sh
corepack pnpm check && corepack pnpm test:typecheck && corepack pnpm test && corepack pnpm build && corepack pnpm harness:check
```

(`pnpm`이 PATH에 있으면 `corepack` 없이.) 화면 이슈면 `/miru-screen <SC>`도.
실패를 숨기지 않는다. 고칠 수 없으면 무엇이 왜 실패하는지 PR과 progress.md에 쓴다.

## 6. 위험도 → 독립 리뷰 → 검토 꾸러미 (`docs/review-policy.md`)

1. 커밋한 뒤 `node scripts/harness/pr-risk.mjs --base origin/dev`로 위험도(🔴/🟡/🟢)를 본다. **기계가 정한 등급을 내리지 않는다.**
2. 400줄 또는 20파일을 넘으면 나눌 수 있는지 먼저 본다(따로 합쳐도 되는 단위).
3. Agent 도구로 `invariant-reviewer`를 부른다(모든 PR). 프롬프트에 이슈 번호, 계획 파일 경로, `git diff origin/dev...HEAD`, pr-risk 결과를 준다. 화면 이슈면 `screen-evaluator`도.
4. 지적을 고친다. 상·중 지적은 "고침" 아니면 꾸러미의 "꼭 볼 것"에 반드시 넣는다(빼서 가볍게 만들지 않는다).
5. **검토 꾸러미**를 만든다 — review-policy.md의 형식. 리뷰어의 "사람에게 넘길 것" + 고치지 않은 지적 + 확인 못 한 것만, 최대 5개, 질문은 예/아니요로 답할 수 있게 + 내 추천. 5개를 넘으면 PR을 나누거나 먼저 묻는다.

## 7. PR

- 커밋: `feat(<영역>): <영어 제목> (#N)` + 본문에 Co-Authored-By 줄.
- `git push -u origin feat/<N>-...` → `gh pr create --base dev --body-file <파일>`. 본문은 `.github/pull_request_template.md` 순서, **맨 위에 검토 꾸러미**와 `pr-risk.mjs --md` 결과.
- 라벨: 🔴 `review:must` / 🟡 `review:skim` / 🟢 `review:auto` (`gh pr edit <번호> --add-label …`).
- 리뷰어 원문은 PR 댓글로 접어서 남긴다(`<details>`).
- "우영이 보면 좋을 곳"(공부 포인트)은 꾸러미와 따로, 맨 아래에 2~3개.
- PR은 등급과 상관없이 우영이 합친다. AI는 합치지 않는다(훅이 막음). PR 링크와 검토 꾸러미를 보여 주고 멈춘다.

## 8. 끝

- `docs/progress.md` 맨 위 인계 기록.
- 우영에게: PR 링크, **위험도와 "꼭 볼 것" 개수**, 한 줄 요약, 확인 못 한 것. 🟢면 "확인할 것 없음, 합쳐도 됩니다"라고 분명히 말한다.

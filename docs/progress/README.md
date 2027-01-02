# 진행 기록 (세션 인계) — PR 하나 = 파일 하나

> **왜 파일을 나누나**: 예전에는 모든 PR이 `docs/progress.md` 맨 위에 블록을 더했다.
> 그래서 PR 하나가 dev에 합쳐질 때마다 열려 있던 다른 PR이 모두 같은 줄에서 충돌했다(2027-01-01, PR #186~#194).
> 이제는 PR마다 **새 파일 하나**를 더한다. 서로 다른 파일이라 충돌하지 않는다.

- 새 인계 기록: `docs/progress/YYYY-MM-DD-<이슈번호>.md` (예: `2027-01-02-122.md`). 이슈가 없으면 `YYYY-MM-DD-<짧은이름>.md`.
- 회고: `docs/progress/YYYY-MM-DD-reflect.md` (다음 회고의 시작점).
- 열린 PR이 dev를 받다가 `docs/progress.md`가 충돌하면: `git checkout origin/dev -- docs/progress.md`로 dev 판을 받고, 내 블록은 새 파일로 옮긴다.
- 같은 PR에서 고치면 그 파일만 고친다. **남의 파일과 `docs/progress.md`는 고치지 않는다**(훅이 `docs/progress.md` 편집을 막는다).
- 세션을 시작하면 이름이 가장 늦은 파일 2~3개를 읽는다(`ls docs/progress/20*.md | sort -r | head -3`). 같은 날 안의 순서는 뜻이 없으니 같은 날짜 파일은 모두 본다. 세션 시작 훅이 가장 늦은 것을 보여 준다.
- 2027-01-01까지의 기록은 [../progress.md](../progress.md)에 그대로 있다(읽기만).

형식:

```
## YYYY-MM-DD · #이슈 · 한 줄 요약

- 한 것:
- 상태: (PR #, 테스트 통과 여부)
- 다음:
- 발견: (범위 밖에서 본 것 — 손대지 않음)
- 물을 것:
```

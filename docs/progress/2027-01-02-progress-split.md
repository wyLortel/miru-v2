## 2027-01-02 · 하네스 · 인계 기록을 PR 하나 = 파일 하나로 나눈다

- 한 것: 새 인계 기록은 `docs/progress/YYYY-MM-DD-<이슈>.md` 새 파일에 쓴다(`docs/progress/README.md`). `docs/progress.md`는 2027-01-01까지의 기록으로 두고 읽기만(guard-files 훅이 편집을 막는다). 세션 시작 훅은 가장 늦은 파일을 보여 준다. AGENTS.md·workflow·miru-task·miru-reflect·review-policy·adr README의 "progress.md"를 새 곳으로 바꿨다.
- 왜: 모든 PR이 `docs/progress.md` 맨 위 같은 줄에 블록을 더해, PR 하나가 합쳐질 때마다 열린 PR이 모두 충돌했다(PR #186~#194에서 매번, 우영이 고쳐 달라고 함). 서로 다른 파일이면 git이 충돌로 보지 않는다. `.gitattributes`의 `merge=union`은 GitHub 합치기 버튼이 따르지 않아 버렸다.
- 상태: PR (chore/progress-per-file → dev), 🟢/🟡(훅 변경).
- 다음: 열린 PR(#191~#194)은 dev를 받을 때 `docs/progress.md`를 dev 판으로 되돌리고 자기 블록을 새 파일로 옮긴다.
- 발견: 없음.
- 물을 것: 없음.

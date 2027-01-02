// 위험한 낱말 목록(BR-312). 낱말은 우영이 정한다(D-049, #151) — AI가 지어내지 않는다. 후보: docs/drafts/151-care-words.md
// 한 줄에 하나, 띄어쓰기는 자유. 빈칸을 지우고 찾으므로 "자해"만 넣으면 "혼자 해 봤어요"에 걸린다(스펙 26 정한 것 1).
// 비어 있으면 care가 늘 거짓이라 도움 두 줄이 안 나온다 → `node check-deploy.mjs --release`가 실패한다(D-045-5).
export const CARE_WORDS: readonly string[] = []

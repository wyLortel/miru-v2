// 위험한 낱말 목록(BR-312). 낱말은 우영이 정한다(D-049, #151) — AI가 지어내지 않는다. 후보: docs/drafts/151-care-words.md
//
//   '죽고 싶'                  띄어쓰기를 지우고 찾는다 — "죽고싶다"도 걸린다. 보통은 이 모양.
//   { keepSpaces: '자살' }     띄어쓰기를 지키고 찾는다 — 짧은 낱말용. 지우면 "혼자 살았어요"에 걸린다.
//
// 비어 있으면 care가 늘 거짓이라 도움 두 줄이 안 나온다 → `node check-deploy.mjs --release`가 실패한다(D-045-5).
export type CareWord = string | { keepSpaces: string }

export const CARE_WORDS: readonly CareWord[] = []

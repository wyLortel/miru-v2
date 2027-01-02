// 학생 말을 조각으로 나눈다(순수, 스펙 31). AI는 이 번호만 고르고 글은 서버가 여기서 가져간다(DC-13).
export interface Fragment {
  no: number // 1부터. 한 번 정한 번호는 다시 매기지 않는다
  text: string
}

// 부호만 보면 "3.5점"과 "Node.js"가 잘린다 → 뒤에 빈칸이 있을 때만 문장 끝이다.
// "1. "·"2023. 5. "의 점도 문장 끝이 아니다 — "1."만 칸에 담기면 그 칸이 찬 것으로 보인다
const BOUNDARY = /\n|(?<=[.?!])(?<!(?:^|\s)\d+\.)\s/

// 번호를 저장하지 않고 매번 다시 나누므로 늘 같은 결과여야 한다. 규칙을 바꾸려면 이것을 고치지 말고
// 새 규칙을 더해 talks.prompt_version으로 고른다 — 쉬던 대화의 번호가 다른 글을 가리키게 된다(AC-31.3).
// 글자는 바꾸지 않는다. 앞뒤 빈칸만 뺀다(BR-205)
export const splitFragments = (text: string): Fragment[] =>
  text
    .split(BOUNDARY)
    .map((piece) => piece.trim())
    .filter((piece) => piece !== '')
    .map((piece, i) => ({ no: i + 1, text: piece }))

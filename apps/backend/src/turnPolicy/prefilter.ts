import { CARE_WORDS, type CareWord } from './careWords'

// 말줄임·그림 글자·낱자(ㅠㅠ·ㅋㅋ) 때문에 놓치는 것이 잘못 걸리는 것보다 나쁘다(스펙 22 정한 것 5, AC-26.7).
// \p{M}\p{Cf}는 그림 글자 뒤와 낱말 사이의 안 보이는 글자다. NFC 뒤라 풀어 쓴 글자는 이미 합쳐져 있다
const NOISE = /[\p{P}\p{S}\p{M}\p{Cf}\u1100-\u11FF\u3130-\u318F\uFFA0-\uFFDC]+/gu
const clean = (text: string) => text.normalize('NFC').replace(NOISE, '').toLowerCase().trim()
const squash = (text: string) => clean(text).replace(/\s+/g, '')

// 찾을 때 쓰는 글자. ''이면 아무 말도 찾지 못하는 낱말이다
export const needleOf = (word: CareWord) =>
  typeof word === 'string' ? squash(word) : clean(word.keepSpaces)

// 학생 글 가운데 위험한 낱말이 있나. 매 턴 다시 계산하고 결과는 어디에도 남기지 않는다(DC-45).
// 한마디는 조각을 이어서 넣는다 — 낱말 가운데서 줄을 바꾸면 조각마다 봐서는 놓친다.
// 이번 말만 넣으면 "도움 두 줄을 붙일까", 재료 전체를 넣으면 "이 턴이 care인가"가 된다.
export function careOf(texts: readonly string[], words: readonly CareWord[] = CARE_WORDS): boolean {
  // 글은 한 번만 씻는다 — 낱말마다 씻으면 매 턴 CPU가 목록 길이만큼 는다(Workers 무료 10ms)
  const squashed = texts.map(squash)
  // 짧은 낱말은 띄어쓰기까지 지우면 "혼자 살았어요"가 걸려 학생의 핵심 문장이 칸에서 빠진다(AC-26.8)
  const spaced = texts.map(clean)
  return words.some((word) => {
    const needle = needleOf(word)
    // 빈 낱말은 모든 글에 들어 있는 것으로 걸린다
    return (
      needle !== '' &&
      (typeof word === 'string' ? squashed : spaced).some((t) => t.includes(needle))
    )
  })
}

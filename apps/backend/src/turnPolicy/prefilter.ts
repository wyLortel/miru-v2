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

// 예시 답을 달라는 말인가(01 3.5 "답 써 줘·예시 보여 줘"). 말을 맺는 부탁만 본다 —
// "선배에게 답을 알려 달라고 했어요", "예시를 보여 줘서 이해했어요"는 경험 이야기다
const ASKS_ANSWER =
  /(예시|모범답안|(?<![답정대해응])답(?!답))[가-힣]{0,6}(보여|써|적어|만들어|알려)(줘|주세요|주시겠어요|주시?면안(돼|되|될)(요|나요|까요)?|주실(수있|래)[가-힣]{1,4}|줄래요?|줄수(있어|없어|있나|없나|있을까|없을까)요?)[^가-힣]*$/
export const asksForAnswer = (fragments: readonly string[]): boolean =>
  fragments.some((text) => ASKS_ANSWER.test(squash(text)))

// "내 경험은 별것 아니다"라고 스스로 걸러 내는 말(01 5절 벽 2 신호). 원본의 "그냥 ~만"은 뺐다:
// "그냥 하고 싶지만" 같은 말이 걸린다
const BELITTLES = [
  '어필이 될까',
  '별거 없',
  '쓸 게 없',
  '만든 게 없',
  '포트폴리오가 없',
  '깃허브에 올린 게 없',
  '과제만 했',
].map(squash)
export const belittlesSelf = (text: string): boolean => {
  const said = squash(text)
  // "걱정할 게 없었어요"는 걸러 내는 말이 아니다
  return /(^|말|는)할게없(?!을|었)/.test(said) || BELITTLES.some((word) => said.includes(word))
}

import { CARE_WORDS } from './careWords'

// 띄어쓰기나 말줄임 때문에 놓치는 것이 잘못 걸리는 것보다 나쁘다(스펙 22 정한 것 5).
// 낱말 사이에 낀 낱자(ㅠㅠ·ㅋㅋ)와 그림 글자 뒤의 안 보이는 글자(\p{M}\p{Cf})도 지운다(AC-26.7).
// NFC 뒤라 풀어 쓴 글자는 이미 합쳐져 있다
export const squash = (text: string) =>
  text
    .normalize('NFC')
    .replace(/[\s\p{P}\p{S}\p{M}\p{Cf}\u1100-\u11FF\u3130-\u318F\uFFA0-\uFFDC]+/gu, '')
    .toLowerCase()

// 학생 글 가운데 위험한 낱말이 있나. 매 턴 다시 계산하고 결과는 어디에도 남기지 않는다(DC-45).
// 한마디는 조각을 이어서 넣는다 — 낱말 가운데서 줄을 바꾸면 조각마다 봐서는 놓친다.
// 이번 말만 넣으면 "도움 두 줄을 붙일까", 재료 전체를 넣으면 "이 턴이 care인가"가 된다.
export function careOf(texts: readonly string[], words: readonly string[] = CARE_WORDS): boolean {
  // 빈 낱말은 모든 글에 들어 있는 것으로 걸린다
  const needles = words.map(squash).filter((w) => w !== '')
  return texts.map(squash).some((text) => needles.some((w) => text.includes(w)))
}

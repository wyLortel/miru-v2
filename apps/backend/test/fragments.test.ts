// 스펙 31 — 조각 나누기(순수). 학생 글은 합성만(D-048-4)
import { describe, expect, it } from 'vitest'
import { splitFragments } from '../src/talk/fragments'

const split = (text: string) => splitFragments(text).map((f) => f.text)

describe('조각 나누기', () => {
  // 이 표는 지금 규칙의 약속이다. 규칙을 바꾸려면 표를 고치지 말고 새 규칙을 더해
  // 대화의 prompt_version으로 고른다(스펙 31 정한 것 3) — 아니면 쉬던 대화의 번호가 어긋난다
  it.each([
    ['과제가 있었어요. 그래서 했어요.', ['과제가 있었어요.', '그래서 했어요.']],
    ['왜 그랬냐고요? 몰라요! 그냥요', ['왜 그랬냐고요?', '몰라요!', '그냥요']],
    ['첫 줄\n둘째 줄\r\n\n셋째 줄', ['첫 줄', '둘째 줄', '셋째 줄']],
    ['음... 그게요?! 네', ['음...', '그게요?!', '네']],
    ['학점은 3.5점이고 Node.js를 썼어요', ['학점은 3.5점이고 Node.js를 썼어요']],
    ['점수는 90점. 2번 냈어요', ['점수는 90점.', '2번 냈어요']],
    ['붙여 썼어요.그래서 하나예요.', ['붙여 썼어요.그래서 하나예요.']],
    ['끝에 부호가 없어요', ['끝에 부호가 없어요']],
    ['  앞뒤 빈칸.   사이  빈칸  ', ['앞뒤 빈칸.', '사이  빈칸']],
    ['', []],
  ])('[AC-31.3] 엿새 뒤 배포가 바뀌어도 %j은 같은 조각이다', (text, pieces) => {
    expect(split(text)).toEqual(pieces)
    expect(splitFragments(text).map((f) => f.no)).toEqual(pieces.map((_, i) => i + 1))
  })

  it('[AC-31.1] 문장 끝과 줄바꿈에서 나뉘고 번호는 1부터 차례대로다', () => {
    expect(splitFragments('하나. 둘?\n셋')).toEqual([
      { no: 1, text: '하나.' },
      { no: 2, text: '둘?' },
      { no: 3, text: '셋' },
    ])
  })

  it('[AC-31.1] 번호나 날짜의 점 뒤에서는 나누지 않아 "1."만 한 조각이 되지 않는다', () => {
    expect(split('1. 로그인을 만들었어요. 2. 게시판도 했어요\n3. 배포도요')).toEqual([
      '1. 로그인을 만들었어요.',
      '2. 게시판도 했어요',
      '3. 배포도요',
    ])
    expect(split('2023. 5. 12. 에 시작했어요. 끝')).toEqual(['2023. 5. 12. 에 시작했어요.', '끝'])
  })

  it('[AC-31.2] 조각을 이어 붙이면 조각 사이 빈칸 말고는 원문과 같다', () => {
    const text =
      ' 음 그니까  제가요... 그때 “왜?”라고 햇어요!! ㅠㅠ\n\n\t근데 v2.0은,, 됬어요? 😀 네. '
    let rest = text
    for (const piece of split(text)) {
      const at = rest.indexOf(piece)
      expect(rest.slice(0, at).trim()).toBe('') // 앞에 버려진 글자가 없다
      rest = rest.slice(at + piece.length)
    }
    expect(rest.trim()).toBe('')
  })
})

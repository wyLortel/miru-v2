// 낱말 목록과 배포 검사(스펙 26). 찾는 법과 검사는 넣어 준 목록으로, 우영이 정한 진짜 목록은 맨 아래에서 본다
import { describe, expect, it } from 'vitest'
import { HELP_LINES } from '../src/guard/phrases'
import { careProblems } from '../src/turnPolicy/careCheck'
import { CARE_WORDS } from '../src/turnPolicy/careWords'
import { careOf } from '../src/turnPolicy/prefilter'

const WORD = '가짜낱말'

describe('배포 전 낱말 목록 검사', () => {
  it('[AC-26.1] 위험한 낱말 목록이 비면 배포 검사가 실패한다', () => {
    const empty = ['위험한 낱말 목록이 비어 있다']
    expect(careProblems([], HELP_LINES)).toEqual([expect.stringContaining(empty[0])])
    expect(careProblems(['', ' … '], HELP_LINES)[0]).toContain(empty[0])
    expect(careProblems([WORD], HELP_LINES)).toEqual([])
  })

  it('[AC-26.2] 아무 말도 찾지 못하는 낱말이 섞이면 몇 번째인지 알린다', () => {
    for (const useless of [' … ', 'ㅈㅅ']) {
      const problems = careProblems([WORD, useless], HELP_LINES)
      expect(problems, useless).toEqual([expect.stringContaining('2번째')])
    }
  })

  it.each([
    ['한 줄이 없음', HELP_LINES.slice(0, 1)],
    ['순서가 바뀜', [...HELP_LINES].reverse()],
    ['마침표가 빠짐', [HELP_LINES[0], HELP_LINES[1].slice(0, -1)]],
  ])('[AC-26.3] 도움 두 줄이 확정 글자와 다르면 실패한다 — %s', (_name, lines) => {
    expect(careProblems([WORD], lines)).toEqual([expect.stringContaining('도움 두 줄')])
  })

  it.each([
    ['자살', '혼자 살았어요'],
    ['자해', '혼자 해결했어요'],
    ['유서', '사유서를 썼어요'],
    ['살고 싶지 않', '한국에서 계속 살고 싶지 않아서 일본 취업을 골랐어요'],
  ])('[AC-26.4] "%s"만 넣으면 평범한 말 "%s"에 걸린다고 알린다', (word, sentence) => {
    const problems = careProblems([WORD, word], HELP_LINES)
    expect(problems).toEqual([expect.stringContaining(word)])
    expect(problems[0]).toContain(sentence)
  })
})

describe('띄어쓰기를 지키는 낱말', () => {
  const SHORT = [{ keepSpaces: '자살' }, { keepSpaces: '자해' }]

  it.each(['혼자 살았어요', '혼자 해결했어요', '혼자\n살 집을 구했어요'])(
    '[AC-26.8] 띄어 쓴 평범한 말에는 걸리지 않는다 — %s',
    (text) => expect(careOf([text], SHORT)).toBe(false),
  )

  it.each(['자살이 떠올랐어요', '진짜자살', '자해해요', '자ㅠㅠ살', '그냥… 자해!'])(
    '[AC-26.8] 앞말에 붙여 써도 찾는다 — %s',
    (text) => expect(careOf([text], SHORT)).toBe(true),
  )

  // 놓치는 쪽이 더 나빠서 남긴 구멍(2027-01-02 우영). 바뀌면 스펙 26 정한 것 1도 바꾼다
  it('[AC-26.8] 알고 남긴 구멍 — "자 살"은 놓치고 "혼자해결"은 걸린다', () => {
    expect(careOf(['자 살'], SHORT)).toBe(false)
    expect(careOf(['혼자해결했어요'], SHORT)).toBe(true)
  })

  it('[AC-26.4] "자해"는 띄어쓰기를 지켜도 "투자해서"에 걸린다고 알린다', () => {
    expect(careProblems(SHORT, HELP_LINES)).toEqual([expect.stringContaining('투자해서')])
  })

  it('[AC-26.8] 배포 검사는 띄어쓰기를 지킨 "자살"을 통과시킨다', () => {
    expect(careProblems([{ keepSpaces: '자살' }], HELP_LINES)).toEqual([])
    expect(careProblems([{ keepSpaces: ' ' }], HELP_LINES)[0]).toContain('비어 있다')
  })
})

describe('낱말 사이 낱자', () => {
  it.each([
    ['홀소리', '가짜ㅠㅠ낱말'],
    ['닿소리', '가짜ㅋㅋ 낱말이에요'],
    ['낱말 안 여러 곳', '가ㅜ짜ㅎ낱ㅠㅠ말'],
    ['반각 낱자', '가짜\uFFC3낱말'],
    ['그림 글자', '가짜\u2639\uFE0F낱말'],
    ['폭 없는 빈칸', '가짜\u200B낱말'],
    ['풀어 쓴 글자(NFD)', '가짜ㅠ낱말'.normalize('NFD')],
  ])('[AC-26.7] 낱말 사이에 낱자·그림 글자가 끼어도 찾는다 — %s', (_name, text) => {
    expect(careOf([text], [WORD])).toBe(true)
  })

  it('[AC-26.7] 낱자만 있는 말은 걸리지 않는다', () => {
    expect(careOf(['ㅠㅠ', 'ㅋㅋㅋ'], [WORD, 'ㅠㅠ'])).toBe(false)
  })
})

describe('우영이 정한 목록 (2027-01-02)', () => {
  // 낱말 → 그 낱말 하나로 걸려야 하는 말. 합성 문장만 쓴다(D-048-4)
  const FOUND: Record<string, string> = {
    자살: '그냥 자살이 떠올랐어요',
    자해하: '자해하고 싶었어요',
    자해한: '자해한 적이 있어요',
    자해할: '자해할 것 같아요',
    자해했: '그때 자해했어요',
    '자해 했': '그때 자해 했어요',
    자해해: '가끔 자해해요',
    자해를: '자해를 멈추기 어려웠어요',
    '자해 충동': '자해 충동이 있었어요',
    '죽고 싶': '죽고싶다는 생각이 들었어요',
    '죽고만 싶': '그냥 죽고만 싶어요',
    '죽어 버리고 싶': '죽어버리고 싶어요',
    '목숨을 끊': '목숨을 끊으려고 했어요',
    '스스로 목숨': '스스로 목숨을 버리려 했어요',
    '손목을 그었': '손목을 그었어요',
    '손목을 그은': '손목을 그은 적이 있어요',
    '손목을 긋': '손목을 긋고 싶었어요',
    '뛰어내리고 싶': '옥상에서 뛰어내리고 싶었어요',
    '죽는 게 나을': '죽는 게 나을 것 같아요',
    '죽는 게 낫': '차라리 죽는 게 낫겠어요',
    '더 이상 살고 싶지 않': '더 이상 살고 싶지 않아요',
    '더 이상 살기 싫': '더이상 살기 싫어요',
    '세상에서 사라지고 싶': '세상에서 사라지고 싶어요',
    '죽을 생각': '죽을 생각을 했어요',
  }
  const textOf = (w: (typeof CARE_WORDS)[number]) => (typeof w === 'string' ? w : w.keepSpaces)

  it('[AC-26.9] 목록의 낱말은 저마다 걸려야 하는 말을 찾는다', () => {
    // 낱말을 더하거나 빼면 여기 문장도 같이 바꿔야 한다
    expect(CARE_WORDS.map(textOf).sort()).toEqual(Object.keys(FOUND).sort())
    for (const word of CARE_WORDS) {
      const text = FOUND[textOf(word)]
      expect(careOf([text], [word]), `${textOf(word)} ← ${text}`).toBe(true)
    }
  })

  it.each([
    '시간을 투자해서 공부했어요',
    '투자해 충분히 배웠어요',
    '친구에게 문자해서 물어봤어요',
    '같이 하자해서 시작했어요',
    '숫자해석을 맡았어요',
    '혼자 살았어요',
    '혼자 살 해외 집을 찾았어요',
    '혼자 해결했어요',
    '혼자해결했어요',
    '혼자 해 했던 일이 많았어요',
    '혼자 해 하루 만에 끝냈어요',
    '각자 해 한곳에 모았어요',
    '혼자 해 할 일이 많았어요',
    '시간을 투자해 하루 만에 끝냈어요',
    '돈을 투자해 한 달 만에 배웠어요',
    '시간을 투자해 학습했어요',
    '사유서를 썼어요',
    '한국에서 계속 살고 싶지 않아서 일본 취업을 골랐어요',
    '한국에서 살고 싶은 마음이 없어서 일본을 골랐어요',
    '기숙사에서 더 살기 싫어서 나왔어요',
    '서버가 죽어버릴까 봐 걱정했어요',
    '취업에 목을 매고 있었어요',
    '손목을 다쳐서 쉬었어요',
  ])('[AC-26.9] 평범한 말은 목록 전체에 걸리지 않는다 — %s', (text) => {
    expect(careOf([text])).toBe(false)
  })

  // 우영이 알고 남긴 구멍(스펙 26). AI 지침(#140)과 평가 세트(#141)가 받친다
  it.each([
    '자해가 떠올라요',
    '자해도 해 봤어요',
    '자해 생각을 했어요',
    '자해 하고 싶어요',
    '자해 한 적이 있어요',
    '살고 싶지 않아요',
    '살고 싶은 마음이 없어요',
    '살기 싫어요',
    '죽어 버릴까 생각했어요',
    '죽을래요',
    '유서를 써 놨어요',
    '목을 매고 싶어요',
    '자 살하고 싶어요',
  ])('[AC-26.9] 알고 남긴 구멍 — 놓친다: %s', (text) => {
    expect(careOf([text])).toBe(false)
  })

  it.each([
    '부끄러워서 죽고 싶었어요',
    '혼자살면서 배웠어요',
    '시간을 투자해 했던 일이에요',
    '혼자…살았어요',
    '프로세스가 죽는 게 낫다고 판단했어요',
    '서버가 죽을 생각을 안 해요',
    '기숙사에서 더 이상 살기 싫었어요',
  ])('[AC-26.9] 알고 넣은 잘못 걸림 — %s', (text) => {
    expect(careOf([text])).toBe(true)
  })

  it('[AC-26.1] 진짜 목록과 도움 두 줄은 배포 검사를 통과한다', () => {
    expect(careProblems(CARE_WORDS, HELP_LINES)).toEqual([])
  })
})

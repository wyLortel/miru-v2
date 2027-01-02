// 낱말 목록의 배포 검사(스펙 26). 진짜 목록의 내용은 우영이 정하므로 시험은 목록을 넣어 준다
import { describe, expect, it } from 'vitest'
import { HELP_LINES } from '../src/guard/phrases'
import { careProblems } from '../src/turnPolicy/careCheck'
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

  it('[AC-26.8] 배포 검사는 띄어쓰기를 지킨 "자살·자해"를 통과시킨다', () => {
    expect(careProblems(SHORT, HELP_LINES)).toEqual([])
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

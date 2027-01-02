// 낱말 목록의 배포 검사(스펙 26). 진짜 목록의 내용은 우영이 정하므로 시험은 목록을 넣어 준다
import { describe, expect, it } from 'vitest'
import { HELP_LINES } from '../src/guard/phrases'
import { careProblems } from '../src/turnPolicy/careCheck'

const WORD = '가짜낱말'

describe('배포 전 낱말 목록 검사', () => {
  it('[AC-26.1] 위험한 낱말 목록이 비면 배포 검사가 실패한다', () => {
    const empty = ['위험한 낱말 목록이 비어 있다']
    expect(careProblems([], HELP_LINES)).toEqual([expect.stringContaining(empty[0])])
    expect(careProblems(['', ' … '], HELP_LINES)[0]).toContain(empty[0])
    expect(careProblems([WORD], HELP_LINES)).toEqual([])
  })

  it('[AC-26.2] 아무 말도 찾지 못하는 낱말이 섞이면 몇 번째인지 알린다', () => {
    const problems = careProblems([WORD, ' … '], HELP_LINES)
    expect(problems).toEqual([expect.stringContaining('2번째')])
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
  ])('[AC-26.4] "%s"만 넣으면 평범한 말 "%s"에 걸린다고 알린다', (word, sentence) => {
    const problems = careProblems([WORD, word], HELP_LINES)
    expect(problems).toEqual([expect.stringContaining(word)])
    expect(problems[0]).toContain(sentence)
  })
})

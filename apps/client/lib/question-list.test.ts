import { describe, expect, it, vi } from 'vitest'

import {
  countByArea,
  countByStatus,
  deadlineDay,
  defaultArea,
  fetchQuestionList,
  groupsOf,
  isFirstVisit,
  otherResting,
  startersOf,
  statusOf,
  type QuestionItem,
  type QuestionList,
} from './question-list'

const q = (code: string, over: Partial<QuestionItem> = {}): QuestionItem => ({
  code,
  title: `${code} 제목`,
  area: 'A',
  core: false,
  road_order: null,
  course: false,
  slots: ['가', '나', '다', '라'],
  retired_mine: false,
  card_state: '시작 전',
  filled: 0,
  total: 4,
  drafts_left: 0,
  resting: false,
  ...over,
})
const list = (questions: QuestionItem[], resume_code: string | null = null): QuestionList => ({
  questions,
  resume_code,
})

describe('질문 리스트 규칙', () => {
  it.each([
    ['시작 전', '미작성'],
    ['이야기 중', '작성 중'],
    ['저장됨', '작성 중'],
    ['클리어', '작성 완료'],
    ['클리어·고쳐 씀', '작성 완료'],
  ] as const)('[AC-18.1] 카드 상태 %s는 화면에서 %s이다', (card, label) => {
    expect(statusOf(q('a', { card_state: card }))).toBe(label)
  })

  it('[AC-18.1] 쉬는 대화가 있어도 작성 완료는 작성 완료다', () => {
    expect(statusOf(q('a', { card_state: '클리어', resting: true }))).toBe('작성 완료')
  })

  it('[AC-18.2] 모든 카드가 시작 전일 때만 첫 방문이다 — resume_code가 null이어도 글이 있으면 아니다', () => {
    expect(isFirstVisit(list([q('a'), q('b')]))).toBe(true)
    expect(isFirstVisit(list([q('a'), q('b', { card_state: '저장됨', retired_mine: true })]))).toBe(
      false,
    )
  })

  it('[AC-18.3] 처음이라면 문항은 정해진 순서의 셋이고 목록에 없는 것은 뺀다', () => {
    const all = [q('learning_struggle'), q('x'), q('why_engineer'), q('why_japan')]
    expect(startersOf(all).map((x) => x.code)).toEqual([
      'why_japan',
      'why_engineer',
      'learning_struggle',
    ])
    expect(startersOf([q('why_japan')]).map((x) => x.code)).toEqual(['why_japan'])
  })

  it.each([
    ['2026-12-29T15:00:00.000Z', '12월 29일(화)'],
    ['2026-12-31T15:00:00.000Z', '12월 31일(목)'],
    ['2027-01-01T15:00:00.000Z', '1월 1일(금)'],
    ['2028-02-29T15:00:00.000Z', '2월 29일(화)'],
  ])('[AC-18.5] %s에 끝나는 대화는 %s 밤 12시에 지워진다', (iso, day) => {
    expect(deadlineDay(iso)).toBe(day)
  })

  it('[AC-18.5] 날짜는 UTC가 아니라 한국 날짜로 읽는다', () => {
    // 한국 12월 30일 새벽 5시 — UTC로는 아직 29일
    expect(deadlineDay('2026-12-29T20:00:00.000Z')).toBe('12월 30일(수)')
  })

  it('[AC-18.6] 더 보기는 이어서 하기 문항을 빼고 먼저 지워질 순서다', () => {
    const data = list(
      [
        q('late', { resting: true, expires_at: '2027-01-01T15:00:00.000Z' }),
        q('soon', { resting: true, expires_at: '2026-12-29T15:00:00.000Z' }),
        q('none', { card_state: '저장됨' }),
        q('mid', { resting: true, expires_at: '2026-12-31T15:00:00.000Z' }),
      ],
      'soon',
    )
    expect(otherResting(data).map((x) => x.code)).toEqual(['mid', 'late'])
  })

  it('[AC-18.7] 기본 탭은 첫 방문 A, 다시 오면 이어서 하기 문항의 영역, 없으면 전체다', () => {
    expect(defaultArea(list([q('a'), q('b', { area: 'B' })]))).toBe('A')
    const back = [q('a'), q('b', { area: 'B', card_state: '이야기 중' })]
    expect(defaultArea(list(back, 'b'))).toBe('B')
    expect(defaultArea(list(back))).toBe('all')
  })

  it('[AC-18.7] 탭의 수는 영역마다의 문항 수다', () => {
    const c = countByArea([q('a'), q('b', { area: 'B' }), q('c', { area: 'B' })])
    expect(c).toEqual({ all: 3, A: 1, B: 2, C: 0, D: 0 })
  })

  it('[AC-18.8] 상태 칩의 수는 지금 탭 안의 수다', () => {
    const xs = [
      q('a', { card_state: '클리어' }),
      q('b', { area: 'B', card_state: '저장됨' }),
      q('c', { area: 'B' }),
    ]
    expect(countByStatus(xs, 'B')).toEqual({ 미작성: 1, '작성 중': 1, '작성 완료': 0 })
    expect(countByStatus(xs, 'all')).toEqual({ 미작성: 1, '작성 중': 1, '작성 완료': 1 })
  })

  it('[AC-18.8] 탭과 칩으로 거르고 빈 묶음은 없앤다', () => {
    const xs = [q('a'), q('b', { area: 'B', card_state: '저장됨' }), q('d', { area: 'D' })]
    expect(groupsOf(xs, 'all', null).map((g) => g.key)).toEqual(['A', 'B', 'D'])
    expect(groupsOf(xs, 'all', '작성 중').map((g) => g.key)).toEqual(['B'])
    expect(groupsOf(xs, 'A', '작성 중')).toEqual([])
  })

  it('[AC-18.13] 은퇴 문항은 영역 묶음이 아니라 맨 끝 지난 문항 묶음에 있다', () => {
    const xs = [
      q('old', { card_state: '저장됨', retired_mine: true }),
      q('a'),
      q('d', { area: 'D' }),
    ]
    const groups = groupsOf(xs, 'all', null)
    expect(groups.map((g) => g.key)).toEqual(['A', 'D', 'retired'])
    expect(groups[0]!.items.map((x) => x.code)).toEqual(['a'])
    expect(groupsOf(xs, 'A', null).map((g) => g.key)).toEqual(['A', 'retired'])
  })
})

describe('질문 리스트 읽기', () => {
  const signal = new AbortController().signal

  it('[AC-18.9] 401이면 로그인 확인을 다시 부르고 실패로 끝난다', async () => {
    const recheck = vi.fn()
    const fetcher = vi.fn(async () => new Response(null, { status: 401 }))
    await expect(fetchQuestionList(signal, recheck, fetcher)).rejects.toThrow('questions 401')
    expect(recheck).toHaveBeenCalledOnce()
  })

  it('[AC-18.9] 서버 오류면 로그인 확인 없이 실패로 끝난다', async () => {
    const recheck = vi.fn()
    const fetcher = vi.fn(async () => new Response(null, { status: 503 }))
    await expect(fetchQuestionList(signal, recheck, fetcher)).rejects.toThrow('questions 503')
    expect(recheck).not.toHaveBeenCalled()
  })

  it('[AC-18.10] 문항 코드 없는 주소 하나만, 저장하지 않게 부른다', async () => {
    const data = list([q('a')])
    const fetcher = vi.fn(async () => Response.json(data))
    await expect(fetchQuestionList(signal, vi.fn(), fetcher)).resolves.toEqual(data)
    expect(fetcher).toHaveBeenCalledExactlyOnceWith('/api/v2/questions', {
      cache: 'no-store',
      signal,
    })
  })
})

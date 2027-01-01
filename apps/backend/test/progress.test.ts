// 진행 상태 계산의 표 시험(스펙 14) — 순수 함수라 DB가 없다. 진짜 D1에서 읽는 길은 questions.test.ts.
import { describe, expect, it } from 'vitest'
import { catalog } from '../src/catalog/catalog'
import type { Question } from '../src/catalog/types'
import { expiresAt, isExpired } from '../src/cleanup/expiry'
import {
  NO_FACTS,
  cardState,
  filledSlots,
  pickResume,
  questionState,
  type Facts,
} from '../src/progress/progress'

const facts = (over: Partial<Facts>): Facts => ({ ...NO_FACTS, ...over })
const at = (iso: string) => Date.parse(iso)
const T = at('2026-12-22T12:00:00+09:00')
const rest = (lastStudentAt = T): Facts['restingTalk'] => ({ kind: 'explore', lastStudentAt })

describe('상태 계산', () => {
  it.each([
    ['아무것도 없음', {}, '미작성', '시작 전'],
    ['초안만', { drafts: 1 }, '작성 중', '이야기 중'],
    ['쉬는 대화만(초안 0)', { restingTalk: rest() }, '작성 중', '이야기 중'],
    ['저장만, 완료 안 누름', { sentences: 1 }, '작성 중', '저장됨'],
    ['문장과 새 초안', { sentences: 1, drafts: 2 }, '작성 중', '저장됨'],
    ['완료', { sentences: 1, completedAt: T }, '작성 완료', '클리어'],
    [
      '완료 뒤 고침',
      { sentences: 1, completedAt: T, lastEditAfterComplete: true },
      '작성 완료',
      '클리어·고쳐 씀',
    ],
    ['완료 시각만 있고 문장 0개', { completedAt: T }, '미작성', '시작 전'],
    ['완료 시각 + 문장 0개 + 초안', { completedAt: T, drafts: 1 }, '작성 중', '이야기 중'],
  ] as const)('[AC-14.1] %s의 작성 상태와 카드 상태', (_name, over, state, card) => {
    expect(questionState(facts(over))).toBe(state)
    expect(cardState(facts(over)).state).toBe(card)
  })

  it('[AC-14.2] 쉬는 대화는 카드 상태를 바꾸지 않고 이어 타기 꼬리표만 켠다', () => {
    const before = { sentences: 1, completedAt: T }
    expect(cardState(facts(before))).toEqual({ state: '클리어', resting: false })
    expect(cardState(facts({ ...before, restingTalk: rest() }))).toEqual({
      state: '클리어',
      resting: true,
    })
    expect(cardState(facts({ sentences: 1, restingTalk: rest() }))).toEqual({
      state: '저장됨',
      resting: true,
    })
  })

  it('[AC-14.3] 채운 칸은 그 문항의 칸만 세어 전체 칸 수를 넘지 않는다', () => {
    const q = catalog.listQuestions()[0]
    const key = q.slots[0].key
    expect(filledSlots(q, facts({ slotsWithText: new Set([key, 'gone_slot']) }))).toBe(1)
  })
})

describe('지워지는 시각', () => {
  it.each([
    ['낮', '2026-12-22T12:00:00+09:00', '2026-12-30T00:00:00+09:00'],
    ['그날 0시 정각', '2026-12-22T00:00:00+09:00', '2026-12-30T00:00:00+09:00'],
    ['그날 마지막 순간', '2026-12-22T23:59:59.999+09:00', '2026-12-30T00:00:00+09:00'],
    ['UTC로는 전날', '2026-12-22T00:30:00+09:00', '2026-12-30T00:00:00+09:00'],
    ['해를 넘김', '2026-12-25T18:00:00+09:00', '2027-01-02T00:00:00+09:00'],
  ])('[AC-14.5] 마지막 말이 %s이면 7일째 밤 12시(KST)에 끝난다', (_name, last, end) => {
    expect(new Date(expiresAt(at(last))).toISOString()).toBe(new Date(at(end)).toISOString())
    expect(isExpired(at(last), at(end) - 1)).toBe(false)
    expect(isExpired(at(last), at(end))).toBe(true)
  })
})

describe('이어서 하기', () => {
  const [q1, q2, q3] = catalog.listQuestions()
  const all = [q1, q2, q3]
  const DAY = 86_400_000

  it('[AC-14.7] 쉬는 대화가 둘이면 먼저 지워질 대화를 고르고 더 최근 글에 밀리지 않는다', () => {
    const f = new Map([
      [q1.code, facts({ restingTalk: rest(T) })],
      [q2.code, facts({ restingTalk: rest(T - DAY) })],
      [q3.code, facts({ drafts: 1, lastTextAt: T + DAY })],
    ])
    expect(pickResume(all, f)).toBe(q2.code)
  })

  it('[AC-14.7] 지워질 시각이 같으면 문항 파일 순서가 먼저다', () => {
    // 같은 날 더 일찍 말한 q2도 지워지는 밤 12시는 같다
    const f = new Map([
      [q2.code, facts({ restingTalk: rest(T - 1000) })],
      [q1.code, facts({ restingTalk: rest(T) })],
    ])
    expect(pickResume(all, f)).toBe(q1.code)
  })

  it('[AC-14.7] 쉬는 대화가 없으면 글이 가장 최근인 문항이고 글도 없으면 없음이다', () => {
    const f = new Map([
      [q1.code, facts({ drafts: 1, lastTextAt: T })],
      [q3.code, facts({ sentences: 1, lastTextAt: T + 1 })],
    ])
    expect(pickResume(all, f)).toBe(q3.code)
    expect(pickResume(all, new Map())).toBeNull()
  })

  it('[AC-14.7] 쉬는 대화가 없으면 방금 고친 클리어 문항보다 하다 만 문항을 고른다', () => {
    const cleared = facts({ sentences: 1, completedAt: T, lastTextAt: T + DAY })
    const edited = { ...cleared, lastEditAfterComplete: true }
    // 하다 만 문항 = 작성 완료가 아닌 것: 초안만 있거나 저장만 한 것
    for (const open of [
      facts({ drafts: 1, lastTextAt: T }),
      facts({ sentences: 1, lastTextAt: T }),
    ]) {
      const f = new Map([
        [q1.code, cleared],
        [q2.code, open],
        [q3.code, edited],
      ])
      expect(pickResume(all, f)).toBe(q2.code)
    }
  })

  it('[AC-14.7] 하다 만 문항이 여럿이면 그중 최근 것, 모두 클리어면 가장 최근 것이다', () => {
    const cleared = (lastTextAt: number) => facts({ sentences: 1, completedAt: T, lastTextAt })
    const open = (lastTextAt: number) => facts({ drafts: 1, lastTextAt })
    const pick = (...fs: Facts[]) => pickResume(all, new Map(fs.map((f, i) => [all[i].code, f])))
    expect(pick(open(T), open(T + 1), cleared(T + 2))).toBe(q2.code)
    expect(pick(cleared(T), cleared(T + 2), cleared(T + 1))).toBe(q2.code)
  })

  it('[AC-14.10] 은퇴 문항은 쉬는 대화가 있을 때만 이어서 하기가 된다', () => {
    const retired: Question = { ...q1, retired: true }
    const text = facts({ drafts: 1, lastTextAt: T + DAY })
    const other = facts({ drafts: 1, lastTextAt: T })
    const f = (r: Facts) =>
      new Map([
        [q1.code, r],
        [q2.code, other],
      ])
    expect(pickResume([retired, q2], f(text))).toBe(q2.code)
    expect(pickResume([retired, q2], f({ ...text, restingTalk: rest() }))).toBe(q1.code)
  })
})

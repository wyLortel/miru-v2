import { describe, expect, it } from 'vitest'
import type { SlotKey } from '../src/catalog/types'
import { nextCounters } from '../src/turnPolicy/counters'
import { decideLimits } from '../src/turnPolicy/limits'
import { decidePhase, type Placement } from '../src/turnPolicy/phase'
import { progressSignal } from '../src/turnPolicy/progressSignal'
import {
  allowedTurnKinds,
  classifyTurn,
  settleTurn,
  type AllowInput,
  type SettleInput,
} from '../src/turnPolicy/turnKind'
import { TURN_KINDS, type SlotState, type SpokenKind, type TurnKind } from '../src/turnPolicy/types'
import { wrapupSuggestion } from '../src/turnPolicy/wrapupSuggest'

// 숫자는 devices.ts에서 가져오지 않고 직접 적는다 — 그 파일이 틀렸을 때 빨개져야 한다.
const ROLES = {
  trigger: 'scene',
  action: 'action',
  reason: 'thought',
  meaning: 'meaning',
  future_scene: 'scene',
  now_doing: 'action',
  criteria: 'thought',
  ahead: 'meaning',
} as const

const slot = (key: SlotKey, over: Partial<SlotState> = {}): SlotState => ({
  key,
  role: ROLES[key],
  filled: false,
  askedCount: 0,
  closedReason: null,
  confirmUsed: false,
  ...over,
})

type Over = Partial<Record<SlotKey, Partial<SlotState>>>
const past = (over: Over = {}) =>
  (['trigger', 'action', 'reason', 'meaning'] as const).map((k) => slot(k, over[k]))
const future = (over: Over = {}) =>
  (['future_scene', 'now_doing', 'criteria', 'ahead'] as const).map((k) => slot(k, over[k]))

const filled = { filled: true }
const skipped = { closedReason: 'skipped' } as const
const limit = { closedReason: 'limit' } as const

describe('칸 닫기(decideLimits)', () => {
  it('[AC-16.1] 처음에는 막힌 칸이 없다', () => {
    expect(decideLimits(past(), []).map((s) => s.closedReason)).toEqual([null, null, null, null])
  })

  // 이슈 완료 조건: 물은 횟수 0~3 × 넘김 여부 → 닫힘
  it.each([
    [0, false, null],
    [1, false, null],
    [2, false, null],
    [3, false, 'limit'],
    [0, true, 'skipped'],
    [1, true, 'skipped'],
    [2, true, 'skipped'],
    [3, true, 'skipped'],
  ] as const)(
    '[AC-16.1] [AC-16.2] 빈 칸을 %i번 물었고 넘김이 %s면 닫힘은 %s다',
    (askedCount, isSkipped, expected) => {
      const before = past({ action: { askedCount, closedReason: isSkipped ? 'skipped' : null } })
      const after = decideLimits(before, [])
      expect(after.find((s) => s.key === 'action')?.closedReason).toBe(expected)
      expect(after.filter((s) => s.key !== 'action').every((s) => s.closedReason === null)).toBe(
        true,
      )
      expect(after).toHaveLength(4)
    },
  )

  it('[AC-16.2] 세 번 물은 칸도 이미 찼으면 더 깊이 물을 수 있다', () => {
    const after = decideLimits(past({ action: { askedCount: 3, filled: true } }), [])
    expect(after[1]).toMatchObject({ key: 'action', closedReason: null })
  })

  it('[AC-16.2] 세 번째 물음에 대한 답이 그 칸에 담기면 닫지 않는다', () => {
    const after = decideLimits(past({ action: { askedCount: 3 } }), ['action'])
    expect(after[1]).toMatchObject({ key: 'action', filled: true, closedReason: null })
  })

  it('[AC-16.1] 넘긴 칸은 나중에 글이 담겨도 다시 열리지 않는다', () => {
    const after = decideLimits(past({ action: skipped }), ['action'])
    expect(after[1]?.closedReason).toBe('skipped')
  })
})

const allow = (over: Partial<AllowInput> = {}) =>
  allowedTurnKinds({
    consecutiveQuestions: 0,
    lastKind: null,
    recentStudentTexts: ['과제를 하다가 에러가 나서 한참 찾아봤던 적이 있어요'],
    slots: past(),
    phase: 'process',
    helpButton: false,
    care: false,
    ...over,
  }).sort()

describe('이번 턴에 허용되는 종류(allowedTurnKinds)', () => {
  it.each([
    [0, true],
    [1, true],
    [2, true],
    [3, false],
    [4, false],
  ])('[AC-16.3] 질문이 %i번 이어졌으면 질문 허용은 %s다', (consecutiveQuestions, ok) => {
    const kinds = allow({
      consecutiveQuestions,
      recentStudentTexts: ['짧은 대답 하나예요', '또 짧은 대답이에요'],
    })
    expect(kinds.includes('question')).toBe(ok)
    expect(kinds.includes('choice')).toBe(ok)
  })

  it('[AC-16.5] 질문이 3번 이어지면 말이 짧아도 초대가 허용된다', () => {
    expect(allow({ consecutiveQuestions: 3, lastKind: 'question' })).toEqual(['confirm', 'invite'])
  })

  it.each([
    [99, false],
    [100, true],
  ])('[AC-16.5] 학생 말이 %i자면 초대 허용은 %s다', (length, ok) => {
    expect(allow({ recentStudentTexts: ['가'.repeat(length)] }).includes('invite')).toBe(ok)
  })

  it('[AC-16.5] 바로 앞이 초대였으면 길게 말해도 초대를 허용하지 않는다', () => {
    const kinds = allow({ recentStudentTexts: ['가'.repeat(200)], lastKind: 'invite' })
    expect(kinds).toEqual(['confirm', 'question'])
  })

  it('[AC-16.4] 바로 앞이 확인이었으면 확인을 허용하지 않는다', () => {
    expect(allow({ lastKind: 'confirm' })).toEqual(['question'])
  })

  it.each([
    ['아직 안 쓴 이유 칸이 있다', past({ meaning: { confirmUsed: true } }), true],
    [
      '이유·의미 칸을 모두 썼다',
      past({ reason: { confirmUsed: true }, meaning: { confirmUsed: true } }),
      false,
    ],
    ['이유·의미 칸이 모두 닫혔다', past({ reason: skipped, meaning: limit }), false],
    ['미래형 문항의 기준 칸이 열려 있다', future(), true],
  ])('[AC-16.4] 확인 허용: %s', (_name, slots, ok) => {
    expect(allow({ slots }).includes('confirm')).toBe(ok)
  })

  it.each([
    ['15자 말이 두 번', { recentStudentTexts: ['가'.repeat(15), '나'.repeat(15)] }, true],
    ['16자가 하나 끼면', { recentStudentTexts: ['가'.repeat(16), '나'.repeat(15)] }, false],
    ['짧은 말이 한 번뿐이면', { recentStudentTexts: ['좋았어요 그때'] }, false],
    ['도움 버튼을 누르면', { helpButton: true }, true],
    ['꺼내기-선택지 단계면', { phase: 'open_choices' }, true],
    ['care면 도움 버튼을 눌러도', { helpButton: true, care: true }, false],
  ] as const)('[AC-16.6] 선택지 허용: %s', (_name, over, ok) => {
    const kinds = allow(over)
    expect(kinds.includes('choice')).toBe(ok)
    expect(kinds).toContain('question')
  })

  it.each([
    ['한 단어가 두 번', ['네', '몰라요'], ['choice']],
    ['앞뒤 빈칸은 세지 않는다', ['네', ' 몰라요 '], ['choice']],
    ['6자 낱말까지 한 단어다', ['네', '모르겠어요요'], ['choice']],
    ['7자 낱말이면 강제하지 않는다', ['네', '모르겠습니다요'], ['choice', 'confirm', 'question']],
    ['띄어 쓴 말이면 강제하지 않는다', ['네', '잘 몰라'], ['choice', 'confirm', 'question']],
    ['빈 말은 한 단어가 아니다', ['네', ' '], ['choice', 'confirm', 'question']],
  ])('[AC-16.6] %s', (_name, recentStudentTexts, expected) => {
    expect(allow({ recentStudentTexts })).toEqual(expected)
  })

  it('[AC-16.6] care면 한 단어가 두 번 이어져도 선택지를 내지 않는다', () => {
    const kinds = allow({ recentStudentTexts: ['네', '몰라요'], care: true })
    expect(kinds).toEqual(['confirm', 'question'])
  })

  it('[AC-16.3] 질문 3번과 한 단어 두 번이 겹치면 상한이 이긴다', () => {
    const kinds = allow({ consecutiveQuestions: 3, recentStudentTexts: ['네', '몰라요'] })
    expect(kinds).toEqual(['confirm', 'invite'])
  })

  it.each([
    ['과제가 많이 힘들었어요', '네'],
    ['네', '네 맞아요'],
    ['네', '네'],
  ])('[AC-16.7] 확인 턴 뒤 "네"만 오면 질문 꼴만 허용한다 (%s / %s)', (before, yes) => {
    const kinds = allow({ lastKind: 'confirm', recentStudentTexts: [before, yes] })
    expect(kinds.length).toBeGreaterThan(0)
    expect(kinds.filter((k) => k !== 'question' && k !== 'choice')).toEqual([])
  })
})

const classify = (
  text: string,
  placed: SlotKey[] = [],
  over: { slots?: SlotState[]; lastKind?: SpokenKind; targetSlot?: SlotKey } = {},
) =>
  classifyTurn({
    text,
    placed,
    slots: over.slots ?? past(),
    lastKind: over.lastKind ?? null,
    targetSlot: over.targetSlot ?? 'action',
  })

describe('AI 말의 종류 판정(classifyTurn)', () => {
  it.each([
    ['그때 실제로 제일 먼저 한 일은 뭐였어요?', [], 'question'],
    ['그때 실제로 제일 먼저 한 일은 뭐였어요？ ', [], 'question'],
    ['그다음 이야기도 듣고 싶어요.', [], 'invite'],
    ['양을 줄이고 주말에 다시 봤다는 뜻이에요?', ['reason'], 'confirm'],
    ['그게 제일 중요했던 거예요?', ['meaning'], 'confirm'],
    ['제가 들은 게 맞아요?', ['reason'], 'confirm'],
    ['양을 줄였다는 뜻이에요?', ['action'], 'question'],
    ['양을 줄였다는 뜻이에요?', [], 'question'],
    ['처음 시작할 때, 막혔을 때, 끝났을 때 중 어느 쪽이 떠올라요?', [], 'choice'],
    ['수업 때였어요 아니면 집에서였어요?', [], 'choice'],
    ['셋 중 어느 쪽이 먼저 떠올라요?', [], 'choice'],
    ['셋 중에 어느 쪽이 먼저 떠올라요?', [], 'choice'],
    ['그때 뭐부터 했어요? 천천히 적어 주세요.', [], 'question'],
    ['‘무엇부터 했어요?’', [], 'question'],
    ['공부 중에 제일 막힌 곳은 어디였어요?', [], 'question'],
  ] as const)('[AC-16.8] "%s" (담긴 칸 %j) → %s', (text, placed, kind) => {
    expect(classify(text, [...placed]).kind).toBe(kind)
  })

  it('[AC-16.8] 미래형 문항의 기준 칸에 담긴 말도 확인 턴이 된다', () => {
    expect(classify('리뷰가 중요하다는 뜻이에요?', ['criteria'], { slots: future() })).toEqual({
      kind: 'confirm',
      slot: 'criteria',
    })
  })

  it('[AC-16.4] 확인 턴은 같은 칸에 두 번 나오지 않는다', () => {
    const slots = past({ reason: { confirmUsed: true } })
    expect(classify('그런 뜻이에요?', ['reason'], { slots })).toEqual({
      kind: 'question',
      slot: 'action',
    })
    // 다른 칸에도 담겼으면 아직 안 쓴 칸의 확인이다
    expect(classify('그런 뜻이에요?', ['reason', 'meaning'], { slots })).toEqual({
      kind: 'confirm',
      slot: 'meaning',
    })
  })

  it('[AC-16.4] 연달아 나온 확인 꼴은 질문으로 센다', () => {
    expect(classify('그런 뜻이에요?', ['reason'], { lastKind: 'confirm' }).kind).toBe('question')
  })

  it('[AC-16.1] [AC-16.4] 넘긴 칸은 확인 턴으로 되묻지 않는다', () => {
    const slots = past({ reason: skipped })
    expect(classify('그런 뜻이에요?', ['reason'], { slots }).kind).toBe('question')
  })

  it('[AC-16.9] 초대 턴에는 대상 칸이 없다', () => {
    expect(classify('더 듣고 싶어요.').slot).toBeNull()
  })
})

const settle = (over: Partial<SettleInput> = {}) =>
  settleTurn({
    aiKind: 'question',
    allowed: ['question', 'confirm'],
    lastKind: null,
    recapsSent: 0,
    hasQuote: true,
    ...over,
  })

describe('실제로 내보낼 턴(settleTurn)', () => {
  const atCap = {
    allowed: ['confirm', 'invite'],
    lastKind: 'question',
  } satisfies Partial<SettleInput>

  it.each([
    ['AI가 또 질문하면 되짚기', { aiKind: 'question' }, { kind: 'recap', by: 'code' }],
    ['AI가 선택지를 내도 되짚기', { aiKind: 'choice' }, { kind: 'recap', by: 'code' }],
    ['AI 말이 버려져도 되짚기', { aiKind: null }, { kind: 'recap', by: 'code' }],
    ['되짚기를 2번 썼으면 초대', { recapsSent: 2 }, { kind: 'invite', by: 'code' }],
    ['보여 줄 학생 문장이 없으면 초대', { hasQuote: false }, { kind: 'invite', by: 'code' }],
    ['AI가 확인하면 그대로', { aiKind: 'confirm' }, { kind: 'confirm', by: 'ai' }],
    ['AI가 초대하면 그대로', { aiKind: 'invite' }, { kind: 'invite', by: 'ai' }],
  ] as const)('[AC-16.3] 질문 3번 뒤 %s', (_name, over, expected) => {
    expect(settle({ ...atCap, ...over })).toEqual(expected)
  })

  it.each([
    ['질문은 그대로', {}, { kind: 'question', by: 'ai' }],
    ['버려진 말은 준비된 물음', { aiKind: null }, { kind: 'fallback', by: 'code' }],
  ] as const)('[AC-16.3] 상한 전에는 %s', (_name, over, expected) => {
    expect(settle(over)).toEqual(expected)
  })

  it.each([
    ['choice', { kind: 'choice', by: 'ai' }],
    ['question', { kind: 'choice_prepared', by: 'code' }],
    ['confirm', { kind: 'choice_prepared', by: 'code' }],
    ['invite', { kind: 'choice_prepared', by: 'code' }],
    [null, { kind: 'choice_prepared', by: 'code' }],
  ] as const)('[AC-16.6] 선택지만 허용된 턴에 AI가 %s를 내면', (aiKind, expected) => {
    expect(settle({ allowed: ['choice'], aiKind })).toEqual(expected)
  })

  it('[AC-16.5] 초대가 연달아 두 번째면 준비된 물음으로 바꾼다', () => {
    expect(settle({ aiKind: 'invite', lastKind: 'invite' })).toEqual({
      kind: 'fallback',
      by: 'code',
    })
    expect(settle({ aiKind: 'invite', lastKind: 'question' })).toEqual({ kind: 'invite', by: 'ai' })
  })

  it('[AC-16.7] 확인 턴 뒤 "네"에 AI가 초대하면 준비된 물음이 나간다', () => {
    const allowed = allow({ lastKind: 'confirm', recentStudentTexts: ['네'] })
    expect(settle({ aiKind: 'invite', lastKind: 'confirm', allowed })).toEqual({
      kind: 'fallback',
      by: 'code',
    })
  })

  it('[AC-16.5] 확인 턴 뒤라도 학생이 길게 말했으면 초대가 그대로 나간다', () => {
    const allowed = allow({ lastKind: 'confirm', recentStudentTexts: ['가'.repeat(100)] })
    expect(settle({ aiKind: 'invite', lastKind: 'confirm', allowed })).toEqual({
      kind: 'invite',
      by: 'ai',
    })
  })

  it.each([
    '그때 뭐부터 했어요?',
    '그때 뭐부터 했어요? 천천히 적어 주세요.',
    '집에서였어요, 아니면 학교에서였어요?',
    '그런 뜻이에요?',
  ])('[AC-16.3] AI 글을 판정부터 이어 돌려도 물음표 있는 말은 4번 이어지지 않는다: %s', (text) => {
    // 이유 칸의 확인은 이미 썼다 — 확인 꼴로 상한을 피해 갈 수 없어야 한다.
    const slots = past({ reason: { confirmUsed: true }, meaning: { confirmUsed: true } })
    let lastKind: SpokenKind | null = null
    let consecutiveQuestions = 0
    const fromAi: boolean[] = []
    for (let turn = 0; turn < 8; turn++) {
      const allowed = allow({ consecutiveQuestions, lastKind, slots })
      const ai = classify(text, ['reason'], { slots, lastKind: lastKind ?? undefined })
      const sent = settle({ aiKind: ai.kind, allowed, lastKind })
      fromAi.push(sent.by === 'ai')
      consecutiveQuestions = nextCounters(
        consecutiveQuestions,
        sent.kind,
        ai.slot,
        slots,
      ).consecutiveQuestions
      lastKind = sent.kind
    }
    expect(fromAi).toEqual([true, true, true, false, true, true, true, false])
  })

  it('[AC-16.3] 질문 턴이 3번 이어지면 다음 턴은 질문이 아니다', () => {
    // AI가 매 턴 질문만 하고 학생은 짧게 답하는 대화 20턴을 세 함수로 이어 돌린다.
    for (const texts of [
      ['네', '몰라요'],
      ['과제가 좀 어려웠어요', '집에서 했어요'],
    ]) {
      const sent: SpokenKind[] = []
      let consecutiveQuestions = 0
      for (let turn = 0; turn < 20; turn++) {
        const lastKind = sent.at(-1) ?? null
        const allowed = allow({ consecutiveQuestions, lastKind, recentStudentTexts: texts })
        const { kind } = settleTurn({
          aiKind: 'question',
          allowed,
          lastKind,
          recapsSent: sent.filter((k) => k === 'recap').length,
          hasQuote: true,
        })
        consecutiveQuestions = nextCounters(
          consecutiveQuestions,
          kind,
          'action',
          past(),
        ).consecutiveQuestions
        sent.push(kind)
      }
      const isQ = (k: TurnKind) => ['question', 'choice', 'choice_prepared', 'fallback'].includes(k)
      expect(sent.map(isQ)).toEqual(sent.map((_, i) => i % 4 !== 3))
      expect(sent.filter((k) => k === 'recap')).toHaveLength(2)
    }
  })
})

describe('횟수 세기(nextCounters)', () => {
  // 모든 종류를 적는다 — 종류를 더하면 여기서 빠진 것이 드러난다.
  const AFTER_TWO: Record<TurnKind, [number, SlotKey | null]> = {
    question: [3, 'action'],
    choice: [3, 'action'],
    prepared: [3, 'action'],
    fallback: [3, 'action'],
    choice_prepared: [3, 'action'],
    confirm: [0, null],
    invite: [0, null],
    recap: [0, null],
    mid_recap: [0, null],
    wrap_offer: [0, null],
    resume: [0, null],
    delay: [2, null],
  }

  it.each(TURN_KINDS)('[AC-16.9] [AC-16.10] %s 턴 뒤의 연속 질문 수와 물은 칸', (kind) => {
    const next = nextCounters(2, kind, 'action', past())
    expect([next.consecutiveQuestions, next.askedSlot]).toEqual(AFTER_TWO[kind])
  })

  it.each([
    ['찬 칸', 'action', past({ action: filled })],
    ['닫힌 칸', 'action', past({ action: skipped })],
    ['대상 칸이 없는 질문', null, past()],
    ['이 문항에 없는 칸', 'ahead', past()],
  ] as const)('[AC-16.9] %s은 질문해도 횟수를 올리지 않는다', (_name, target, slots) => {
    expect(nextCounters(0, 'question', target, slots)).toEqual({
      consecutiveQuestions: 1,
      askedSlot: null,
      confirmedSlot: null,
    })
  })

  it('[AC-16.9] 버린 이유 물음 대신 실제로 나간 행동 물음만 한 번 센다', () => {
    // AI는 reason을 물었지만 버려졌고, 준비된 action 물음이 나갔다
    const { kind } = settle({ aiKind: null })
    expect(nextCounters(0, kind, 'action', past()).askedSlot).toBe('action')
  })

  it('[AC-16.4] 확인 턴은 그 칸의 확인을 쓴 것으로 남긴다', () => {
    expect(nextCounters(2, 'confirm', 'reason', past({ reason: filled }))).toEqual({
      consecutiveQuestions: 0,
      askedSlot: null,
      confirmedSlot: 'reason',
    })
  })
})

describe('단계(decidePhase)', () => {
  const said = (slotKey: SlotKey, askedSlot: SlotKey | null): Placement => ({
    slot: slotKey,
    askedSlot,
    movedByStudent: false,
  })

  it.each([
    [0, 'open'],
    [1, 'open'],
    [2, 'open_choices'],
  ] as const)('[AC-16.11] 찬 칸이 없고 질문이 %i번 나갔으면 %s', (questions, phase) => {
    expect(decidePhase(past(), [], questions)).toBe(phase)
  })

  it('[AC-16.11] 찬 칸이 하나라도 있으면 과정이다', () => {
    expect(decidePhase(past({ trigger: filled }), [said('trigger', 'trigger')], 5)).toBe('process')
  })

  it.each(['action', 'trigger'] as const)(
    '[AC-16.11] %s 칸을 물은 질문에 행동으로 답하면 비추기다',
    (asked) => {
      expect(decidePhase(past({ action: filled }), [said('action', asked)], 1)).toBe('reflect')
    },
  )

  it('[AC-16.11] 미래형 문항도 지금 하고 있는 것을 말하면 비추기다', () => {
    const slots = future({ now_doing: filled })
    expect(decidePhase(slots, [said('now_doing', 'future_scene')], 1)).toBe('reflect')
  })

  it('[AC-16.12] 칸을 옮겨 채워도 실제 행동을 말하기 전에는 다음 단계로 가지 않는다', () => {
    const moved = { ...said('action', 'action'), movedByStudent: true }
    expect(decidePhase(past({ action: filled, trigger: filled }), [moved], 3)).toBe('process')
  })

  it.each(['reason', 'meaning', null] as const)(
    '[AC-16.12] 자격증 결과만으로 비추기 단계에 가지 않는다 (물은 칸 %s)',
    (asked) => {
      expect(decidePhase(past({ action: filled }), [said('action', asked)], 3)).toBe('process')
    },
  )

  it('[AC-16.12] 행동 문장을 빼서 칸이 비면 과정으로 돌아간다', () => {
    const slots = past({ trigger: filled })
    expect(decidePhase(slots, [said('action', 'action')], 3)).toBe('process')
  })

  it.each([
    ['빈 채로 넘김 · 찬 칸 1개', past({ action: skipped, trigger: filled }), 'process'],
    [
      '빈 채로 넘김 · 찬 칸 2개',
      past({ action: skipped, trigger: filled, reason: filled }),
      'reflect',
    ],
    [
      '세 번 물어 닫힘 · 찬 칸 2개',
      future({ now_doing: limit, future_scene: filled, ahead: filled }),
      'reflect',
    ],
    [
      '옮겨 채운 뒤 넘김 · 찬 칸 2개',
      past({ action: { filled: true, closedReason: 'skipped' }, trigger: filled }),
      'reflect',
    ],
    [
      '열려 있음 · 찬 칸 3개',
      past({ trigger: filled, reason: filled, meaning: filled }),
      'process',
    ],
  ] as const)('[AC-16.13] 행동 칸이 %s', (_name, slots, phase) => {
    expect(decidePhase(slots, [], 3)).toBe(phase)
  })
})

describe('마무리 제안(wrapupSuggestion)', () => {
  const allFilled = past({ trigger: filled, action: filled, reason: filled, meaning: filled })

  it.each([
    ['11턴 · 빈 칸 있음', 11, past(), 0, 0, false],
    ['12턴', 12, past(), 0, 0, true],
    ['열린 칸이 모두 참', 4, allFilled, 0, 0, true],
    [
      '넘긴 칸 빼고 모두 참',
      4,
      past({ trigger: filled, action: filled, reason: filled, meaning: skipped }),
      0,
      0,
      true,
    ],
    [
      '모두 넘겨서 담긴 말이 없음',
      4,
      past({ trigger: skipped, action: skipped, reason: skipped, meaning: skipped }),
      0,
      0,
      false,
    ],
    ['"모르겠어요" 2번', 4, past(), 2, 0, false],
    ['"모르겠어요" 3번', 4, past(), 3, 0, true],
    ['한 번 제안했고 14턴 · 모두 참', 14, allFilled, 3, 1, false],
    ['한 번 제안했고 15턴', 15, past(), 0, 1, true],
    ['두 번 제안했으면 30턴이어도', 30, allFilled, 3, 2, false],
  ])('[AC-16.14] %s', (_name, turns, slots, dontKnow, given, expected) => {
    expect(wrapupSuggestion(turns, slots, dontKnow, given)).toBe(expected)
  })
})

describe('진행 신호(progressSignal)', () => {
  const oneLeft = past({ trigger: filled, action: filled, meaning: skipped })

  it('[AC-16.15] 열린 빈 칸이 하나 남으면 그 칸을 알려 준다', () => {
    expect(progressSignal(oneLeft, false)).toBe('reason')
  })

  it.each([
    ['이미 한 번 나갔으면', oneLeft, true],
    ['빈 칸이 둘이면', past({ trigger: filled, action: filled }), false],
    [
      '빈 칸이 없으면',
      past({ trigger: filled, action: filled, reason: filled, meaning: limit }),
      false,
    ],
  ])('[AC-16.15] %s 신호가 없다', (_name, slots, sent) => {
    expect(progressSignal(slots, sent)).toBeNull()
  })
})

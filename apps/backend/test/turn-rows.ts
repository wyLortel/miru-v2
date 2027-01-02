// 대화 한 턴의 합성 재료 — context·guard·compose 시험이 함께 쓴다(스펙 22). 학생 글은 합성만(D-048-4)
import { catalog } from '../src/catalog/catalog'
import type { SlotKey } from '../src/catalog/types'
import { CAUTIONS_V1 } from '../src/catalog/cautions.v1'
import { checkTurnOutput, type TurnCheck, type TurnOutput } from '../src/guard/guard'
import { buildTurnInput, type TalkLine, type TurnInputArgs } from '../src/talk/context'
import type { SlotState } from '../src/turnPolicy/types'

export const QUESTION = catalog.listQuestions().find((q) => q.type === 'single_experience')!
// 진짜 목록은 우영이 #151에서 정한다. 시험은 뜻이 없는 낱말로 한다
export const CARE_WORD = '가짜낱말'

export const slots = (over: Partial<Record<SlotKey, Partial<SlotState>>> = {}): SlotState[] =>
  QUESTION.slots.map(({ key, role }) => ({
    key,
    role,
    filled: false,
    askedCount: 0,
    closedReason: null,
    confirmUsed: false,
    ...over[key],
  }))

export const said = (no: number, ...texts: string[]): TalkLine => ({
  role: 'student',
  id: `m${no}`,
  no,
  fragments: texts.map((text, i) => ({ no: i + 1, text })),
  excluded: false,
})
export const asked = (
  no: number,
  targetSlot: SlotKey | null,
  kind: Extract<TalkLine, { role: 'ai' }>['kind'] = 'question',
): TalkLine => ({ role: 'ai', no, kind, targetSlot, excluded: false })

export const args = (over: Partial<TurnInputArgs> = {}): TurnInputArgs => ({
  question: QUESTION,
  slots: slots(),
  lines: [asked(1, 'trigger'), said(2, '도서 대출 프로그램을 만들었어요.')],
  drafts: [],
  phase: 'process',
  mode: 'normal',
  focusSlot: null,
  consecutiveQuestions: 0,
  helpButton: false,
  tipShown: false,
  cautions: CAUTIONS_V1,
  instructionsLength: 0,
  careWords: [CARE_WORD],
  ...over,
})

export const aiOut = (over: Partial<TurnOutput> = {}): TurnOutput => ({
  ack: '',
  question: '그때 제일 먼저 해 본 건 뭐였어요?',
  target_slot: 'action',
  slot_assignments: [],
  caution_item: null,
  ...over,
})

// 재료 만들기 → AI 답 → 검사까지 한 번에
export function check(
  output: TurnOutput | null,
  over: Partial<TurnInputArgs> = {},
  more: Partial<TurnCheck> = {},
) {
  const a = args(over)
  const sent = buildTurnInput(a)!
  return checkTurnOutput({
    output,
    sent,
    slots: a.slots,
    excludedNow: new Set(),
    lastAiText: null,
    recapsSent: 0,
    midRecapSent: false,
    careWords: a.careWords,
    ...more,
  })
}

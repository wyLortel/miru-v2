// 코드가 고르는 준비된 물음. 같은 글은 한 대화에 한 번만 나간다(D-075).
import { preparedQuestions } from '../catalog/catalog'
import type { Question, SlotKey } from '../catalog/types'
import { isOpen, type SlotState } from '../turnPolicy/types'
import { CHOICES, INVITE, SLOT_USED_UP } from './phrases'

export interface PreparedFrom {
  question: Question
  slots: readonly SlotState[]
  sentTexts: readonly string[] // 이 대화에서 나간 교수님 말(body)
}

// 지금 칸이 맨 앞: 열린 빈 칸부터, 다음은 열린 찬 칸
export const slotsToAsk = (slots: readonly SlotState[]): SlotState[] => {
  const open = slots.filter(isOpen)
  return [...open.filter((s) => !s.filled), ...open.filter((s) => s.filled)]
}

export function preparedQuestion(from: PreparedFrom): { text: string; slot: SlotKey | null } {
  const unused = (text: string) => !from.sentTexts.some((sent) => sent.includes(text))
  for (const { key } of slotsToAsk(from.slots)) {
    const text = preparedQuestions(from.question, key).find(unused)
    if (text) return { text, slot: key }
    if (unused(SLOT_USED_UP)) return { text: SLOT_USED_UP, slot: null }
  }
  return { text: INVITE, slot: null }
}

export function preparedChoice(from: PreparedFrom) {
  const slot = slotsToAsk(from.slots).find(
    (s) => !from.sentTexts.some((sent) => sent.includes(CHOICES[s.role].text)),
  )
  return slot ? { ...CHOICES[slot.role], slot: slot.key } : null
}

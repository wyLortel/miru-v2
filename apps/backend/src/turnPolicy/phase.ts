import type { SlotKey } from '../catalog/types'
import { FILLED_TO_REFLECT, OPEN_QUESTIONS_BEFORE_CHOICES } from './devices'
import { isOpen, type SlotState } from './types'

// 꺼내기 → 꺼내기-선택지 → 과정 → 비추기. 정리는 학생이 버튼으로만 간다(AC-01).
export type Phase = 'open' | 'open_choices' | 'process' | 'reflect'

// 서버가 학생 원문으로 확인한 배정 하나(BR-416). 학생이 뺀 문장은 넣지 않는다.
export interface Placement {
  slot: SlotKey
  askedSlot: SlotKey | null // 그 말 바로 앞 질문의 대상 칸
  movedByStudent: boolean
}

// 저장하지 않고 매 턴 계산한다. 칸이 찼는지가 아니라 "행동을 물었을 때 행동으로 답했나"를 본다(D-019-1).
// questionsSent: 이 대화에서 나간 질문 꼴 턴의 수.
export function decidePhase(
  slots: readonly SlotState[],
  placements: readonly Placement[],
  questionsSent: number,
): Phase {
  const filledCount = slots.filter((s) => s.filled).length
  if (filledCount === 0) {
    return questionsSent >= OPEN_QUESTIONS_BEFORE_CHOICES ? 'open_choices' : 'open'
  }

  const roleOf = (key: SlotKey | null) => slots.find((s) => s.key === key)?.role
  const actionSlots = slots.filter((s) => s.role === 'action')
  const toldAction = placements.some((p) => {
    const asked = roleOf(p.askedSlot)
    return (
      !p.movedByStudent &&
      actionSlots.some((s) => s.key === p.slot && s.filled) &&
      (asked === 'action' || asked === 'scene')
    )
  })
  if (toldAction) return 'reflect'

  // 행동 칸을 더 물을 수 없으면 위 조건은 영영 안 채워진다(07 Q4, 스펙 16 정한 것 3).
  const cannotAskAction = !actionSlots.some(isOpen)
  return cannotAskAction && filledCount >= FILLED_TO_REFLECT ? 'reflect' : 'process'
}

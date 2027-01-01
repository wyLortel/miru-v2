import type { SlotKey } from '../catalog/types'
import { isOpen, isQuestionKind, type SlotState, type TurnKind } from './types'

export interface Counters {
  consecutiveQuestions: number // 새 값
  askedSlot: SlotKey | null // 물은 횟수를 +1 할 칸
  confirmedSlot: SlotKey | null // 확인 턴을 쓴 칸(confirm_used)
}

// 화면에 실제로 나간 말로만 센다 — 버려진 AI 물음의 칸은 세지 않는다(BR-403, Codex 02-1).
// slots는 이번 학생 말을 담고 닫기까지 끝낸 상태(decideLimits의 결과).
export function nextCounters(
  consecutiveQuestions: number,
  sentKind: TurnKind,
  targetSlot: SlotKey | null,
  slots: readonly SlotState[],
): Counters {
  const none = { askedSlot: null, confirmedSlot: null }
  // 늦음 안내가 수를 0으로 되돌리면 [다시 보내기] 뒤에 질문이 세 번 더 이어진다(D-075).
  if (sentKind === 'delay') return { ...none, consecutiveQuestions }

  const target = slots.find((s) => s.key === targetSlot)
  if (!isQuestionKind(sentKind)) {
    const confirmedSlot = sentKind === 'confirm' && target ? target.key : null
    return { ...none, consecutiveQuestions: 0, confirmedSlot }
  }
  const emptyOpen = target && isOpen(target) && !target.filled
  return {
    ...none,
    consecutiveQuestions: consecutiveQuestions + 1,
    askedSlot: emptyOpen ? target.key : null,
  }
}

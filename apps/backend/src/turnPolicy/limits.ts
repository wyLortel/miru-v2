import type { SlotKey } from '../catalog/types'
import { MAX_ASKS_PER_SLOT } from './devices'
import type { SlotState } from './types'

// 학생 말을 칸에 담은 뒤에 부른다 — 세 번째 물음에 답할 기회를 준 다음 닫아야 한다(BR-403).
// placed: 이번 학생 말이 담긴 칸.
export function decideLimits(slots: readonly SlotState[], placed: readonly SlotKey[]): SlotState[] {
  return slots.map((s) => {
    const filled = s.filled || placed.includes(s.key)
    // 한 번 닫힌 칸은 다시 열지 않는다(BR-402·405). 찬 칸은 횟수로 닫지 않는다(BR-404).
    const overLimit = !filled && s.askedCount >= MAX_ASKS_PER_SLOT
    return { ...s, filled, closedReason: s.closedReason ?? (overLimit ? 'limit' : null) }
  })
}

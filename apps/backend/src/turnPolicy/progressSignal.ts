import type { SlotKey } from '../catalog/types'
import { isOpen, type SlotState } from './types'

// "이제 ○○ 이야기만 조금 더 들으면 돼요"를 낼 칸. 글은 붙이는 쪽이 정한다 — 칸 이름을 그대로 쓰면 숙제로 읽힌다(NC-02).
export function progressSignal(slots: readonly SlotState[], alreadySent: boolean): SlotKey | null {
  if (alreadySent) return null
  const [first, ...rest] = slots.filter((s) => isOpen(s) && !s.filled)
  return first && rest.length === 0 ? first.key : null
}

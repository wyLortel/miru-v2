import {
  DONT_KNOW_STREAK,
  FIRST_WRAPUP_TURN,
  MAX_WRAPUP_SUGGESTIONS,
  SECOND_WRAPUP_TURN,
} from './devices'
import { isOpen, type SlotState } from './types'

// 제안만 한다 — 대화를 끝내는 것은 학생의 버튼이다(BR-408).
// turns: 이 대화의 학생 말 수. given: 이미 한 제안 수(talks.wrapup_suggestions).
export function wrapupSuggestion(
  turns: number,
  slots: readonly SlotState[],
  dontKnowStreak: number,
  given: number,
): boolean {
  if (given >= MAX_WRAPUP_SUGGESTIONS) return false
  // 두 번째는 횟수로만 — 칸은 계속 차 있어서, 아니면 "조금 더 이야기할게요" 바로 다음 턴에 또 묻는다(NC-03).
  if (given > 0) return turns >= SECOND_WRAPUP_TURN

  // 모두 넘겨서 담긴 말이 없으면 정리할 것도 없다.
  const nothingLeftToAsk = slots.some((s) => s.filled) && slots.every((s) => s.filled || !isOpen(s))
  return nothingLeftToAsk || turns >= FIRST_WRAPUP_TURN || dontKnowStreak >= DONT_KNOW_STREAK
}

import { FILLED_TO_MID_RECAP, QUESTION_RUN_TO_MID_RECAP } from './devices'
import { isOpen, isQuestionKind, type SlotState, type TurnKind } from './types'

// 학생 화면에서 물음표로 끝나는 턴. 확인·되짚기도 센다 — 연속 질문 수는 확인 턴에 0이 되어서
// "~했군요. ~요?"가 계속 이어지는 것을 못 막는다(02 4-2).
const endsWithQuestion = (kind: TurnKind): boolean =>
  isQuestionKind(kind) || kind === 'confirm' || kind === 'recap' || kind === 'wrap_offer'

// 물음표로 끝난 교수님 턴이 지금까지 몇 번 이어졌나. kinds는 오래된 것부터.
export function questionRun(kinds: readonly TurnKind[]): number {
  let run = 0
  for (const kind of kinds) {
    if (kind === 'delay') continue // 늦음 안내는 교수님의 말이 아니다(D-075)
    run = endsWithQuestion(kind) ? run + 1 : 0
  }
  return run
}

const openFilled = (slots: readonly SlotState[]) =>
  slots.filter((s) => isOpen(s) && s.filled).length

// 물음만 이어지면 심문처럼 느껴진다 → 대화당 한 번 쉬어 간다(D-056).
// before·after: 이번 학생 말을 칸에 담기 전과 뒤.
export function midRecapDue(
  alreadySent: boolean,
  run: number,
  before: readonly SlotState[],
  after: readonly SlotState[],
): boolean {
  if (alreadySent) return false
  const justFilled =
    openFilled(before) < FILLED_TO_MID_RECAP && openFilled(after) >= FILLED_TO_MID_RECAP
  return justFilled || run >= QUESTION_RUN_TO_MID_RECAP
}

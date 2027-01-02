// 지침 조립(순수). 문장은 professor.v1.ts에만 있고, 여기서는 이번 턴에 넣을 것만 고른다.
// 약한 모델이라 지금 필요한 것만 넣는다(04_AI설계/03 1절, PC-01). 학생 글은 절대 여기에 넣지 않는다(BR-311).
import type { Question } from '../catalog/types'
import type { Mode } from '../talk/context'
import type { Phase } from '../turnPolicy/phase'
import type { AiTurnKind } from '../turnPolicy/types'
import {
  ALLOWED_LINE,
  EXAMPLES,
  FIXED,
  GOALS,
  GUIDES,
  KIND_NAMES,
  MODE_LINES,
  OUTPUT,
  PREFER_UNIV,
} from './professor.v1'

// 지침의 글자 예산(03 2절 "합계 약 1,800~2,150자"의 낮은 쪽, 지금 가장 긴 조합은 1,737자).
// 재료를 자를 때 이만큼을 지침 몫으로 뺀다 — 크게 잡으면 학생이 한 말이 그만큼 먼저 잘린다.
// 지침은 재료를 자른 뒤에야 정해져서(care·허용 종류) 가장 긴 경우로 잡는다
export const MAX_INSTRUCTIONS = 1_800

export interface PromptTurn {
  question: Pick<Question, 'code' | 'title' | 'type' | 'companyExperience'>
  phase: Phase
  mode: Mode
  care: boolean
  allowed: readonly AiTurnKind[]
  turnNo: number // 예시가 둘이면 번갈아 쓴다 — 같은 예시만 보이면 그 물음을 베껴 되풀이한다(PC-03)
}

const MODE_LINE: Partial<Record<Mode, string>> = MODE_LINES

export function buildInstructions(turn: PromptTurn): string {
  const { question, mode, allowed } = turn
  // care면 그 지시 하나뿐이다: "더 묻지 마세요"와 "하나씩 물어 주세요"를 함께 주면 약한 모델이 헷갈린다.
  // 문항 안내와 예시도 경험을 파고드는 말이라 뺀다
  if (turn.care) return [FIXED, GOALS.care, OUTPUT].join('\n\n')

  const onlyChoice = allowed.length === 1 && allowed[0] === 'choice'
  const stage = question.type === 'future_hope' ? 'future' : turn.phase
  const goal = mode === 'how_to_say' ? mode : stage
  // 미래형은 칸 키가 달라 다른 예시를 못 쓴다 — 없는 칸을 베끼면 말도 배정도 버려진다
  const modeBank =
    mode === 'answer_request' || mode === 'how_to_say' ? mode : onlyChoice ? 'open_choices' : stage
  const bank = stage === 'future' && mode !== 'answer_request' ? stage : modeBank
  const examples = EXAMPLES[bank]
  return [
    FIXED,
    [
      GOALS[goal],
      `${ALLOWED_LINE}${allowed.map((kind) => KIND_NAMES[kind]).join(', ')}`,
      onlyChoice && MODE_LINES.only_choice,
      MODE_LINE[mode],
    ]
      .filter(Boolean)
      .join('\n'),
    [
      `문항: ${question.title}`,
      GUIDES[question.code],
      question.companyExperience === 'prefer_univ' && PREFER_UNIV,
    ]
      .filter(Boolean)
      .join(' '),
    examples[turn.turnNo % examples.length],
    OUTPUT,
  ].join('\n\n')
}

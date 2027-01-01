import type { SlotKey } from '../catalog/types'
import { LONG_TEXT, MAX_CONSECUTIVE_QUESTIONS, MAX_RECAPS, ONE_WORD, SHORT_TEXT } from './devices'
import type { Phase } from './phase'
import {
  isOpen,
  isReasonOrMeaning,
  type AiTurnKind,
  type SlotState,
  type SpokenKind,
} from './types'

const lengthOf = (text: string): number => [...text.trim()].length

const isShort = (text: string): boolean => lengthOf(text) <= SHORT_TEXT

const isOneWord = (text: string): boolean => {
  const length = lengthOf(text)
  return length > 0 && length <= ONE_WORD && !/\s/.test(text.trim())
}

export interface AllowInput {
  consecutiveQuestions: number
  lastKind: SpokenKind | null
  recentStudentTexts: readonly string[] // 오래된 것부터, 마지막이 이번 말
  slots: readonly SlotState[]
  phase: Phase
  helpButton: boolean // 기억이 안 나요 · 다르게 물어봐요
  care: boolean
}

// AI를 부르기 전에 "이번 턴에 해도 되는 말"을 정해 재료에 넣는다(06 4-1).
export function allowedTurnKinds(input: AllowInput): AiTurnKind[] {
  const { lastKind, slots, care } = input
  const lastTwo = input.recentStudentTexts.slice(-2)
  const twice = (test: (text: string) => boolean) => lastTwo.length === 2 && lastTwo.every(test)
  const capped = input.consecutiveQuestions >= MAX_CONSECUTIVE_QUESTIONS

  // 선택지도 질문이라 상한이 먼저다 — 아니면 짧게 답하는 학생일수록 질문이 끝없이 이어진다(스펙 16 정한 것 1).
  if (!capped && !care && twice(isOneWord)) return ['choice']

  const kinds: AiTurnKind[] = []
  if (!capped) {
    kinds.push('question')
    if (!care && (twice(isShort) || input.helpButton || input.phase === 'open_choices')) {
      kinds.push('choice')
    }
  }
  // 어느 칸에 담길지는 AI 답이 와야 알아서, 여기서는 쓸 수 있는 칸이 남았는지만 본다. 칸마다 1번은 classifyTurn이 지킨다.
  const canConfirm = slots.some((s) => isOpen(s) && isReasonOrMeaning(s) && !s.confirmUsed)
  if (canConfirm && lastKind !== 'confirm') kinds.push('confirm')

  const saidALot = lengthOf(lastTwo.at(-1) ?? '') >= LONG_TEXT
  if ((capped || saidALot) && lastKind !== 'invite') kinds.push('invite')
  return kinds
}

// 초대는 물음표가 없는 말이다(06 4-1). 끝만 보면 "뭐부터 했어요? 천천히 적어 주세요."가 상한을 빠져나간다.
const HAS_QUESTION = /[?？]/
const CONFIRM_SHAPE = /(뜻이에요|거예요|맞아요)[?？]$/
// 보기 꼴(02 4-2): 쉼표 · "A, B 중 어느 쪽" · "아니면". "공부 중에 제일"은 보기가 아니다.
const CHOICE_SHAPE = /[,，、]|아니면|중(에서|에)?\s+(어느|어떤|뭐|무엇|하나)/

export interface ClassifyInput {
  text: string // AI의 question 글
  targetSlot: SlotKey | null // AI가 적은 대상 칸
  placed: readonly SlotKey[] // 번호 검사를 지난 이번 말의 칸
  slots: readonly SlotState[]
  lastKind: SpokenKind | null
}

// AI에게 종류를 묻지 않고 글의 모양으로 판정한다(06 4-1). 규칙은 거칠다 — 첫 실사용에서 다시 본다.
export function classifyTurn(input: ClassifyInput): { kind: AiTurnKind; slot: SlotKey | null } {
  const text = input.text.trim()
  if (!HAS_QUESTION.test(text)) return { kind: 'invite', slot: null }

  if (CONFIRM_SHAPE.test(text) && input.lastKind !== 'confirm') {
    const target = input.slots.find(
      (s) => input.placed.includes(s.key) && isOpen(s) && isReasonOrMeaning(s) && !s.confirmUsed,
    )
    if (target) return { kind: 'confirm', slot: target.key }
  }
  // 조건에 안 맞는 확인 꼴은 질문으로 센다 — 아니면 확인 꼴로 상한을 피해 간다(CM-D8).
  return { kind: CHOICE_SHAPE.test(text) ? 'choice' : 'question', slot: input.targetSlot }
}

export interface SettleInput {
  aiKind: AiTurnKind | null // null = AI 말이 검사에서 버려짐(D-075-5)
  allowed: readonly AiTurnKind[] // 같은 턴의 allowedTurnKinds 결과
  lastKind: SpokenKind | null
  recapsSent: number // 이 대화에서 나간 되짚기 수
  hasQuote: boolean // 되짚기에 따옴표로 보여 줄 학생 문장이 있나
}

// AI가 허용을 어겨도 약속은 코드가 지킨다(DC-15). by가 'code'면 AI의 question 글은 버린다.
export function settleTurn(input: SettleInput): { kind: SpokenKind; by: 'ai' | 'code' } {
  const { aiKind, allowed } = input
  const canAsk = allowed.includes('question') || allowed.includes('choice')

  if (!canAsk && aiKind !== 'confirm' && aiKind !== 'invite') {
    const canRecap = input.recapsSent < MAX_RECAPS && input.hasQuote
    return { kind: canRecap ? 'recap' : 'invite', by: 'code' } // 스펙 16 정한 것 2
  }
  const choiceOnly = canAsk && !allowed.includes('question')
  if (choiceOnly && aiKind !== 'choice') return { kind: 'choice_prepared', by: 'code' }
  if (aiKind === null) return { kind: 'fallback', by: 'code' }
  // 초대가 두 번 이어지거나, 확인에 "네"만 온 뒤 또 물음이 없으면 대화가 멈춘다(06 STEP 5).
  const stalls =
    input.lastKind === 'invite' || (input.lastKind === 'confirm' && !allowed.includes('invite'))
  if (aiKind === 'invite' && stalls) return { kind: 'fallback', by: 'code' }
  return { kind: aiKind, by: 'ai' }
}

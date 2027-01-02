import type { SlotKey, SlotRole } from '../catalog/types'

// 저장되는 이름(talk_messages.turn_kind, 06 4-1). DB는 글자 꼴만 보고 값 목록은 여기가 정한다(05 14-0 M1).
export const TURN_KINDS = [
  'question',
  'choice',
  'confirm',
  'invite',
  'recap',
  'mid_recap',
  'wrap_offer',
  'prepared', // 코드가 낸 준비된 물음(첫 물음·넘기기 뒤)
  'fallback', // 검사에 걸려 대신 나간 준비된 물음
  'choice_prepared', // 준비된 보기 물음(D-056)
  'resume',
  'delay', // 늦음 안내(D-075)
] as const
export type TurnKind = (typeof TURN_KINDS)[number]

// 늦음 안내는 답 자리를 잠깐 채울 뿐 학생에게 한 말이 아니다(D-075). "바로 앞 턴"을 볼 때는
// 부르는 쪽이 건너뛴다 — 아니면 [다시 보내기] 뒤에 확인·초대가 두 번 이어진다.
export type SpokenKind = Exclude<TurnKind, 'delay'>

// AI가 고를 수 있는 종류. 나머지는 코드만 낸다.
export type AiTurnKind = 'question' | 'choice' | 'confirm' | 'invite'

export interface SlotState {
  key: SlotKey
  role: SlotRole
  filled: boolean // 빠지지 않은 학생 문장이 1개 이상
  askedCount: number
  closedReason: 'skipped' | 'limit' | null
  confirmUsed: boolean
}

export const isOpen = (s: SlotState): boolean => s.closedReason === null

// 칸 키가 아니라 역할로 본다 — 미래형 문항은 키가 criteria·ahead다(스펙 13).
export const isReasonOrMeaning = (s: Pick<SlotState, 'role'>): boolean =>
  s.role === 'thought' || s.role === 'meaning'

const QUESTION_KINDS: ReadonlySet<TurnKind> = new Set([
  'question',
  'choice',
  'prepared',
  'fallback',
  'choice_prepared',
])

// 학생에게 질문으로 보이는 턴. 연속 질문 수와 물은 횟수가 같은 기준을 쓴다.
export const isQuestionKind = (kind: TurnKind): boolean => QUESTION_KINDS.has(kind)

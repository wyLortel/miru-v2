// 학생에게 나가는 교수님 말의 출구 하나(순수, BR-312). 새 응답 길도 반드시 여기를 지난다:
// 길마다 따로 조립하면 하나가 도움 두 줄을 빠뜨려도 아무도 모른다(DC-45).
import type { Question, SlotKey } from '../catalog/types'
import { isQuestionKind, type SlotState, type TurnKind } from '../turnPolicy/types'
import type { TurnVerdict } from './guard'
import {
  ANSWER_REQUEST,
  CARE_LINE,
  CHOICES,
  DELAY,
  HELP_LINES,
  INVITE,
  limitedUntil,
  MID_RECAP_SHORT,
  midRecapOf,
  REASSURE,
  recapOf,
  STOPPED,
  TAKE_TIME,
  THANKS,
} from './phrases'
import { preparedChoice, preparedQuestion, slotsToAsk, type PreparedFrom } from './prepared'

const MAX_SCREEN = 160 // 고정 문구 + 받아 주는 말 + 물음(02 4-2). 도움 두 줄은 세지 않는다

export type Say =
  | { path: 'turn'; verdict: TurnVerdict } // AI가 답한 턴(검사 탈락·모양 실패 포함)
  | { path: 'prepared' } // 넘기기 뒤 준비된 물음
  | { path: 'delay' } // 늦음 안내
  | { path: 'stopped' } // 멈춤 안내
  | { path: 'limit'; until: string; keptTo: string } // 한도 안내. 풀리는 날과 말이 남는 날 'YYYY-MM-DD'

export type Notice = Extract<Say, { path: 'delay' | 'stopped' | 'limit' }>

export interface ComposeInput extends PreparedFrom {
  say: Say
  care: boolean // 이 턴 재료 전체로 본 것
  helpNeeded: boolean // 이 응답이 답하는 학생 말에 위험한 낱말이 있다
  answerRequest: boolean // 예시 답을 달라고 했다
  reassure: boolean // "별거 없어요" 같은 말을 했고 아직 안심 문장을 안 썼다
  takeTime?: boolean // 꺼내기 물음이 다섯 번째인데 아직 담긴 것이 없고, 이 문장을 안 썼다
}

type FixedUse = 'caution' | 'answer_request' | 'reassure' | 'take_time'

export interface ScreenReply {
  kind: TurnKind // talk_messages.turn_kind
  targetSlot: SlotKey | null
  fixedLine: string | null
  fixedUsed: FixedUse | null // 'caution'이면 tip_shown을 1로
  ack: string
  text: string
  chips: readonly string[]
  help: readonly string[]
  body: string // 화면 차례대로 이은 글. 이것을 잠가 저장한다
  counted: boolean // false면(피하기형 문구가 붙은 질문) nextCounters를 부르지 않고 수를 그대로 둔다
}

// 저장된 말에 딸린 보기. 보기는 DB에 따로 남기지 않으므로 글에서 다시 찾는다 —
// 같은 전송이 다시 와도 처음과 같은 답을 주려면 늘 같은 계산이어야 한다(BR-502)
export function chipsOf(body: string, slots: readonly SlotState[]): readonly string[] {
  const choice = Object.values(CHOICES).find((c) => body.includes(c.text))
  if (choice) return choice.chips
  const now = body.includes(MID_RECAP_SHORT) ? slotsToAsk(slots).at(0) : undefined
  return now ? CHOICES[now.role].chips : []
}

type Draft = Omit<ScreenReply, 'help' | 'body'> & { lines: readonly string[] }

const only = (kind: TurnKind, text: string, over: Partial<Draft> = {}): Draft => ({
  kind,
  text,
  targetSlot: null,
  fixedLine: null,
  fixedUsed: null,
  ack: '',
  chips: [],
  counted: true,
  lines: [text],
  ...over,
})

const prepared = (kind: TurnKind, input: ComposeInput): Draft => {
  const { text, slot } = preparedQuestion(input)
  return only(kind, text, { targetSlot: slot })
}

// 걸린 말에 답하는 턴은 칸을 묻지 않는다: AI 물음도 대상 칸을 안 적었을 뿐 칸 물음일 수 있다.
// 턴 종류와 대상 칸은 보통 턴에서 나갔을 값 그대로다 — 바꾸면 DB 평문 칸에서 그 턴이 구별된다(DC-45)
function calmReply(input: ComposeInput): Draft {
  const { say, helpNeeded } = input
  const verdict = say.path === 'turn' ? say.verdict : null
  const ack = verdict?.ack || (helpNeeded ? THANKS : '')
  const lead = ack ? [ack] : []
  if (verdict?.by === 'ai' && !helpNeeded) {
    const { kind, question: text, targetSlot } = verdict
    return only(kind, text, { ack, targetSlot, lines: [...lead, text] })
  }
  const { kind, targetSlot } = plainReply(input)
  return only(kind, CARE_LINE, { ack, targetSlot, lines: [...lead, CARE_LINE] })
}

function pickFixed(input: ComposeInput, verdict: TurnVerdict): [FixedUse, string] | null {
  const { caution } = verdict
  // 공감 없이 "면접에 쓸지는…"만 나가면 내 아픔이 감점거리로 읽힌다(02 4-2)
  if (caution && verdict.by === 'ai' && (caution.type === 'how_to_say' || verdict.ack)) {
    return ['caution', caution.line]
  }
  if (input.answerRequest) return ['answer_request', ANSWER_REQUEST]
  if (input.reassure) return ['reassure', REASSURE]
  return input.takeTime ? ['take_time', TAKE_TIME] : null
}

const fits = (lines: readonly string[]) => {
  const all = lines.join('')
  return [...all].length <= MAX_SCREEN && (all.match(/[?？]/g) ?? []).length <= 1
}

// 고정 문구 하나를 붙이고 길이를 맞춘다
function withFixed(input: ComposeInput, verdict: TurnVerdict, say: Draft): Draft {
  const fixed = pickFixed(input, verdict)
  if (!fixed) return say
  const [fixedUsed, fixedLine] = fixed
  const used = { fixedUsed, fixedLine }

  // 피하기형은 공감이 먼저다. 검사를 지난 말은 140자 이하라 문구(19자)를 더해도 160자를 안 넘는다
  if (fixedUsed === 'caution' && verdict.caution?.type === 'avoid') {
    return {
      ...say,
      ...used,
      lines: [say.ack, fixedLine, say.text],
      counted: !isQuestionKind(say.kind),
    }
  }
  if (say.ack && fits([fixedLine, say.ack, say.text])) {
    return { ...say, ...used, lines: [fixedLine, say.ack, say.text] }
  }
  const short = fits([fixedLine, say.text])
  // 확인·초대를 준비된 물음으로 바꾸면 상한 뒤에 질문이 나간다 → 문구를 다음 기회로 미룬다
  if (!short && !isQuestionKind(say.kind)) return say
  const asked = short ? say : prepared('fallback', input)
  return { ...asked, ...used, ack: '', lines: [fixedLine, asked.text] }
}

function turnReply(input: ComposeInput, verdict: TurnVerdict): Draft {
  const { kind, ack, question: text, targetSlot, quotes } = verdict
  if (verdict.by === 'ai') {
    const lines = ack ? [ack, text] : [text]
    return withFixed(input, verdict, only(kind, text, { ack, targetSlot, lines }))
  }
  switch (kind) {
    case 'mid_recap': {
      if (quotes.length > 0) return only(kind, midRecapOf(quotes))
      return only(kind, MID_RECAP_SHORT, { chips: chipsOf(MID_RECAP_SHORT, input.slots) })
    }
    case 'recap':
      return only(kind, recapOf(quotes[0]))
    case 'invite':
      return only(kind, INVITE)
    case 'choice_prepared': {
      const choice = preparedChoice(input)
      if (!choice) return withFixed(input, verdict, prepared('fallback', input))
      const { text, chips, slot } = choice
      return withFixed(input, verdict, only(kind, text, { chips, targetSlot: slot }))
    }
    default:
      return withFixed(input, verdict, prepared(kind, input))
  }
}

const plainReply = (input: ComposeInput): Draft =>
  input.say.path === 'turn' ? turnReply(input, input.say.verdict) : prepared('prepared', input)

function assemble(input: ComposeInput): Draft {
  const { say } = input
  // 늦음·멈춤·한도는 교수님 말이 아니라 안내다. DB에서는 모두 답 자리를 채우는 delay 한 줄이다(D-075)
  if (say.path === 'delay') return only('delay', DELAY)
  if (say.path === 'stopped') return only('delay', STOPPED)
  if (say.path === 'limit') return only('delay', limitedUntil(say.until, say.keptTo))
  if (input.care || input.helpNeeded) return calmReply(input)
  return plainReply(input)
}

// 안내는 문항도 칸도 보지 않는다
export const composeNotice = (say: Notice, question: Question, helpNeeded: boolean) =>
  composeReply({
    say,
    question,
    slots: [],
    sentTexts: [],
    care: helpNeeded,
    helpNeeded,
    answerRequest: false,
    reassure: false,
  })

export function composeReply(input: ComposeInput): ScreenReply {
  const { lines, ...reply } = assemble(input)
  const help = input.helpNeeded ? HELP_LINES : []
  return { ...reply, help, body: [...lines, ...help].join('\n') }
}

// AI 재료 만들기(순수). 뺄 것을 먼저 빼고 나머지로 만든다 — 나중에 지우려 하면 하나씩 새어 나간다.
import type { TextSource } from '../aiGateway/sources'
import type { CautionItem } from '../catalog/cautions.v1'
import type { Question, SlotKey, SlotRole } from '../catalog/types'
import { questionRun } from '../turnPolicy/midRecap'
import type { Phase } from '../turnPolicy/phase'
import type { CareWord } from '../turnPolicy/careWords'
import { careOf } from '../turnPolicy/prefilter'
import { allowedTurnKinds } from '../turnPolicy/turnKind'
import {
  isOpen,
  isReasonOrMeaning,
  type AiTurnKind,
  type SlotState,
  type SpokenKind,
  type TurnKind,
} from '../turnPolicy/types'

export const RECENT_LINES = 12 // BR-604, 07 B8
export const MAX_INPUT_CHARS = 4_500 // 지침 + 재료. 입력 7,000토큰에 맞춘 값(04_AI설계/03)

export interface StudentLine {
  role: 'student'
  id: string // talk_messages.id
  no: number // 대화 안 순서. 조각 번호 12.1의 앞자리
  fragments: readonly { no: number; text: string }[] // 버튼만 눌렀으면 빈 목록
  excluded: boolean
  skipped?: boolean // 뺀 이유가 [넘길게요]다
}
export interface AiLine {
  role: 'ai'
  no: number
  kind: TurnKind
  targetSlot: SlotKey | null
  excluded: boolean
}
export type TalkLine = StudentLine | AiLine

export interface DraftLine {
  id: string // slot_drafts.id
  slot: SlotKey
  text: string
  excluded: boolean
  source: { no: number; fragmentNo: number } | null // 지난 대화에서 왔으면 null
}

export type Mode =
  'normal' | 'memory_help' | 'rephrase' | 'answer_request' | 'slot_focus' | 'resume' | 'how_to_say'

export interface TurnInputArgs {
  question: Question
  slots: readonly SlotState[]
  lines: readonly TalkLine[] // 이 대화 전체, 오래된 것부터. 제외된 것도 넣는다(여기서 뺀다)
  drafts: readonly DraftLine[] // 이 문항의 초안 전체, 오래된 것부터. 제외된 것도 넣는다
  phase: Phase
  mode: Mode
  focusSlot: SlotKey | null
  consecutiveQuestions: number
  helpButton: boolean
  tipShown: boolean // 이 대화에서 면접 주의를 이미 알렸나
  cautions: readonly CautionItem[]
  instructionsLength: number
  careWords?: readonly CareWord[]
}

export interface SentFragment {
  id: string // '12.1'
  messageId: string
  no: number
  text: string
  placed: boolean // 이미 칸에 담긴 적이 있다
}

export interface SentDraft {
  id: string
  slot: SlotKey
  text: string
  messageId: string | null // 이 대화의 어느 말에서 왔나. 지난 대화면 null
}

export interface TurnInput {
  input: string // callAI로 가는 재료 글
  sources: readonly TextSource[] // 그 글이 온 줄. callAI가 보내기 직전에 다시 확인한다
  care: boolean // 이 턴의 모드
  helpNeeded: boolean // 이번 학생 말에 위험한 낱말이 있다 → 도움 두 줄
  // ── 아래는 답을 검사할 때 쓴다(guard)
  allowed: readonly AiTurnKind[] // AI에게 알린 것
  settleAllowed: readonly AiTurnKind[] // 나간 말의 종류를 정할 때 쓰는 것. care여도 보통 턴과 같다
  lastKind: SpokenKind | null
  questionRun: number
  question: Question
  fragments: readonly SentFragment[]
  drafts: readonly SentDraft[]
  cautions: readonly CautionItem[]
}

export const wholeText = (fragments: readonly { text: string }[]) =>
  fragments.map((f) => f.text).join(' ')

// 지난 AI 물음은 글 대신 꼴만 보낸다 — 물음은 뺀 사연을 따옴표 없이 풀어 쓴 경우가 있다(D-019-3, BR-604)
function shapeOf(kind: TurnKind, role: SlotRole | undefined): string | null {
  if (kind === 'choice' || kind === 'choice_prepared') return 'choice'
  if (kind === 'confirm' || kind === 'invite') return kind
  if (kind === 'question' || kind === 'prepared' || kind === 'fallback') {
    return role && isReasonOrMeaning({ role }) ? 'reason' : 'scene'
  }
  return null
}

// 위험한 말에 답한 줄은 대상 칸이 보통 턴 값이라, 그 뒤 [넘길게요]의 표시가 위험한 말까지 닿지 않는다.
// DB에 표시를 더하면 그 말이 드러나므로(DC-45) 재료를 만들 때마다 여기서 계산해 뺀다(스펙 42 AC-42.1).
// 그 칸을 묻던 첫 물음부터(스펙 39 정한 것 2) 그 뒤 처음 넘긴 곳까지 모두 뺀다. 사이의 말만 남으면
// 위험한 낱말이 없어 care가 꺼진 채 그 사연을 묻게 된다(BR-606)
function heavyAndSkipped(lines: readonly TalkLine[], careWords?: readonly CareWord[]): number[] {
  return lines.flatMap((heavy, at) => {
    const skippedAt = lines.findIndex((l, i) => i > at && l.role === 'ai' && l.excluded)
    if (skippedAt < 0) return []
    // 답을 기다리다 넘긴 말은 DB 표시가 이미 그 이야기까지 닿았다. 여기서 더 찾으면 다음 넘기기까지 다 빠진다
    if (heavy.role !== 'student' || heavy.skipped) return []
    if (!careOf([wholeText(heavy.fragments)], careWords)) return []
    let start = at
    let slot: SlotKey | null = null
    for (let i = at - 1; i >= 0; i--) {
      const l = lines[i]
      if (l.role !== 'ai' || !l.targetSlot) continue
      if (slot && l.targetSlot !== slot) break
      slot = l.targetSlot
      start = i
    }
    return lines.slice(start, skippedAt + 1).map((l) => l.no)
  })
}

// 이번 학생 말이 제외됐으면 null — 물어볼 말이 없으니 AI를 부르지 않는다.
export function buildTurnInput(args: TurnInputArgs): TurnInput | null {
  const { question, slots, careWords } = args
  const open = new Map(slots.filter(isOpen).map((s) => [s.key, s]))
  const inOpenSlot = (d: DraftLine) => open.has(d.slot)

  // 한 문장이라도 빠지면 그 말은 통째로 뺀다: 남은 조각만으로도 뺀 사연이 읽힌다(BR-606)
  const hidden = new Set([
    ...args.lines.filter((l) => l.excluded).map((l) => l.no),
    ...heavyAndSkipped(args.lines, careWords),
  ])
  for (const d of args.drafts) {
    if (d.source && (d.excluded || !inOpenSlot(d))) hidden.add(d.source.no)
  }

  const current = args.lines.filter((l) => l.role === 'student').at(-1)
  if (!current || hidden.has(current.no)) return null

  const visible = args.lines.filter((l) => {
    if (hidden.has(l.no)) return false
    return l.role === 'student' || (l.kind !== 'delay' && (!l.targetSlot || open.has(l.targetSlot)))
  })
  let recent = visible.slice(-RECENT_LINES)
  let drafts = args.drafts.filter(
    (d) => !d.excluded && inOpenSlot(d) && !(d.source && hidden.has(d.source.no)),
  )

  const studentLines = () => recent.filter((l) => l.role === 'student')
  const allTexts = () => [
    ...studentLines().map((l) => wholeText(l.fragments)),
    ...drafts.map((d) => d.text),
  ]
  const spoken = args.lines.flatMap((l) => (l.role === 'ai' && l.kind !== 'delay' ? [l.kind] : []))
  const lastKind = (spoken.at(-1) ?? null) as SpokenKind | null

  const build = () => {
    const care = careOf(allTexts(), careWords)
    // 재료에 실린 글로만 계산한다 — 걸렸다는 사실은 어디에도 저장하지 않는다(DC-45)
    const allow = (careTurn: boolean) =>
      allowedTurnKinds({
        consecutiveQuestions: args.consecutiveQuestions,
        lastKind,
        recentStudentTexts: studentLines().map((l) => wholeText(l.fragments)),
        slots,
        phase: args.phase,
        helpButton: args.helpButton,
        care: careTurn,
      })
    const allowed = allow(care)
    const cautions = care || args.tipShown ? [] : args.cautions
    const recentItems = recent.map((l) => {
      if (l.role === 'student') {
        const parts = l.fragments.map((f) => ({ id: `${l.no}.${f.no}`, text: f.text }))
        return { no: l.no, role: l.role, parts }
      }
      const shape = shapeOf(l.kind, l.targetSlot ? open.get(l.targetSlot)?.role : undefined)
      return { no: l.no, role: l.role, target_slot: l.targetSlot, shape }
    })
    const shapes = recentItems.flatMap((l) => ('shape' in l && l.shape ? [l.shape] : []))
    // 글은 JSON 값으로만 들어간다 — 학생 글은 지시가 아니라 자료다(BR-311)
    const input = JSON.stringify({
      phase: args.phase,
      mode: care ? 'care' : args.mode,
      care,
      allowed_turn: allowed,
      focus_slot: args.focusSlot && open.has(args.focusSlot) ? args.focusSlot : null,
      question: {
        text: question.title,
        slots: question.slots.flatMap(({ key, label, role }) => {
          const s = open.get(key)
          if (!s) return []
          const state = s.filled ? 'open_filled' : 'open_empty'
          return [{ key, name: label, role, state, ...(!s.filled && { asked: s.askedCount }) }]
        }),
      },
      drafts: drafts.map((d, i) => ({ id: `d${i + 1}`, slot: d.slot, text: d.text })),
      recent: recentItems,
      last_shapes: shapes.slice(-2),
      caution_items: cautions.map(({ id, type, hint }) => ({ id, type, hint })),
    })
    return { input, care, allowed, settleAllowed: allow(false), cautions }
  }

  let built = build()
  const fits = () => args.instructionsLength + built.input.length <= MAX_INPUT_CHARS
  while (!fits() && recent[0] !== current) {
    recent = recent.slice(1)
    built = build()
  }
  while (!fits() && drafts.length > 0) {
    drafts = drafts.slice(1)
    built = build()
  }

  // 뺀 초안의 조각도 담긴 것으로 본다 — 한 조각은 한 번만 담긴다(DB 유일 조건과 같게)
  const placed = new Set(
    args.drafts.map((d) => d.source && `${d.source.no}.${d.source.fragmentNo}`),
  )
  const messageIds = new Map(
    args.lines.flatMap((l) => (l.role === 'student' ? [[l.no, l.id] as const] : [])),
  )
  const sentDrafts = drafts.map(({ id, slot, text, source }) => ({
    id,
    slot,
    text,
    messageId: (source && messageIds.get(source.no)) ?? null,
  }))
  // 초안의 원래 말은 12마디 밖이라도 넣는다: 그 말이 빠지면 초안도 나가면 안 된다
  const sentMessages = new Set([
    ...studentLines().map((l) => l.id),
    ...sentDrafts.flatMap((d) => d.messageId ?? []),
  ])
  return {
    ...built,
    sources: [
      ...[...sentMessages].map((id) => ({ table: 'talk_messages', id }) as const),
      ...drafts.map((d) => ({ table: 'slot_drafts', id: d.id }) as const),
    ],
    helpNeeded: careOf([wholeText(current.fragments)], careWords),
    lastKind,
    questionRun: questionRun(spoken),
    question,
    fragments: studentLines().flatMap((l) =>
      l.fragments.map((f) => {
        const id = `${l.no}.${f.no}`
        return { id, messageId: l.id, no: f.no, text: f.text, placed: placed.has(id) }
      }),
    ),
    drafts: sentDrafts,
  }
}

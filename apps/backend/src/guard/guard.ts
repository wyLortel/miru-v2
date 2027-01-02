// AI 출력 검사(순수). 모양은 callAI가 이미 봤다 — 여기서는 번호와 말을 따로 본다(TC-02):
// 말이 걸렸다고 학생이 방금 한 말까지 안 담기면 학생에게는 말이 사라진 것처럼 보인다.
import type { CautionItem } from '../catalog/cautions.v1'
import type { SlotKey } from '../catalog/types'
import { wholeText, type SentFragment, type TurnInput } from '../talk/context'
import { decideLimits } from '../turnPolicy/limits'
import { midRecapDue } from '../turnPolicy/midRecap'
import type { CareWord } from '../turnPolicy/careWords'
import { careOf } from '../turnPolicy/prefilter'
import { classifyTurn, settleTurn } from '../turnPolicy/turnKind'
import { isOpen, type SlotState, type SpokenKind } from '../turnPolicy/types'
import { findFault, type Fault } from './utterance'

// aiGateway/schemas.ts의 turn 모양과 같다(순수 층이라 import하지 않는다)
export interface TurnOutput {
  ack: string
  question: string
  target_slot: string | null
  slot_assignments: readonly { part: string; slot: string }[]
  caution_item: string | null
}

export interface TurnCheck {
  output: TurnOutput | null // null = 모양 검사 실패(callAI의 reason 'shape')
  sent: TurnInput
  slots: readonly SlotState[] // AI 답이 온 뒤 다시 읽은 것
  // sent.sources의 번호 중 AI 답이 온 뒤 다시 읽어도 제외되지 않은 말·초안의 id. 빠진 것이 아니라 남은 것을 받는다:
  // 빼기는 초안 줄을 지워서 빠진 것 목록에는 안 나온다
  aliveNow: ReadonlySet<string>
  lastAiText: string | null
  recapsSent: number
  midRecapSent: boolean
  careWords?: readonly CareWord[]
}

// 글이 없다: 칸에 들어갈 글은 저장 SQL이 학생 말에서 직접 복사한다(I8, DC-13)
export interface Assignment {
  messageId: string
  fragmentNo: number
  slot: SlotKey
}

export interface TurnVerdict {
  assignments: readonly Assignment[]
  slots: readonly SlotState[] // 이번 말을 담고 닫기까지 끝낸 상태
  rejected: Fault | 'shape' | 'gone' | null // gone = 기다리는 사이 보낸 글이 빠졌다
  kind: SpokenKind
  by: 'ai' | 'code' // code면 question은 나가지 않는다
  ack: string
  question: string
  targetSlot: SlotKey | null
  quotes: readonly string[] // 되짚기·중간 정리에 보일 학생 원문
  caution: CautionItem | null
}

export function checkTurnOutput(check: TurnCheck): TurnVerdict {
  const { output, sent, aliveNow, careWords } = check
  const openKeys = new Set<string>(check.slots.filter(isOpen).map((s) => s.key))

  // ② 번호: 틀린 배정만 버린다
  const messages = new Map<string, SentFragment[]>()
  for (const f of sent.fragments) {
    messages.set(f.messageId, [...(messages.get(f.messageId) ?? []), f])
  }
  const free = new Map<string, SentFragment>()
  for (const [messageId, fragments] of messages) {
    if (!aliveNow.has(messageId)) continue
    const light = fragments.filter((f) => !careOf([f.text], careWords))
    // 남은 조각을 이으면 걸린다 = 낱말이 조각 사이에 걸쳤다. 어느 조각인지 몰라 모두 안 담는다
    if (careOf([wholeText(light)], careWords)) continue
    for (const f of light) if (!f.placed) free.set(f.id, f)
  }
  const assigned: (SentFragment & { slot: SlotKey })[] = []
  for (const { part, slot } of output?.slot_assignments ?? []) {
    const fragment = free.get(part)
    if (!fragment || !openKeys.has(slot)) continue
    free.delete(part) // 한 조각은 한 칸에만
    assigned.push({ ...fragment, slot: slot as SlotKey })
  }
  const placed = assigned.map((a) => a.slot)
  const slots = decideLimits(check.slots, placed)

  // ③ 말: 담고 난 뒤의 칸으로 본다. 세 번째 물음에도 안 찼으면 그 칸은 이제 닫혔다(BR-407)
  const target = slots.find((s) => s.key === output?.target_slot && isOpen(s))
  // 한마디는 이어서 비교한다 — 이어진 두 문장을 그대로 옮긴 따옴표도 학생이 한 말이다
  const studentTexts = [...messages.values()].map(wholeText).concat(sent.drafts.map((d) => d.text))
  const drafts = sent.drafts.filter(
    (d) =>
      aliveNow.has(d.id) &&
      openKeys.has(d.slot) &&
      (d.messageId === null || aliveNow.has(d.messageId)),
  )
  // AI는 뺀 글을 보고 말했다. 따옴표 없이 풀어 쓴 말은 가려낼 수 없어서 말 전체를 버린다
  const gone =
    drafts.length < sent.drafts.length || [...messages.keys()].some((id) => !aliveNow.has(id))
  const fault = (o: TurnOutput) =>
    o.target_slot !== null && !target
      ? 'N12'
      : findFault(o.ack, o.question, {
          studentTexts,
          questionTitle: sent.question.title,
          lastAiText: check.lastAiText,
          care: sent.care,
        })
  const rejected = !output ? 'shape' : gone ? 'gone' : fault(output)
  const passed = rejected === null ? output : null

  // ④ 턴 종류: 허용을 어겼으면 코드의 말로 바꾼다(DC-15)
  const lastText = assigned.at(-1)?.text ?? drafts.at(-1)?.text
  const ai = passed
    ? classifyTurn({
        text: passed.question,
        targetSlot: target?.key ?? null,
        placed,
        slots,
        lastKind: sent.lastKind,
      })
    : null
  // care 턴을 care의 허용으로 정하면 한 단어 답이 두 번 이어진 턴에서만 종류가 달라져 DB에서 구별된다(AC-22.15)
  // care 지시가 부른 이른 초대도 마찬가지다: 보통 턴에 드문 종류라 기록이 표시가 된다 → 버리고 care 문장을 낸다
  const earlyInvite = sent.care && ai?.kind === 'invite' && !sent.settleAllowed.includes('invite')
  const settled = settleTurn({
    aiKind: earlyInvite ? null : (ai?.kind ?? null),
    allowed: sent.settleAllowed,
    lastKind: sent.lastKind,
    recapsSent: check.recapsSent,
    hasQuote: lastText !== undefined,
  })

  // ⑤ 면접 주의: care면 보낸 목록이 비어 있어 저절로 무시된다
  const caution = sent.cautions.find((c) => c.id === output?.caution_item) ?? null

  const avoidTurn = settled.by === 'ai' && caution?.type === 'avoid' && passed!.ack !== ''
  // care 턴도 중간 정리로 남긴다 — 빼면 DB의 turn_kind에서 그 턴이 구별된다(DC-45). 나가는 글은 compose가 care 문장으로 바꾼다
  const rest = !avoidTurn && midRecapDue(check.midRecapSent, sent.questionRun, check.slots, slots)

  const textIn = (key: SlotKey) =>
    drafts.find((d) => d.slot === key)?.text ?? assigned.find((a) => a.slot === key)?.text
  const filledTexts = slots
    .filter((s) => isOpen(s) && s.filled)
    .flatMap((s) => textIn(s.key) ?? [])
    .slice(0, 2)
  const recapQuotes = lastText === undefined ? [] : [lastText]

  return {
    assignments: assigned.map((a) => ({ messageId: a.messageId, fragmentNo: a.no, slot: a.slot })),
    slots,
    rejected,
    ...(rest ? { kind: 'mid_recap', by: 'code' } : settled),
    ack: passed?.ack ?? '',
    question: passed?.question ?? '',
    targetSlot: ai?.slot ?? null,
    // 하나만 되비추지 않는다: 중간 정리는 두 칸을 모아 보일 때만 따옴표를 쓴다(02 4-2)
    quotes: rest ? (filledTexts.length === 2 ? filledTexts : []) : recapQuotes,
    caution,
  }
}

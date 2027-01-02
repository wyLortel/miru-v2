// SC-06 대화의 규칙과 요청 — docs/spec/37-talk-screen.md. React와 떼어 브라우저 없이 시험한다.
// 학생 글을 콘솔·오류 메시지·주소·브라우저 저장소에 넣지 않는다(I1, DC-21).
import { apiWrite, type WriteResult } from './api'

// ---------- API-09·10·11의 모양 (스펙 20·23·31) ----------
export type Draft = { id: string; text: string }
export type Slot = {
  key: string
  label: string
  order: number
  closed: 'skipped' | 'limit' | null
  drafts: Draft[]
}
export type Message = {
  role: 'student' | 'ai'
  kind: string | null
  text: string
  chips?: readonly string[] // 방금 받은 답에만 있다. 다시 연 대화에는 없다(스펙 37 정한 것 5)
}
export type Talk = {
  kind: string
  asking: string | null
  version: number
  messages: Message[]
  slots: Slot[]
}
export type Turn = {
  reply: {
    kind: string | null
    text: string
    target_slot: string | null
    chips: readonly string[]
  } | null
  placed: { id: string; slot: string; text: string }[]
  ai_status: 'ok' | 'delay' | 'stopped' | 'limit'
  talk: { version: number; slots: Pick<Slot, 'key' | 'closed'>[] }
}

export const MAX_TEXT = 1_000 // 서버 routes/talk.ts와 같은 방식(UTF-16)

// ---------- 순수 규칙 ----------
// 서버는 한 턴에 판을 두 번 올린다: 내 말을 저장할 때와 답을 저장할 때(turn.repo.ts)
const TURN_STEPS = 2

// 보낸 말과 답을 지금 대화에 붙인다. null이면 대화를 다시 불러와야 한다(AC-37.8): 답이 버려졌거나,
// 판이 꼭 한 턴만큼 오르지 않았다 — 덜 올랐으면 이미 들어 있는 답이고(붙이면 같은 말이 두 번 보인다),
// 더 올랐으면 그 사이 다른 창에서 한 말이 빠진다.
// [다시 보내기](retry, #131)에는 쓰지 않는다: 새 말 없이 안내 줄만 답으로 바뀌는데 판은 똑같이 오른다
export function applyTurn(talk: Talk, said: string, turn: Turn): Talk | null {
  const { reply, placed } = turn
  // 보내는 사이 옮기거나 빼서 다시 읽었으면 내 말이 이미 들어 있다(스펙 40)
  if (isWaiting(talk)) return null
  if (!reply || turn.talk.version !== talk.version + TURN_STEPS) return null
  const { kind, text, chips } = reply
  return {
    ...talk,
    version: turn.talk.version,
    asking: turn.ai_status === 'ok' ? reply.target_slot : talk.asking,
    messages: [
      ...talk.messages,
      { role: 'student', kind: null, text: said },
      { role: 'ai', kind, text, ...(chips.length > 0 && { chips }) },
    ],
    slots: talk.slots.map((s) => ({
      ...s,
      closed: turn.talk.slots.find((x) => x.key === s.key)?.closed ?? null,
      drafts: [
        ...s.drafts,
        ...placed.filter((p) => p.slot === s.key).map(({ id, text }) => ({ id, text })),
      ],
    })),
  }
}

// "지금 묻는 중"인 칸(AC-37.19). 물음이 없는 턴에는 다음 차례인 칸을 보인다
export function askingSlot({ asking, slots }: Talk): string | null {
  const open = slots.filter((s) => s.closed === null)
  const now = open.find((s) => s.key === asking) ?? open.find((s) => s.drafts.length === 0)
  return now?.key ?? null
}

export const filledCount = (slots: readonly Slot[]) =>
  slots.filter((s) => s.drafts.length > 0).length

// 답 없이 남은 내 말: 다른 탭에서 보냈거나, 답이 오기 전에 화면을 새로 열었다(AC-37.11)
export const isWaiting = ({ messages }: Talk) => messages.at(-1)?.role === 'student'

// 서버 guard/phrases.ts의 글과 같아야 나눌 수 있다 → 시험이 비교한다
export const HELP_LINES = [
  '면접보다 지금 내 마음이 먼저예요.',
  '지도 교수님과 꼭 한번 이야기해 보세요.',
] as const
const HELP = HELP_LINES.join('\n')
const MID_RECAP = /^(여기까지 들은 말을 모아 볼게요\.) (‘[\s\S]*’)\. ([^‘’]*)$/

export type Parts = { text: string; quotes: string[]; after: string; help: string[] }

// API는 답을 한 글로 준다(스펙 23 정한 것 2). 모양을 못 알아보면 나누지 않고 그대로 보인다 — 글자를 잃지 않게
export function partsOf({ kind, text }: Message): Parts {
  const helped = text.endsWith(HELP)
  const rest = helped ? text.slice(0, -HELP.length).trimEnd() : text
  const help = helped ? [...HELP_LINES] : []
  const recap = kind === 'mid_recap' ? MID_RECAP.exec(rest) : null
  if (!recap) return { text: rest, quotes: [], after: '', help }
  const quotes = recap[2].split(/(?<=’) · (?=‘)/)
  return { text: recap[1], quotes, after: recap[3], help }
}

// 교수님 말 속에 그대로 들어간 내 글을 [앞, 내 글, 뒤]로 나눈다. 가리기(#217)가 이것도 가려야 한다(AC-37.18).
// 서버 resumeLine.ts(이어 하기 첫마디)와 phrases.ts의 recapOf(되묻기)가 만드는 모양이다
const QUOTED: Record<string, RegExp> = {
  resume: /^([\s\S]*?마지막에 ')([\s\S]*)('라고 했어요\.[\s\S]*)$/,
  recap: /^([^‘]*‘)([\s\S]*)(’라고 하셨죠\.[\s\S]*)$/,
}
export function quotedIn(kind: string | null, text: string): [string, string, string] | null {
  const found = kind === null ? null : QUOTED[kind]?.exec(text)
  return found ? [found[1], found[2], found[3]] : null
}

// 내 말을 가릴 때 쓴다(AC-45.8). 서버는 따옴표 안에 학생 글만 내보낸다(AC-22.11) → 따옴표 안은 내 글로 본다.
// 첫 따옴표부터 마지막 따옴표까지: 덜 가리는 것보다 더 가리는 쪽이 안전하다
export function mineIn(kind: string | null, text: string): [string, string, string] | null {
  const known = quotedIn(kind, text)
  if (known) return known
  const from = text.search(/[‘“'"「『]/) + 1
  if (from === 0) return null
  const end = Math.max(...['’', '”', "'", '"', '」', '』'].map((q) => text.lastIndexOf(q)))
  const to = end > from ? end : text.length
  return [text.slice(0, from), text.slice(from, to), text.slice(to)]
}

// 다시 읽은 대화에는 보기 칩이 없다(스펙 37 정한 것 5). 마지막 물음이 그대로면 보던 칩을 남긴다
export function keepChips(fresh: Talk, before: Talk): Talk {
  const chips = before.messages.at(-1)?.chips
  const last = fresh.messages.at(-1)
  const same = last?.text === before.messages.at(-1)?.text
  if (!chips || !last || !same || fresh.messages.length !== before.messages.length) return fresh
  return { ...fresh, messages: [...fresh.messages.slice(0, -1), { ...last, chips }] }
}

// 답을 못 받은 말. 글이 같을 때만 번호를 다시 쓴다(AC-37.6)
export type Attempt = { id: string; text: string }
export const sendIdFor = (
  last: Attempt | null,
  text: string,
  newId: () => string = () => crypto.randomUUID(),
) => (last?.text === text ? last.id : newId())

export const restoreText = (unsent: string, typed: string) =>
  typed === '' ? unsent : `${unsent}\n${typed}`

// ---------- 요청 ----------
type ErrorBody = { error?: { code?: string; fields?: { rule?: string }[] } }
const errorOf = async (result: WriteResult): Promise<ErrorBody['error']> => {
  const body = (await result.response?.json().catch(() => null)) as ErrorBody | null
  return body?.error
}

export type OpenReason = 'recheck' | 'gone' | 'other_talk' | 'retired' | 'failed'
export class OpenError extends Error {
  constructor(readonly reason: OpenReason) {
    super(reason)
  }
}
export type Opened = {
  talk: Talk
  resumed: boolean // 이어 하던 대화다 → 지워지는 날짜를 보인다(AC-37.3)
}

// 쉬는 대화가 있으면 그대로 오고, 없으면 새로 열린다(API-09). 그래서 다시 읽기에도 쓴다
export async function openTalk(code: string, csrfToken: string): Promise<Opened> {
  const result = await apiWrite('/api/v2/question/talk', {
    method: 'POST',
    csrfToken,
    questionCode: code,
    body: { start: 'resume' },
  })
  if (result.ok) {
    const { talk } = (await result.response.json()) as { talk: Talk }
    const spoken = talk.messages.some((m) => m.role === 'student')
    return { talk, resumed: result.response.status === 200 && spoken }
  }
  if (result.reason !== 'failed') throw new OpenError('recheck')
  if (result.response?.status === 404) throw new OpenError('gone')
  const error = await errorOf(result)
  if (error?.code === 'TALK_EXISTS') throw new OpenError('other_talk')
  if (error?.fields?.some((f) => f.rule === 'retired_question')) throw new OpenError('retired')
  throw new OpenError('failed')
}

export type SendFailure =
  | 'recheck' // 로그인·동의를 다시 확인한다
  | 'gone' // 대화가 지워졌다
  | 'stale' // 다른 창이 먼저 바꿨다
  | 'pending' // 앞 말의 답을 기다리는 중이다
  | 'not_saved' // 서버가 저장하지 않았다고 알렸다
  | 'failed' // 저장됐는지 모른다
export type SendResult = { kind: 'done'; turn: Turn } | { kind: SendFailure }

// 서버는 10초가 지난 말을 안내로 풀어 준다(AC-23.12) → 그보다 조금 더 기다린다
const MAX_THINKING = 15
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

export async function sendTurn(
  req: { code: string; csrfToken: string; id: string; version: number; text: string },
  asked = 0,
): Promise<SendResult> {
  const result = await apiWrite('/api/v2/question/talk/turns', {
    method: 'POST',
    csrfToken: req.csrfToken,
    questionCode: req.code,
    body: { client_send_id: req.id, talk_version: req.version, text: req.text },
  })
  if (result.ok) {
    // 몸을 읽다 끊기면 저장됐는지 모르는 것과 같다
    const body = (await result.response.json().catch(() => null)) as
      Turn | { retry_after_ms: number } | null
    if (!body) return { kind: 'failed' }
    if (!('retry_after_ms' in body)) return { kind: 'done', turn: body }
    if (asked >= MAX_THINKING) return { kind: 'failed' }
    // 같은 번호로 다시 묻는 것은 답을 받으러 가는 것이지 다시 보내기가 아니다(BR-502)
    await wait(body.retry_after_ms)
    return sendTurn(req, asked + 1)
  }
  if (result.reason !== 'failed') return { kind: 'recheck' }
  if (result.response?.status === 404) return { kind: 'gone' }
  switch ((await errorOf(result))?.code) {
    case 'TALK_STALE':
      return { kind: 'stale' }
    case 'PENDING_REPLY':
      return { kind: 'pending' }
    case 'KEY_UNAVAILABLE':
      return { kind: 'not_saved' }
    default:
      return { kind: 'failed' }
  }
}

// 칸 초안 옮기기·빼기(API-16·17, 스펙 40). 글자를 보내는 길이 없다(D-007)
export type SlotEdit = { move: string; to: string } | { remove: string }
export async function editSlots(
  { code, csrfToken }: { code: string; csrfToken: string },
  edit: SlotEdit,
): Promise<'done' | 'recheck' | 'gone' | 'failed' | 'unknown'> {
  const [path, body] =
    'move' in edit
      ? ['move', { draft_id: edit.move, slot_key: edit.to }]
      : ['remove', { draft_ids: [edit.remove] }]
  const result = await apiWrite(`/api/v2/question/drafts/${path}`, {
    method: 'POST',
    csrfToken,
    questionCode: code,
    body,
  })
  if (result.ok) return 'done'
  if (result.reason !== 'failed') return 'recheck'
  if (!result.response) return 'unknown' // 서버가 했는데 응답만 끊겼을 수 있다
  return result.response.status === 404 ? 'gone' : 'failed'
}

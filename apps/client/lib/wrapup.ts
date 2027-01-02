// SC-07 정리 확인의 규칙과 요청 — docs/spec/43-wrapup-screen.md. React와 떼어 브라우저 없이 시험한다.
// 학생 글을 콘솔·오류 메시지·주소·브라우저 저장소에 넣지 않는다(I1, DC-21).
import { apiWrite, QUESTION_HEADER } from './api'

// ---------- API-18의 모양 (스펙 41) ----------
type Text = { id: string; text: string }
export type WrapupDraft = Text & { skipped?: boolean }
export type WrapupSlot = {
  key: string
  label: string
  guide: string
  existing: Text[]
  drafts: WrapupDraft[]
}
export type Wrapup = {
  talk_version: number
  answer_version: number | null
  slots: WrapupSlot[]
}

// ---------- 고르기 ----------
// 학생이 손댄 체크만 초안 번호로 들고 있는다 → 다시 불러와도 남고, 새로 온 초안은 처음 값이 된다(AC-43.14)
export type Choices = Readonly<Record<string, boolean>>
// 넘긴 이야기도 켜 둔다: 잘못 들어간 문장은 뺄 수 있지만 꺼진 채 저장하면 되돌릴 수 없다(AC-43.8)
export const isChosen = (choices: Choices, id: string) => choices[id] ?? true

export const chosenOf = (slots: readonly WrapupSlot[], choices: Choices) =>
  slots.flatMap((s) => s.drafts).filter((d) => isChosen(choices, d.id))

// ---------- 요청 ----------
type Ask = { code: string; csrfToken: string }
const codeOf = async (response?: Response) => {
  const body = (await response?.json().catch(() => null)) as {
    error?: { code?: string }
  } | null
  return body?.error?.code
}
// 문항 코드는 주소가 아니라 헤더로(P1). 서버에 닿지 못했으면 null
const read = (path: string, code: string) =>
  fetch(path, { cache: 'no-store', headers: { [QUESTION_HEADER]: code } }).catch(() => null)

export type WrapupReason = 'recheck' | 'empty' | 'other_talk' | 'failed'
export class WrapupError extends Error {
  constructor(readonly reason: WrapupReason) {
    super(reason)
  }
}
export type OpenedWrapup = {
  wrapup: Wrapup
  restarted: boolean // 지워진 뒤 새로 열린 대화다(학생 말이 아직 없다, AC-43.5)
}

// 쉬는 대화가 있으면 앞 요청은 아무것도 쓰지 않는다 → 다시 읽기에도 쓴다
export async function openWrapup({ code, csrfToken }: Ask): Promise<OpenedWrapup> {
  const opened = await apiWrite('/api/v2/question/talk', {
    method: 'POST',
    csrfToken,
    questionCode: code,
    body: { start: 'wrapup_only' },
  })
  if (!opened.ok) {
    if (opened.reason !== 'failed') throw new WrapupError('recheck')
    if (opened.response?.status === 404) throw new WrapupError('empty')
    const other = (await codeOf(opened.response)) === 'TALK_EXISTS'
    throw new WrapupError(other ? 'other_talk' : 'failed')
  }
  const { talk } = (await opened.response.json()) as { talk: { messages: { role: string }[] } }

  const res = await read('/api/v2/question/wrapup', code)
  if (res?.status === 401) throw new WrapupError('recheck')
  if (res?.status === 404) throw new WrapupError('empty')
  if (!res?.ok) throw new WrapupError('failed')
  return {
    wrapup: (await res.json()) as Wrapup,
    restarted: !talk.messages.some((m) => m.role === 'student'),
  }
}

export type SaveFailure =
  | 'recheck' // 로그인·동의를 다시 확인한다
  | 'gone' // 404: 이미 저장됐거나, 대화가 지워졌거나, 초안이 바뀌었다
  | 'stale' // 다른 창이 먼저 바꿨다
  | 'pending' // 방금 한 말의 답을 기다리는 중이다
  | 'not_saved' // 서버가 저장하지 않은 것이 확실하다
  | 'unknown' // 저장됐는지 모른다
export type SaveResult = { kind: 'saved'; count: number } | { kind: SaveFailure }

export async function saveWrapup(
  { code, csrfToken }: Ask,
  wrapup: Wrapup,
  ids: readonly string[],
): Promise<SaveResult> {
  const result = await apiWrite('/api/v2/question/wrapup/save', {
    method: 'POST',
    csrfToken,
    questionCode: code,
    body: {
      talk_version: wrapup.talk_version,
      answer_version: wrapup.answer_version,
      selected_draft_ids: ids,
      // 못 본 초안이 있으면 서버가 멈춘다(AC-41.19)
      shown_draft_ids: wrapup.slots.flatMap((s) => s.drafts.map((d) => d.id)),
    },
  })
  if (result.ok) {
    const body = (await result.response.json().catch(() => null)) as {
      saved_sentences?: number
    } | null
    return { kind: 'saved', count: body?.saved_sentences ?? ids.length }
  }
  if (result.reason !== 'failed') return { kind: 'recheck' }
  if (result.response?.status === 404) return { kind: 'gone' }
  switch (await codeOf(result.response)) {
    case 'TALK_STALE':
    case 'ANSWER_STALE':
      return { kind: 'stale' }
    case 'PENDING_REPLY':
      return { kind: 'pending' }
    // 셋 다 저장 묶음을 보내기 전에 멈춘 것이다(AC-41.8·41.16)
    case 'INVALID_INPUT':
    case 'KEY_UNAVAILABLE':
    case 'TEXT_UNAVAILABLE':
      return { kind: 'not_saved' }
    default:
      return { kind: 'unknown' }
  }
}

// 저장이 404일 때: 고른 문장이 답변에 들어갔는지 읽어서 견준다(API-21, AC-43.17).
// 404는 저장된 뒤에도, 대화가 지워진 뒤에도 똑같이 온다 → 눈으로 본 것만 저장됐다고 한다
export async function checkSaved(
  { code }: Pick<Ask, 'code'>,
  wrapup: Wrapup,
  ids: readonly string[],
): Promise<'saved' | 'unsure' | 'recheck'> {
  const res = await read('/api/v2/question/answer', code)
  if (res?.status === 401) return 'recheck'
  const body = res?.ok
    ? ((await res.json().catch(() => null)) as {
        slots?: { key: string; sentences: Text[] }[]
      } | null)
    : null
  if (!body?.slots) return 'unsure'

  const before = new Set(wrapup.slots.flatMap((s) => s.existing.map((x) => x.id)))
  const found = wrapup.slots.every((s) => {
    const added = (body.slots!.find((x) => x.key === s.key)?.sentences ?? [])
      .filter((x) => !before.has(x.id))
      .map((x) => x.text)
    // 같은 글을 두 번 골랐으면 새 문장도 둘이어야 한다
    return s.drafts
      .filter((d) => ids.includes(d.id))
      .every((d) => {
        const at = added.indexOf(d.text)
        if (at < 0) return false
        added.splice(at, 1)
        return true
      })
  })
  return found ? 'saved' : 'unsure'
}

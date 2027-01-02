// 대화 시작·이어 열기(API-09)와 다시 그리기(API-10) — 스펙 20. 첫 말은 모두 코드가 만든다(AI 0번).
import { canStartNew, catalog, type Catalog } from '../catalog/catalog'
import type { Question, SlotKey } from '../catalog/types'
import { cutoffFor } from '../cleanup/expiry'
import { sealKeyFor } from '../crypto/canary'
import { loadKeyring, type Keyring } from '../crypto/keyring'
import { openText, sealText } from '../crypto/textCrypto'
import { composeNotice } from '../guard/compose'
import { nextCounters } from '../turnPolicy/counters'
import { careOf } from '../turnPolicy/prefilter'
import type { SlotState, TurnKind } from '../turnPolicy/types'
import { failedPath, lateOf, noticeBefore, retryableOf } from './notice'
import { resumeLine } from './resumeLine'
import { fillsSlot, insertTalk, loadTalk, type DraftRow } from './talk.repo'

// 교수님 지침 파일이 아직 없다. 생기면(#140) 그 파일의 판 번호로 바꾼다(스펙 20 정한 것 5)
export const PROMPT_VERSION = 1

type TalkEnv = Pick<Env, 'DB' | 'TEXT_KEY_V1'>
// wrapup_only: 대화가 지워진 문항을 정리만 하려고 연다(스펙 43). 저장은 대화가 있어야 한다
export type TalkStart = 'fresh' | 'resume' | 'wrapup_only'

export type TalkView = {
  kind: 'explore' | 'probe'
  asking: SlotKey | null // 교수님이 마지막으로 물은 칸. 칸 패널의 "지금 묻는 중"(스펙 37 AC-37.19)
  version: number
  messages: { role: 'student' | 'ai'; kind: TurnKind | null; text: string }[]
  slots: {
    key: SlotKey
    label: string
    order: number
    closed: 'skipped' | 'limit' | null
    drafts: { id: string; text: string }[]
  }[]
  // 마지막 말이 안내 줄일 때만 있다. 화면을 새로 열면 전송 번호를 잃으므로 함께 준다(스펙 32)
  retry_available?: true
  retry_send_id?: string
}

export type OpenResult =
  { created: boolean; talk: TalkView } | { error: 'not_found' | 'talk_exists' | 'retired_question' }

type OpenDraft = {
  id: string
  slotKey: string
  firstSlotKey: string | null // 학생이 옮겼으면 처음 담긴 칸
  position: number
  text: string
  excludedReason: string | null
}

// 담긴 순서 그대로 푼다
const openDrafts = (ring: Keyring, userId: string, rows: readonly DraftRow[]) =>
  Promise.all(
    rows.map(async (d): Promise<OpenDraft> => ({
      id: d.id,
      slotKey: d.slot_key,
      firstSlotKey: d.first_slot_key,
      position: d.position,
      text: await openText(
        ring,
        { owner: userId, table: 'slot_drafts', rowId: d.id, column: 'body_enc' },
        d.body_enc,
      ),
      excludedReason: d.excluded_reason,
    })),
  )

// 살아 있는 대화를 화면 모양으로. 없거나 끝났으면 null — 줄이 남아 있어도 지우지 않는다(I2)
export async function getTalk(
  env: TalkEnv,
  userId: string,
  code: string | undefined,
  now: number,
  cat: Catalog = catalog,
): Promise<TalkView | null> {
  if (!code || !cat.getQuestion(code)) return null
  const {
    talk,
    messages,
    states,
    drafts: draftRows,
  } = await loadTalk(env.DB, userId, code, cutoffFor(now))
  if (!talk) return null
  // 대화는 시작한 판으로 이어 간다(BR-410). 옛 판 파일은 지우지 않으므로 늘 있다(DC-19)
  const q = cat.getQuestion(code, talk.question_version)
  if (!q) throw new Error('question version missing')

  const ring = await loadKeyring(env)
  const [texts, drafts] = await Promise.all([
    Promise.all(
      messages.map((m) =>
        openText(
          ring,
          { owner: userId, table: 'talk_messages', rowId: m.id, column: 'body_enc' },
          m.body_enc,
        ),
      ),
    ),
    openDrafts(ring, userId, draftRows),
  ])
  const textOf = (m: (typeof messages)[number]) => texts[messages.indexOf(m)]

  // 답이 10초 넘게 안 온 말이면 안내를 붙여 보이기만 한다. 저장은 다음 POST가 한다(AC-32.13)
  const late = talk.kind === 'explore' ? lateOf(talk, messages, now) : null
  const before = late && noticeBefore(messages, late.mine)
  const notice =
    late &&
    composeNotice(
      { path: failedPath(before ? textOf(before) : null) },
      q,
      careOf([textOf(late.mine)]),
    )
  const shown = late ? messages.filter((m) => m.reply_to !== late.mine.id) : messages
  const again = late ? late.mine.excluded_reason === null && late.mine : retryableOf(messages)
  return {
    kind: talk.kind,
    // 늦음 안내는 답 자리를 채울 뿐 물음이 아니다(D-075)
    asking:
      messages.filter((m) => m.role === 'ai' && m.turn_kind !== 'delay').at(-1)?.target_slot_key ??
      null,
    version: talk.version,
    // 넘기거나 뺀 말도 그대로 보인다 — 그 표시는 AI 재료에서 빼는 표시다(BR-604·605)
    messages: [
      ...shown.map((m) => ({ role: m.role, kind: m.turn_kind, text: textOf(m) })),
      ...(notice ? [{ role: 'ai' as const, kind: notice.kind, text: notice.body }] : []),
    ],
    slots: q.slots.map((s, i) => ({
      key: s.key,
      label: s.label,
      order: i + 1,
      closed: states.find((x) => x.slot_key === s.key)?.closed_reason ?? null,
      drafts: drafts
        .filter((d) => d.slotKey === s.key)
        .sort((a, b) => a.position - b.position)
        .map((d) => ({ id: d.id, text: d.text })),
    })),
    ...(again && { retry_available: true as const, retry_send_id: again.client_send_id! }),
  }
}

// 이어 하기의 첫 물음(스펙 20 정한 것 2): 말이 없는 첫 칸, 모두 찼으면 마지막 칸.
// 학생이 넘긴 칸은 피한다 — 새 대화라고 다시 물으면 약속을 어긴다(BR-402)
function resumeSlot(q: Question, drafts: readonly OpenDraft[]) {
  const skipped = drafts.filter((d) => d.excludedReason === 'skipped')
  // 넘긴 문장을 다른 칸으로 옮겼어도 넘긴 칸은 처음 담긴 칸이다(스펙 40)
  const avoid = new Set(skipped.flatMap((d) => [d.slotKey, d.firstSlotKey]))
  const hasText = (key: string) => drafts.some((d) => d.slotKey === key && !skipped.includes(d))
  const notSkipped = q.slots.filter((s) => !avoid.has(s.key))
  const pool = notSkipped.length > 0 ? notSkipped : q.slots
  return pool.find((s) => !hasText(s.key)) ?? pool[pool.length - 1]
}

// 새 대화의 첫 말들: [이어 하기 첫마디], 첫 물음
function firstMessages(
  q: Question,
  start: TalkStart,
  drafts: readonly OpenDraft[],
): { kind: TurnKind; targetSlot: SlotKey | null; text: string }[] {
  const [firstSlot] = q.slots
  const fresh = { kind: 'prepared', targetSlot: firstSlot.key, text: q.first } as const
  if (start === 'fresh') return [fresh]

  const line = resumeLine(
    drafts.map((d) => ({
      slotKey: d.slotKey,
      text: d.text,
      excluded: d.excludedReason !== null,
    })),
    q.slots,
  )
  // 첫마디가 없어도 칸은 고른다: 넘긴 말만 남은 문항에서 그 칸을 다시 묻지 않게
  const slot = resumeSlot(q, drafts)
  const question = { kind: 'prepared', targetSlot: slot.key, text: slot.prepared[0] } as const
  if (line !== null) return [{ kind: 'resume', targetSlot: null, text: line }, question]
  return [slot === firstSlot ? fresh : question]
}

export async function openTalk(
  env: TalkEnv,
  userId: string,
  code: string | undefined,
  start: TalkStart,
  now: number,
  cat: Catalog = catalog,
): Promise<OpenResult> {
  const q = code ? cat.getQuestion(code) : null
  if (!q) return { error: 'not_found' }
  // 다른 종류의 대화는 지우지도 바꾸지도 않고 알린다(I2)
  const found = (talk: TalkView, created: boolean): OpenResult =>
    talk.kind === 'explore' ? { created, talk } : { error: 'talk_exists' }

  const resting = await getTalk(env, userId, q.code, now, cat)
  if (resting) return found(resting, false)
  // 은퇴 문항도 정리는 된다 — 막으면 남은 글을 답변으로 남길 길이 없다(AC-43.4)
  if (!canStartNew(q) && start !== 'wrapup_only') return { error: 'retired_question' }

  // 잠글 열쇠를 먼저 확인한다 — 못 잠그면 끝난 대화를 지우는 일까지 시작하지 않는다(BR-517)
  const key = await sealKeyFor(env, env.DB)
  const cutoff = cutoffFor(now)
  const { drafts: draftRows } = await loadTalk(env.DB, userId, q.code, cutoff)
  // 정리할 글이 없으면 빈 대화를 만들지 않는다(저장이 끝난 문항을 다시 연 경우)
  if (start === 'wrapup_only' && draftRows.length === 0) return { error: 'not_found' }
  // 쓰기 전에 푼다 — 안 풀리는 초안이 있으면 "잠시 열 수 없어요"인데 DB만 바뀌는 일이 없게(AC-20.13)
  const drafts = await openDrafts(await loadKeyring(env), userId, draftRows)
  const first = firstMessages(q, start, drafts)

  const slots: SlotState[] = q.slots.map((s) => ({
    key: s.key,
    role: s.role,
    filled: draftRows.some((d) => d.slot_key === s.key && fillsSlot(d)),
    askedCount: 0,
    closedReason: null,
    confirmUsed: false,
  }))
  // 코드가 낸 첫 물음도 학생에게는 질문이다(스펙 16 AC-16.9·16.10)
  const question = first[first.length - 1]
  const counters = nextCounters(0, question.kind, question.targetSlot, slots)

  const created = await insertTalk(env.DB, {
    id: crypto.randomUUID(),
    userId,
    code: q.code,
    questionVersion: q.version,
    promptVersion: PROMPT_VERSION,
    consecutiveQuestions: counters.consecutiveQuestions,
    now,
    cutoff,
    slots: slots.map((s) => ({ key: s.key, askedCount: s.key === counters.askedSlot ? 1 : 0 })),
    messages: await Promise.all(
      first.map(async (m) => {
        const id = crypto.randomUUID()
        const place = {
          owner: userId,
          table: 'talk_messages',
          rowId: id,
          column: 'body_enc',
        } as const
        return {
          id,
          kind: m.kind,
          targetSlot: m.targetSlot,
          body: await sealText(key, place, m.text),
        }
      }),
    ),
  })
  // 이겼든 졌든 DB에 있는 대화를 돌려준다 — 두 탭이 같은 글을 본다(I3)
  const view = await getTalk(env, userId, q.code, now, cat)
  return view ? found(view, created) : { error: 'not_found' } // 그 사이 다른 탭이 그만했다
}

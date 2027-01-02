// [넘길게요](API-12, 스펙 39). 칸을 닫는 것도 다음 물음도 코드가 한다(DC-15) — AI를 부르지 않는다.
import { catalog, type Catalog } from '../catalog/catalog'
import type { SlotKey } from '../catalog/types'
import { cutoffFor } from '../cleanup/expiry'
import { sealKeyFor } from '../crypto/canary'
import { loadKeyring } from '../crypto/keyring'
import { openText, sealText } from '../crypto/textCrypto'
import { chipsOf, composeReply } from '../guard/compose'
import { slotsToAsk } from '../guard/prepared'
import { nextCounters } from '../turnPolicy/counters'
import { careOf } from '../turnPolicy/prefilter'
import type { SlotState, TurnKind } from '../turnPolicy/types'
import { isNotice } from './notice'
import { skippedAt, writeSkip } from './skip.repo'
import { loadTalk, type MessageRow } from './talk.repo'
import { slotsOf, type Loaded } from './turn'

type TalkEnv = Pick<Env, 'DB' | 'TEXT_KEY_V1'>

export type SkipView = {
  closed_slot: SlotKey
  reply: {
    kind: TurnKind | null
    text: string
    target_slot: SlotKey | null
    chips: readonly string[]
  }
  talk: { version: number; slots: { key: SlotKey; closed: SlotState['closedReason'] }[] }
}

// 지금 칸과, 그 칸을 이어서 묻던 첫 말의 순서(스펙 39 정한 것 1·2).
// 글이 아니라 평문 칸(turn_kind·target_slot_key)만 본다: 글을 보고 고르면 care 턴에서만 다르게 닫혀
// 위험한 말이 있었음이 DB에 드러난다(DC-45)
function currentStory(messages: readonly MessageRow[], slots: readonly SlotState[]) {
  const spoken = messages.filter((m) => m.role === 'ai' && !isNotice(m)).reverse() // 늦은 것부터
  const [last] = spoken
  const usedUp = last.target_slot_key === null && ['prepared', 'fallback'].includes(last.turn_kind!)
  const slot =
    (usedUp && slotsToAsk(slots).at(0)?.key) ||
    spoken.find((m) => m.target_slot_key !== null)!.target_slot_key!
  let from = last.position
  for (const m of spoken) {
    if (m.target_slot_key === slot) from = m.position
    else if (m.target_slot_key !== null) break
  }
  return { slot, from }
}

export async function skipTalk(
  env: TalkEnv,
  userId: string,
  code: string | undefined,
  seenVersion: number,
  now: number,
  cat: Catalog = catalog,
): Promise<SkipView | { error: 'not_found' | 'talk_stale' }> {
  if (!code || !cat.getQuestion(code)) return { error: 'not_found' }
  const cutoff = cutoffFor(now)

  async function load(): Promise<Loaded | null> {
    const found = await loadTalk(env.DB, userId, code!, cutoff)
    if (found.talk?.kind !== 'explore') return null // 면접 연습은 #144가 연다
    const q = cat.getQuestion(code!, found.talk.question_version)
    if (!q) throw new Error('question version missing')
    return { ...found, talk: found.talk, q }
  }
  const textOf = async (m: MessageRow) =>
    openText(
      await loadKeyring(env),
      { owner: userId, table: 'talk_messages', rowId: m.id, column: 'body_enc' },
      m.body_enc,
    )

  // 이 판에서 이미 넘겼으면 그때의 답. 처음 응답도 여기서 만든다 → 다시 물어도 늘 같다
  async function resultOf(state: Loaded) {
    const done = await skippedAt(env.DB, state.talk.id, userId, seenVersion)
    const row = done && state.messages.find((m) => m.id === done.noticeId)
    if (!row) return { error: 'talk_stale' } as const
    const text = await textOf(row)
    const slots = slotsOf(state)
    return {
      closed_slot: done.slot,
      reply: {
        kind: row.turn_kind,
        text,
        target_slot: row.target_slot_key,
        chips: chipsOf(text, slots),
      },
      talk: {
        // 지금 판이 아니라 넘긴 직후의 판. 지금 판을 주면 그 사이 다른 탭이 한 말을 못 본 채 또 넘길 수 있다
        version: seenVersion + 1,
        slots: slots.map((s) => ({ key: s.key, closed: s.closedReason })),
      },
    }
  }

  const state = await load()
  if (!state) return { error: 'not_found' }
  const { talk, messages, drafts, q } = state
  if (talk.version !== seenVersion) return resultOf(state)

  const key = await sealKeyFor(env, env.DB) // 못 잠그면 아무것도 쓰지 않는다(BR-517)
  const { slot, from } = currentStory(messages, slotsOf(state))
  const gone = new Set(messages.filter((m) => m.position >= from).map((m) => m.id))
  // 넘긴 말의 초안이 빠지면 다른 칸도 다시 빈 칸이 된다 → 쓰고 난 뒤의 칸 상태로 다음 물음을 고른다
  const slots = slotsOf({
    ...state,
    drafts: drafts.map((d) =>
      gone.has(d.source_message_id ?? '') ? { ...d, excluded_reason: 'skipped' } : d,
    ),
  }).map((s) => (s.key === slot ? { ...s, closedReason: s.closedReason ?? 'skipped' } : s))

  const sentTexts = await Promise.all(
    messages.filter((m) => m.role === 'ai' && !isNotice(m)).map(textOf),
  )
  // 기다리던 말의 답은 여기서 버려진다. 위험한 말이었으면 도움 두 줄이 나갈 곳은 이 응답뿐이다(AC-39.7)
  const waiting = messages.find((m) => m.id === talk.pending_reply_to)
  const heavy = waiting !== undefined && careOf([await textOf(waiting)])
  const reply = composeReply({
    say: { path: 'prepared' },
    question: q,
    slots,
    sentTexts,
    care: heavy,
    helpNeeded: heavy,
    answerRequest: false,
    reassure: false,
  })
  const counters = nextCounters(talk.consecutive_questions, reply.kind, reply.targetSlot, slots)

  const id = crypto.randomUUID()
  const place = { owner: userId, table: 'talk_messages', rowId: id, column: 'body_enc' } as const
  await writeSkip(env.DB, {
    talkId: talk.id,
    userId,
    seenVersion,
    cutoff,
    now,
    slot,
    from,
    consecutiveQuestions: counters.consecutiveQuestions,
    askedSlot: counters.askedSlot,
    notice: {
      id,
      kind: reply.kind,
      targetSlot: reply.targetSlot,
      body: await sealText(key, place, reply.body),
    },
  })
  // 졌어도 같은 판을 넘긴 다른 탭이 이겼으면 그 답이 내 답이다
  const after = await load()
  return after ? resultOf(after) : { error: 'not_found' }
}

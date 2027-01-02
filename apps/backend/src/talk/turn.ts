// 한마디 보내기(API-11, 스펙 23). 학생 말을 먼저 저장하고, 그다음 AI를 부르고, 답을 따로 저장한다 —
// 그래야 AI가 늦거나 죽어도 "내 말은 저장됐어요"가 참이다(D-075, BR-501).
import { callAI, type GatewayEnv, type GatewayResult } from '../aiGateway/gateway'
import { aliveSources } from '../aiGateway/sources'
import { catalog, type Catalog } from '../catalog/catalog'
import { CAUTIONS_V1 } from '../catalog/cautions.v1'
import type { Question, SlotKey } from '../catalog/types'
import { cutoffFor } from '../cleanup/expiry'
import { ConsentNeededError, consentState } from '../consent/consent'
import { KeyError, sealKeyFor } from '../crypto/canary'
import { loadKeyring, type Keyring } from '../crypto/keyring'
import { openText, sealText, TextOpenError, type SealKey } from '../crypto/textCrypto'
import { chipsOf, composeReply, type Say, type ScreenReply } from '../guard/compose'
import { checkTurnOutput, type Assignment } from '../guard/guard'
import { STOPPED } from '../guard/phrases'
import { dayKst } from '../shared/clock'
import { nextCounters } from '../turnPolicy/counters'
import { decidePhase } from '../turnPolicy/phase'
import { careOf } from '../turnPolicy/prefilter'
import { progressSignal } from '../turnPolicy/progressSignal'
import { isQuestionKind, type SlotState, type TurnKind } from '../turnPolicy/types'
import { wrapupSuggestion } from '../turnPolicy/wrapupSuggest'
import {
  buildTurnInput,
  type DraftLine,
  type Mode,
  type SentFragment,
  type TalkLine,
} from './context'
import { splitFragments } from './fragments'
import { loadTalk, type DraftRow, type MessageRow, type TalkRow } from './talk.repo'
import {
  consentVersionOf,
  finishTurn,
  startTurn,
  type HelpButton,
  type NewDraft,
  type Reply,
} from './turn.repo'

const GIVE_UP_MS = 10_000 // 이보다 오래 답이 없으면 그 요청은 죽은 것으로 본다(DC-30)
const INSTRUCTIONS = '' // 교수님 지침은 #140. 그 전에는 mock만 쓴다
const HELP_MODE: Record<HelpButton, Mode> = {
  cant_remember: 'memory_help',
  ask_differently: 'rephrase',
}

export type TurnRequest = { clientSendId: string; seenVersion: number } & (
  { text: string; help?: undefined } | { help: HelpButton; text?: undefined }
)

export type TurnView = {
  reply: {
    kind: TurnKind | null
    text: string
    target_slot: SlotKey | null
    chips: readonly string[]
  } | null // 말은 저장됐고 답만 버려졌다(기다리는 사이 넘김)
  placed: { id: string; slot: SlotKey; text: string }[] // 이 답과 함께 칸에 담긴 학생 원문
  ai_status: 'ok' | 'delay' | 'stopped'
  wrapup_suggested: boolean
  progress_signal: SlotKey | null
  talk: { version: number; slots: { key: SlotKey; closed: SlotState['closedReason'] }[] }
}
export type TurnResult =
  | { status: 'done'; turn: TurnView }
  | { status: 'thinking' }
  | { error: 'not_found' | 'talk_stale' | 'pending_reply' }

type Nudges = Pick<TurnView, 'wrapup_suggested' | 'progress_signal'>
const NO_NUDGES: Nudges = { wrapup_suggested: false, progress_signal: null }

type Loaded = Awaited<ReturnType<typeof loadTalk>> & { talk: TalkRow; q: Question }

const slotsOf = ({ q, states, drafts }: Loaded): SlotState[] =>
  q.slots.map(({ key, role }) => {
    const row = states.find((s) => s.slot_key === key)
    return {
      key,
      role,
      filled: drafts.some((d) => d.slot_key === key && d.excluded_reason === null),
      askedCount: row?.asked_count ?? 0,
      closedReason: row?.closed_reason ?? null,
      confirmUsed: row?.confirm_used === 1,
    }
  })

const spokenBefore = (messages: readonly MessageRow[], position = Infinity) =>
  messages.filter((m) => m.role === 'ai' && m.turn_kind !== 'delay' && m.position < position).at(-1)

// 한 요청이 함께 쓰는 것을 묶는다. 요청마다 새로 만든다(요청끼리 나누는 값 없음)
function turnWork(env: GatewayEnv, userId: string, q0: Question, now: number, cat: Catalog) {
  const cutoff = cutoffFor(now)

  async function load(): Promise<Loaded | null> {
    const found = await loadTalk(env.DB, userId, q0.code, cutoff)
    // 면접 연습은 그 이슈가 연다(#144). 여기서 받으면 되묻기 순서가 깨진다
    if (found.talk?.kind !== 'explore') return null
    const q = cat.getQuestion(q0.code, found.talk.question_version)
    if (!q) throw new Error('question version missing')
    return { ...found, talk: found.talk, q }
  }

  const openRow = (ring: Keyring, table: 'talk_messages' | 'slot_drafts', row: Row) =>
    openText(ring, { owner: userId, table, rowId: row.id, column: 'body_enc' }, row.body_enc)

  async function save(
    key: SealKey,
    talkId: string,
    replyTo: string,
    reply: ScreenReply,
    rest: Omit<
      Reply,
      'id' | 'talkId' | 'userId' | 'replyTo' | 'kind' | 'targetSlot' | 'body' | 'now' | 'cutoff'
    >,
  ) {
    const id = crypto.randomUUID()
    const place = { owner: userId, table: 'talk_messages', rowId: id, column: 'body_enc' } as const
    return finishTurn(env.DB, {
      ...rest,
      id,
      talkId,
      userId,
      replyTo,
      kind: reply.kind,
      targetSlot: reply.targetSlot,
      body: await sealText(key, place, reply.body),
      now,
      cutoff,
    })
  }

  // 칸에 들어갈 글은 여기서만 잠근다. 받는 것은 보낸 학생 조각과 배정(번호)뿐이라
  // AI가 쓴 글이 칸으로 가는 길이 없다(I8, DC-13). 차례는 AI가 적은 차례가 아니라 학생이 말한 차례다
  const sealDrafts = (
    key: SealKey,
    fragments: readonly SentFragment[],
    assignments: readonly Assignment[],
  ): Promise<NewDraft[]> =>
    Promise.all(
      fragments.flatMap(({ messageId, no, text }) => {
        const to = assignments.find((a) => a.messageId === messageId && a.fragmentNo === no)
        if (!to) return []
        const id = crypto.randomUUID()
        const place = {
          owner: userId,
          table: 'slot_drafts',
          rowId: id,
          column: 'body_enc',
        } as const
        return sealText(key, place, text).then((body) => ({
          id,
          slot: to.slot,
          messageId,
          fragmentNo: no,
          body,
        }))
      }),
    )

  // 답 대신 안내로 자리를 채운다. 횟수는 그대로 둔다(AC-16.10)
  const saveNotice = (
    key: SealKey,
    { talk, q }: Loaded,
    replyTo: string,
    path: 'delay' | 'stopped',
    helpNeeded: boolean,
  ) => {
    const reply = composeReply({
      say: { path },
      question: q,
      slots: [],
      sentTexts: [],
      care: helpNeeded,
      helpNeeded,
      answerRequest: false,
      reassure: false,
    })
    return save(key, talk.id, replyTo, reply, countersOf(talk))
  }

  // 답을 기다린 지 10초가 지난 말이면 늦음 안내로 풀어 준다. 아니면 그 대화는 7일 동안 잠긴다
  async function releaseLate(state: Loaded): Promise<boolean> {
    const waiting = state.messages.find((m) => m.id === state.talk.pending_reply_to)
    if (!waiting || now - waiting.created_at < GIVE_UP_MS) return false
    const key = await sealKeyFor(env, env.DB)
    const text = await openRow(await loadKeyring(env), 'talk_messages', waiting)
    await saveNotice(key, state, waiting.id, 'delay', careOf([text]))
    return true // 내가 썼든 늦은 AI 답이 먼저 썼든 자리는 채워졌다
  }

  // 이 전송 번호의 지금 상태. 처음 응답도 다시 보낸 응답도 DB에서 읽어 만든다 → 늘 같은 답(BR-502)
  async function resultOf(clientSendId: string, nudges = NO_NUDGES): Promise<TurnResult | null> {
    const state = await load()
    if (!state) return { error: 'not_found' }
    const mine = state.messages.find((m) => m.client_send_id === clientSendId)
    if (!mine) return null
    const reply = state.messages.find((m) => m.reply_to === mine.id)
    // 답도 기다림도 없으면 그 사이 넘기기가 지나갔다. 409로 "다시 보내 주세요"라고 하면 같은 말이 두 번 남는다
    if (reply || state.talk.pending_reply_to !== mine.id) {
      return { status: 'done', turn: await view(state, reply, nudges) }
    }
    try {
      return (await releaseLate(state)) ? resultOf(clientSendId) : { status: 'thinking' }
    } catch (e) {
      // KeyError의 문구는 "저장되지 않았어요"인데 이 말은 이미 저장돼 있다
      throw e instanceof KeyError ? new TextOpenError() : e
    }
  }

  async function view(
    state: Loaded,
    reply: MessageRow | undefined,
    nudges: Nudges,
  ): Promise<TurnView> {
    const ring = await loadKeyring(env)
    const text = reply ? await openRow(ring, 'talk_messages', reply) : ''
    // 답과 초안은 한 묶음이라 만든 시각이 같다. 앞 말에서 온 조각도 있어 출처로는 고를 수 없다
    const placed = state.drafts.filter((d) => d.created_at === reply?.created_at)
    const slots = slotsOf(state)
    const stopped = text.startsWith(STOPPED)
    return {
      reply: reply
        ? {
            kind: reply.turn_kind,
            text,
            target_slot: reply.target_slot_key,
            chips: chipsOf(text, slots),
          }
        : null,
      placed: await Promise.all(
        placed.map(async (d) => ({
          id: d.id,
          slot: d.slot_key as SlotKey,
          text: await openRow(ring, 'slot_drafts', d),
        })),
      ),
      ai_status: reply?.turn_kind !== 'delay' ? 'ok' : stopped ? 'stopped' : 'delay',
      ...nudges,
      talk: {
        version: state.talk.version,
        slots: slots.map((s) => ({ key: s.key, closed: s.closedReason })),
      },
    }
  }

  // 시작 묶음에 들지 못한 이유. 판정은 이미 SQL이 했고 여기서는 이름만 붙인다
  async function whyNot(clientSendId: string): Promise<TurnResult> {
    const mine = await resultOf(clientSendId) // 같은 번호가 한발 먼저 들어갔을 수 있다
    if (mine) return mine
    if (consentState(await consentVersionOf(env.DB, userId)) !== 'current') {
      throw new ConsentNeededError()
    }
    const state = await load()
    if (!state) return { error: 'not_found' }
    if (state.talk.pending_reply_to === null) return { error: 'talk_stale' }
    return { error: (await releaseLate(state)) ? 'talk_stale' : 'pending_reply' }
  }

  // 저장된 학생 말에 답 하나를 만든다
  async function answer(
    key: SealKey,
    before: Loaded,
    mine: { id: string; text: string; help: HelpButton | null },
    texts: ReadonlyMap<string, string>,
  ): Promise<Nudges> {
    const { talk, q, messages } = before
    const textOf = (row: Row) => texts.get(row.id)!
    const slots = slotsOf(before)
    const spoken = messages.filter((m) => m.role === 'ai')
    const sent = buildTurnInput({
      question: q,
      slots,
      lines: [
        ...messages.map((m) => lineOf(m, textOf(m))),
        {
          role: 'student',
          id: mine.id,
          no: (messages.at(-1)?.position ?? -1) + 1,
          fragments: splitFragments(mine.text),
          excluded: false,
        },
      ],
      drafts: before.drafts.map((d) => draftOf(d, textOf(d), messages)),
      // 이번 말을 담기 전의 단계다. 여기서 칸을 닫으면 세 번째 답을 담을 기회가 없다(스펙 16 부르는 차례 1)
      phase: decidePhase(
        slots,
        placementsOf(before),
        spoken.filter((m) => m.turn_kind && isQuestionKind(m.turn_kind)).length,
      ),
      mode: mine.help ? HELP_MODE[mine.help] : 'normal',
      focusSlot: null,
      consecutiveQuestions: talk.consecutive_questions,
      helpButton: mine.help !== null,
      tipShown: talk.tip_shown === 1,
      cautions: CAUTIONS_V1,
      instructionsLength: INSTRUCTIONS.length,
    })
    const notice = async (path: 'delay' | 'stopped') => {
      await saveNotice(key, before, mine.id, path, careOf([mine.text]))
      return NO_NUDGES
    }
    if (!sent) return notice('delay')

    const ai = await askAi({ kind: 'turn', instructions: INSTRUCTIONS, ...sent })
    if (!ai.ok && ai.reason !== 'shape') return notice(STOPS.has(ai.reason) ? 'stopped' : 'delay')

    // 기다리는 사이 학생이 넘기거나 뺐을 수 있다 → 지금의 DB로 검사한다(스펙 22 부르는 쪽 1)
    const [after, aliveNow] = await Promise.all([
      load(),
      aliveSources(env.DB, userId, sent.sources),
    ])
    if (after?.talk.pending_reply_to !== mine.id) return NO_NUDGES // 늦은 답이다
    const nowSlots = slotsOf(after)
    const verdict = checkTurnOutput({
      output: ai.ok ? ai.output : null,
      sent,
      slots: nowSlots,
      aliveNow,
      lastAiText: lastTextOf(messages, textOf),
      recapsSent: spoken.filter((m) => m.turn_kind === 'recap').length,
      midRecapSent: spoken.some((m) => m.turn_kind === 'mid_recap'),
    })
    const say: Say = { path: 'turn', verdict }
    const reply = composeReply({
      say,
      question: q,
      slots: verdict.slots,
      sentTexts: spoken.map(textOf),
      care: sent.care,
      helpNeeded: sent.helpNeeded,
      answerRequest: false, // 알아채기는 #140
      reassure: false,
    })
    const counters = reply.counted
      ? nextCounters(talk.consecutive_questions, reply.kind, reply.targetSlot, verdict.slots)
      : countersOf(talk)
    // care 턴은 신호를 내지 않지만 표시는 보통 턴처럼 남긴다 — 비워 두면 DB에서 그 턴이 구별된다(DC-45)
    const signal = progressSignal(verdict.slots, talk.progress_signal_sent === 1)
    const turns = messages.length - spoken.length + 1
    const wrapup = wrapupSuggestion(turns, verdict.slots, 0, talk.wrapup_suggestions)

    const saved = await save(key, talk.id, mine.id, reply, {
      consecutiveQuestions: counters.consecutiveQuestions,
      askedSlot: counters.askedSlot,
      confirmedSlot: counters.confirmedSlot,
      tipShown: reply.fixedUsed === 'caution' ? 1 : talk.tip_shown,
      progressSignalSent: signal ? 1 : talk.progress_signal_sent,
      wrapupSuggestions: talk.wrapup_suggestions + (wrapup ? 1 : 0),
      closedSlots: verdict.slots
        .filter((s, i) => s.closedReason === 'limit' && nowSlots[i].closedReason === null)
        .map((s) => s.key),
      drafts: await sealDrafts(key, sent.fragments, verdict.assignments),
      // care 턴은 세지 않는다 — 세면 그 수에서 위험한 말이 있었음이 드러난다(DC-45)
      fallbackDay: verdict.rejected !== null && !sent.care ? dayKst(now) : null,
    })
    return saved
      ? { wrapup_suggested: wrapup, progress_signal: sent.care ? null : signal }
      : NO_NUDGES
  }

  async function askAi(req: Parameters<typeof callAI<'turn'>>[1]): Promise<GatewayResult<'turn'>> {
    try {
      const { kind, instructions, input, sources } = req
      return await callAI({ env, userId, now }, { kind, instructions, input, sources })
    } catch (e) {
      // 저장한 뒤라 403("말이 저장되지 않았다")을 주면 거짓이 된다 → 멈춤 안내(스펙 23 정한 것 7)
      if (e instanceof ConsentNeededError) return { ok: false, reason: 'consent_unavailable' }
      throw e
    }
  }

  return { load, openRow, resultOf, whyNot, answer, cutoff }
}

type Row = { id: string; body_enc: string }

// 다시 해도 바로는 안 될 실패. 나머지는 잠깐의 일이라 늦음 안내다(D-075). 한도 문구는 #128
const STOPS: ReadonlySet<string> = new Set([
  'switch_off',
  'consent_unavailable',
  'auth_error',
  'provider_down',
  'limit',
])

const countersOf = (talk: TalkRow) => ({
  consecutiveQuestions: talk.consecutive_questions,
  tipShown: talk.tip_shown,
  progressSignalSent: talk.progress_signal_sent,
  wrapupSuggestions: talk.wrapup_suggestions,
  askedSlot: null,
  confirmedSlot: null,
  closedSlots: [],
  drafts: [],
  fallbackDay: null,
})

const lineOf = (m: MessageRow, text: string): TalkLine => {
  const excluded = m.excluded_reason !== null
  return m.role === 'student'
    ? { role: 'student', id: m.id, no: m.position, fragments: splitFragments(text), excluded }
    : {
        role: 'ai',
        no: m.position,
        kind: m.turn_kind ?? 'resume',
        targetSlot: m.target_slot_key,
        excluded,
      }
}

const draftOf = (d: DraftRow, text: string, messages: readonly MessageRow[]): DraftLine => {
  const from = messages.find((m) => m.id === d.source_message_id)
  return {
    id: d.id,
    slot: d.slot_key as SlotKey,
    text,
    excluded: d.excluded_reason !== null,
    source: from ? { no: from.position, fragmentNo: d.source_fragment_no ?? 0 } : null,
  }
}

// 학생이 옮긴 문장인지는 DB에 흔적이 없다(#127에서 정한다, 스펙 16)
const placementsOf = ({ drafts, messages }: Loaded) =>
  drafts.flatMap((d) => {
    const from = messages.find((m) => m.id === d.source_message_id)
    if (!from || d.excluded_reason !== null) return []
    const askedSlot = spokenBefore(messages, from.position)?.target_slot_key ?? null
    return [{ slot: d.slot_key as SlotKey, askedSlot, movedByStudent: false }]
  })

const lastTextOf = (messages: readonly MessageRow[], textOf: (m: MessageRow) => string) => {
  const last = spokenBefore(messages)
  return last ? textOf(last) : null
}

export async function sendTurn(
  env: GatewayEnv,
  userId: string,
  code: string | undefined,
  req: TurnRequest,
  now: number,
  cat: Catalog = catalog,
): Promise<TurnResult> {
  const q = code ? cat.getQuestion(code) : null
  if (!q) return { error: 'not_found' }
  const work = turnWork(env, userId, q, now, cat)

  const before = await work.load()
  if (!before) return { error: 'not_found' }
  const known = before.messages.some((m) => m.client_send_id === req.clientSendId)
  if (known || before.talk.version !== req.seenVersion || before.talk.pending_reply_to !== null) {
    return work.whyNot(req.clientSendId)
  }

  // 저장하기 전에 열쇠를 확인하고 지난 글을 모두 푼다: 저장한 뒤에 막히면 답 없는 말만 남는다(AC-23.6)
  const key = await sealKeyFor(env, env.DB)
  const ring = await loadKeyring(env)
  const open = (table: 'talk_messages' | 'slot_drafts', rows: readonly Row[]) =>
    Promise.all(rows.map(async (r) => [r.id, await work.openRow(ring, table, r)] as const))
  const texts = new Map([
    ...(await open('talk_messages', before.messages)),
    ...(await open('slot_drafts', before.drafts)),
  ])

  const mine = { id: crypto.randomUUID(), text: req.text ?? '', help: req.help ?? null }
  const place = {
    owner: userId,
    table: 'talk_messages',
    rowId: mine.id,
    column: 'body_enc',
  } as const
  const won = await startTurn(env.DB, {
    id: mine.id,
    talkId: before.talk.id,
    userId,
    clientSendId: req.clientSendId,
    seenVersion: req.seenVersion,
    help: mine.help,
    body: await sealText(key, place, mine.text),
    now,
    cutoff: work.cutoff,
  })
  if (!won) return work.whyNot(req.clientSendId)

  const nudges = await work.answer(key, before, mine, texts)
  // 그 사이 대화를 그만뒀다가 새로 열었으면 내 말이 없다
  return (await work.resultOf(req.clientSendId, nudges)) ?? { error: 'talk_stale' }
}

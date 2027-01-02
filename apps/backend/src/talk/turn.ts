// 한마디 보내기(API-11, 스펙 23). 학생 말을 먼저 저장하고, 그다음 AI를 부르고, 답을 따로 저장한다 —
// 그래야 AI가 늦거나 죽어도 "내 말은 저장됐어요"가 참이다(D-075, BR-501).
import { callAI, type GatewayEnv, type GatewayResult } from '../aiGateway/gateway'
import { aliveSources } from '../aiGateway/sources'
import { catalog, type Catalog } from '../catalog/catalog'
import { CAUTIONS_V1 } from '../catalog/cautions.v1'
import type { Question, SlotKey } from '../catalog/types'
import { cutoffFor, expiresAt } from '../cleanup/expiry'
import { ConsentNeededError, consentState } from '../consent/consent'
import { KeyError, sealKeyFor } from '../crypto/canary'
import { loadKeyring, type Keyring } from '../crypto/keyring'
import { openText, sealText, TextOpenError, type SealKey } from '../crypto/textCrypto'
import {
  chipsOf,
  composeNotice,
  composeReply,
  type Notice,
  type Say,
  type ScreenReply,
} from '../guard/compose'
import { checkTurnOutput, type Assignment } from '../guard/guard'
import { REASSURE, TAKE_TIME } from '../guard/phrases'
import { openAgainDay } from '../limits/reopen'
import { buildInstructions, MAX_INSTRUCTIONS } from '../prompts/build'
import { dayKst } from '../shared/clock'
import { nextCounters } from '../turnPolicy/counters'
import { HOW_TO_SAY_TURNS, OPEN_QUESTIONS_BEFORE_TAKE_TIME } from '../turnPolicy/devices'
import { decidePhase } from '../turnPolicy/phase'
import { asksForAnswer, belittlesSelf, careOf } from '../turnPolicy/prefilter'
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
import {
  failedPath,
  isNotice,
  lateOf,
  noticeBefore,
  noticeStatus,
  retryableOf,
  seatOf,
} from './notice'
import { fillsSlot, loadTalk, type DraftRow, type MessageRow, type TalkRow } from './talk.repo'
import {
  consentVersionOf,
  finishTurn,
  startRetry,
  startTurn,
  type HelpButton,
  type NewDraft,
  type Reply,
} from './turn.repo'

const HELP_MODE: Record<HelpButton, Mode> = {
  cant_remember: 'memory_help',
  ask_differently: 'rephrase',
}

export type TurnRequest = { clientSendId: string; seenVersion: number } & (
  | { text: string; help?: undefined; retry?: undefined }
  | { help: HelpButton; text?: undefined; retry?: undefined }
  | { retry: true; text?: undefined; help?: undefined }
)

export type TurnView = {
  reply: {
    kind: TurnKind | null
    text: string
    target_slot: SlotKey | null
    chips: readonly string[]
  } | null // 말은 저장됐고 답만 버려졌다(기다리는 사이 넘김)
  ai_status: 'ok' | 'delay' | 'stopped' | 'limit'
  retry_available?: true // 지금 [다시 보내기]를 받을 수 있을 때만 있다
  placed: { id: string; slot: SlotKey; text: string }[] // 이 답과 함께 칸에 담긴 학생 원문
  wrapup_suggested: boolean
  progress_signal: SlotKey | null
  talk: { version: number; slots: { key: SlotKey; closed: SlotState['closedReason'] }[] }
}
export type TurnResult =
  | { status: 'done'; turn: TurnView }
  | { status: 'thinking' }
  | { error: 'not_found' | 'talk_stale' | 'pending_reply' | 'retry_stale' }

type Nudges = Pick<TurnView, 'wrapup_suggested' | 'progress_signal'>
const NO_NUDGES: Nudges = { wrapup_suggested: false, progress_signal: null }

export type Loaded = Awaited<ReturnType<typeof loadTalk>> & { talk: TalkRow; q: Question }

export const slotsOf = ({ q, states, drafts }: Loaded): SlotState[] =>
  q.slots.map(({ key, role }) => {
    const row = states.find((s) => s.slot_key === key)
    return {
      key,
      role,
      filled: drafts.some((d) => d.slot_key === key && fillsSlot(d)),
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
    say: Notice,
    helpNeeded: boolean,
    { noticeAt, failDay }: Pick<Reply, 'noticeAt' | 'failDay'>,
  ) => {
    const reply = composeNotice(say, q, helpNeeded)
    return save(key, talk.id, replyTo, reply, { ...countersOf(talk), noticeAt, failDay })
  }

  // 답을 기다린 지 10초가 지난 말이면 안내로 풀어 준다. 아니면 그 대화는 7일 동안 잠긴다
  async function releaseLate(state: Loaded): Promise<boolean> {
    const late = lateOf(state.talk, state.messages, now)
    if (!late) return false
    const key = await sealKeyFor(env, env.DB)
    const ring = await loadKeyring(env)
    const text = await openRow(ring, 'talk_messages', late.mine)
    const before = noticeBefore(state.messages, late.mine)
    const path = failedPath(before ? await openRow(ring, 'talk_messages', before) : null)
    await saveNotice(key, state, late.mine.id, { path }, careOf([text]), {
      noticeAt: seatOf(state.messages, late.mine)?.created_at ?? null,
      failDay: dayKst(late.since),
    })
    return true // 내가 썼든 늦은 AI 답이 먼저 썼든 자리는 채워졌다
  }

  // 이 전송 번호의 지금 상태. 처음 응답도 다시 보낸 응답도 DB에서 읽어 만든다 → 늘 같은 답(BR-502)
  async function resultOf(clientSendId: string, nudges = NO_NUDGES): Promise<TurnResult | null> {
    const state = await load()
    if (!state) return { error: 'not_found' }
    const mine = state.messages.find((m) => m.client_send_id === clientSendId)
    if (!mine) return null
    const reply = seatOf(state.messages, mine)
    // 답도 기다림도 없으면 그 사이 넘기기가 지나갔다. 409로 "다시 보내 주세요"라고 하면 같은 말이 두 번 남는다.
    // 기다리는 중이면 답 자리에 있는 것은 앞 시도의 안내 줄이라 답으로 주지 않는다
    if (state.talk.pending_reply_to !== mine.id) {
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
    return {
      reply: reply
        ? {
            kind: reply.turn_kind,
            text,
            target_slot: reply.target_slot_key,
            chips: chipsOf(text, slots),
          }
        : null,
      ai_status: isNotice(reply) ? noticeStatus(text) : 'ok',
      ...(reply && reply.reply_to === retryableOf(state.messages)?.id && { retry_available: true }),
      placed: await Promise.all(
        placed.map(async (d) => ({
          id: d.id,
          slot: d.slot_key as SlotKey,
          text: await openRow(ring, 'slot_drafts', d),
        })),
      ),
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

  // 다시 보내기를 시작하지 못한 이유. 지난 version으로 온 것은 이미 끝난 시도의 응답을 잃은 것일 수 있어
  // AI를 또 부르지 않고 저장된 안내를 준다(AC-32.9)
  async function whyNoRetry(clientSendId: string): Promise<TurnResult> {
    const mine = await resultOf(clientSendId)
    if (!mine) return { error: 'retry_stale' }
    if (!('turn' in mine) || mine.turn.ai_status === 'ok') return mine
    if (consentState(await consentVersionOf(env.DB, userId)) !== 'current') {
      throw new ConsentNeededError()
    }
    return mine.turn.retry_available ? mine : { error: 'retry_stale' }
  }

  // 저장된 학생 말에 답 하나를 만든다
  async function answer(
    key: SealKey,
    before: Loaded,
    mine: Mine,
    texts: ReadonlyMap<string, string>,
  ): Promise<Nudges> {
    const { talk, q, messages } = before
    const textOf = (row: Row) => texts.get(row.id)!
    const slots = slotsOf(before)
    const spoken = messages.filter((m) => m.role === 'ai')
    const mineParts = splitFragments(mine.text)
    const questionsSent = spoken.filter((m) => m.turn_kind && isQuestionKind(m.turn_kind)).length
    // 이번 말을 담기 전의 단계다. 여기서 칸을 닫으면 세 번째 답을 담을 기회가 없다(스펙 16 부르는 차례 1)
    const phase = decidePhase(slots, placementsOf(before), questionsSent)
    const answerRequest = asksForAnswer(mineParts.map((f) => f.text))
    const mode: Mode = mine.help
      ? HELP_MODE[mine.help]
      : answerRequest
        ? 'answer_request'
        : talk.how_to_say_turns_left > 0
          ? 'how_to_say'
          : 'normal'
    const sent = buildTurnInput({
      question: q,
      slots,
      lines: [
        ...messages.map((m) => lineOf(m, textOf(m))),
        {
          role: 'student',
          id: mine.id,
          no: mine.no,
          fragments: mineParts,
          excluded: false,
        },
      ],
      drafts: before.drafts.map((d) => draftOf(d, textOf(d), messages)),
      phase,
      mode,
      focusSlot: null,
      consecutiveQuestions: talk.consecutive_questions,
      helpButton: mine.help !== null,
      tipShown: talk.tip_shown === 1,
      cautions: CAUTIONS_V1,
      instructionsLength: MAX_INSTRUCTIONS,
    })
    const { noticeAt } = mine
    const notice = async (say: Notice, failDay: string | null = null) => {
      await saveNotice(key, before, mine.id, say, careOf([mine.text]), { noticeAt, failDay })
      return NO_NUDGES
    }
    if (!sent) return notice({ path: failedPath(mine.noticeText) })

    const { care, allowed } = sent
    const instructions = buildInstructions({
      question: q,
      phase,
      mode,
      care,
      allowed,
      turnNo: messages.length - spoken.length,
    })
    const ai = await askAi({ kind: 'turn', instructions, ...sent })
    if (!ai.ok && ai.reason === 'limit') {
      const keptTo = dayKst(expiresAt(mine.typedNow ? now : talk.last_at) - 1)
      return notice({ path: 'limit', until: openAgainDay(ai.limit, now), keptTo })
    }
    if (!ai.ok && ai.reason !== 'shape') {
      const path = STOPS.has(ai.reason) ? 'stopped' : failedPath(mine.noticeText)
      return notice({ path }, CALL_FAILED.has(ai.reason) ? dayKst(now) : null)
    }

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
    const sentTexts = spoken.map(textOf)
    const unsaid = (line: string) => !sentTexts.some((text) => text.includes(line))
    // phase는 이번 말을 담기 전이라, 방금 처음 담긴 말에 "안 떠올라도 괜찮아요"가 붙지 않게 따로 본다
    const nothingYet =
      (phase === 'open' || phase === 'open_choices') && !verdict.slots.some((s) => s.filled)
    const reply = composeReply({
      say,
      question: q,
      slots: verdict.slots,
      sentTexts,
      care: sent.care,
      helpNeeded: sent.helpNeeded,
      answerRequest,
      reassure: nothingYet && belittlesSelf(mine.text) && unsaid(REASSURE),
      takeTime: nothingYet && questionsSent >= OPEN_QUESTIONS_BEFORE_TAKE_TIME && unsaid(TAKE_TIME),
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
      howToSayTurnsLeft:
        reply.fixedUsed === 'caution' && verdict.caution?.type === 'how_to_say'
          ? HOW_TO_SAY_TURNS
          : Math.max(talk.how_to_say_turns_left - 1, 0),
      progressSignalSent: signal ? 1 : talk.progress_signal_sent,
      wrapupSuggestions: talk.wrapup_suggestions + (wrapup ? 1 : 0),
      closedSlots: verdict.slots
        .filter((s, i) => s.closedReason === 'limit' && nowSlots[i].closedReason === null)
        .map((s) => s.key),
      drafts: await sealDrafts(key, sent.fragments, verdict.assignments),
      // care 턴은 세지 않는다 — 세면 그 수에서 위험한 말이 있었음이 드러난다(DC-45)
      fallbackDay: verdict.rejected !== null && !sent.care ? dayKst(now) : null,
      failDay: null,
      noticeAt,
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

  // 이 대화의 글을 모두 푼다. 시작 묶음보다 먼저 부른다: 그 뒤에 막히면 답 없는 말만 남는다(AC-23.6)
  async function openAll({ messages, drafts }: Loaded) {
    const ring = await loadKeyring(env)
    const open = (table: 'talk_messages' | 'slot_drafts', rows: readonly Row[]) =>
      Promise.all(rows.map(async (r) => [r.id, await openRow(ring, table, r)] as const))
    return new Map([
      ...(await open('talk_messages', messages)),
      ...(await open('slot_drafts', drafts)),
    ])
  }

  return { load, openAll, resultOf, whyNot, whyNoRetry, releaseLate, answer, cutoff }
}

type Row = { id: string; body_enc: string }

// 답을 받을 학생 말 하나
type Mine = {
  id: string
  no: number // 대화 안 순서
  text: string
  help: HelpButton | null
  typedNow: boolean // 방금 직접 입력한 말이면 7일을 지금부터 센다(BR-509)
  noticeText: string | null // 바로 앞의 안내 줄. 이번에도 실패하면 연달아 두 번째다
  noticeAt: number | null // 답 자리에 안내 줄이 있으면(다시 보내기) 이 시도를 시작한 때
}

// 다시 해도 바로는 안 될 실패. 나머지는 잠깐의 일이라 늦음 안내다(D-075)
const STOPS: ReadonlySet<string> = new Set([
  'switch_off',
  'consent_unavailable',
  'auth_error',
  'provider_down',
])

// OpenAI를 부른 뒤의 실패. 스위치·동의로 부르지 않은 것까지 세면 "AI가 통째로 안 됨"을 못 알아본다
const CALL_FAILED: ReadonlySet<string> = new Set([
  'timeout',
  'error',
  'auth_error',
  'provider_down',
])

const countersOf = (talk: TalkRow) => ({
  consecutiveQuestions: talk.consecutive_questions,
  tipShown: talk.tip_shown,
  howToSayTurnsLeft: talk.how_to_say_turns_left,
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
    ? {
        role: 'student',
        id: m.id,
        no: m.position,
        fragments: splitFragments(text),
        excluded,
        skipped: m.excluded_reason === 'skipped',
      }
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

const placementsOf = ({ drafts, messages }: Loaded) =>
  drafts.flatMap((d) => {
    const from = messages.find((m) => m.id === d.source_message_id)
    if (!from || d.excluded_reason !== null) return []
    const askedSlot = spokenBefore(messages, from.position)?.target_slot_key ?? null
    // 원래 칸으로 되돌린 문장은 옮긴 것이 아니다
    const movedByStudent = d.first_slot_key !== null && d.first_slot_key !== d.slot_key
    return [{ slot: d.slot_key as SlotKey, askedSlot, movedByStudent }]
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
  if (req.retry) return retryTurn(env, userId, req, now, work, before)
  const known = before.messages.some((m) => m.client_send_id === req.clientSendId)
  if (known || before.talk.version !== req.seenVersion || before.talk.pending_reply_to !== null) {
    return work.whyNot(req.clientSendId)
  }

  // 저장하기 전에 열쇠를 확인하고 지난 글을 모두 푼다: 저장한 뒤에 막히면 답 없는 말만 남는다(AC-23.6)
  const key = await sealKeyFor(env, env.DB)
  const texts = await work.openAll(before)

  const lastAi = before.messages.filter((m) => m.role === 'ai').at(-1)
  const mine: Mine = {
    id: crypto.randomUUID(),
    no: (before.messages.at(-1)?.position ?? -1) + 1,
    text: req.text ?? '',
    help: req.help ?? null,
    typedNow: req.text !== undefined,
    noticeText: lastAi && isNotice(lastAi) ? texts.get(lastAi.id)! : null,
    noticeAt: null,
  }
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

// [다시 보내기](스펙 32): 저장된 같은 학생 말로 한 번 더 부른다. 새 학생 말은 만들지 않는다
async function retryTurn(
  env: GatewayEnv,
  userId: string,
  { clientSendId, seenVersion }: TurnRequest,
  now: number,
  work: ReturnType<typeof turnWork>,
  found: Loaded,
): Promise<TurnResult> {
  try {
    let state = found
    let seen = seenVersion
    const key = await sealKeyFor(env, env.DB)
    // 다시 열기(GET)가 붙여 보여 준 안내에서 눌렀다 → 그 안내를 먼저 저장한다(version +1)
    const late = lateOf(state.talk, state.messages, now)
    if (late?.mine.client_send_id === clientSendId && seen === state.talk.version) {
      // 저장하면 version이 오른다. 그 뒤에 막히면 학생이 같은 요청을 다시 보내도 지난 시도로 보인다 → 먼저 확인
      await work.openAll(state)
      if (consentState(await consentVersionOf(env.DB, userId)) !== 'current') {
        throw new ConsentNeededError()
      }
      await work.releaseLate(state)
      const released = await work.load()
      if (!released) return { error: 'not_found' }
      state = released
      seen += 1
    }

    const row = retryableOf(state.messages)
    const seat = row && seatOf(state.messages, row)
    const ready = state.talk.version === seen && state.talk.pending_reply_to === null
    if (!row || !seat || row.client_send_id !== clientSendId || !ready) {
      return await work.whyNoRetry(clientSendId)
    }

    const texts = await work.openAll(state)
    const { cutoff } = work
    const ask = { id: row.id, talkId: state.talk.id, userId, seenVersion: seen, now, cutoff }
    if (!(await startRetry(env.DB, ask))) return await work.whyNoRetry(clientSendId)

    // 이 말을 처음 보낼 때와 같은 재료로 만든다
    const before = { ...state, messages: state.messages.filter((m) => m !== row && m !== seat) }
    const mine: Mine = {
      id: row.id,
      no: row.position,
      text: texts.get(row.id)!,
      help: row.stuck_button,
      typedNow: false,
      noticeText: texts.get(seat.id)!,
      noticeAt: now,
    }
    const nudges = await work.answer(key, before, mine, texts)
    return (await work.resultOf(clientSendId, nudges)) ?? { error: 'talk_stale' }
  } catch (e) {
    // KeyError의 문구는 "저장되지 않았어요"인데 이 말은 이미 저장돼 있다
    throw e instanceof KeyError ? new TextOpenError() : e
  }
}

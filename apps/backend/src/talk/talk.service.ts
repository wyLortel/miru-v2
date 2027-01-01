// 대화 시작·이어 열기(API-09)와 다시 그리기(API-10) — 스펙 20. 첫 말은 모두 코드가 만든다(AI 0번).
import { canStartNew, catalog, type Catalog } from '../catalog/catalog'
import type { Question, SlotKey } from '../catalog/types'
import { cutoffFor } from '../cleanup/expiry'
import { sealKeyFor } from '../crypto/canary'
import { loadKeyring, type Keyring } from '../crypto/keyring'
import { openText, sealText } from '../crypto/textCrypto'
import { nextCounters } from '../turnPolicy/counters'
import type { SlotState, TurnKind } from '../turnPolicy/types'
import { resumeLine } from './resumeLine'
import { insertTalk, loadTalk, type DraftRow } from './talk.repo'

// 교수님 지침 파일이 아직 없다. 생기면(#140) 그 파일의 판 번호로 바꾼다(스펙 20 정한 것 5)
const PROMPT_VERSION = 1

type TalkEnv = Pick<Env, 'DB' | 'TEXT_KEY_V1'>
export type TalkStart = 'fresh' | 'resume'

export type TalkView = {
  kind: 'explore' | 'probe'
  version: number
  messages: { role: 'student' | 'ai'; kind: TurnKind | null; text: string }[]
  slots: {
    key: SlotKey
    label: string
    order: number
    closed: 'skipped' | 'limit' | null
    drafts: { id: string; text: string }[]
  }[]
}

export type OpenResult =
  { created: boolean; talk: TalkView } | { error: 'not_found' | 'talk_exists' | 'retired_question' }

const openDraft = (ring: Keyring, userId: string, d: DraftRow) =>
  openText(
    ring,
    { owner: userId, table: 'slot_drafts', rowId: d.id, column: 'body_enc' },
    d.body_enc,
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
  const { talk, messages, states, drafts } = await loadTalk(env.DB, userId, code, cutoffFor(now))
  if (!talk) return null
  // 대화는 시작한 판으로 이어 간다(BR-410). 옛 판 파일은 지우지 않으므로 늘 있다(DC-19)
  const q = cat.getQuestion(code, talk.question_version)
  if (!q) throw new Error('question version missing')

  const ring = await loadKeyring(env)
  const [texts, draftTexts] = await Promise.all([
    Promise.all(
      messages.map((m) =>
        openText(
          ring,
          { owner: userId, table: 'talk_messages', rowId: m.id, column: 'body_enc' },
          m.body_enc,
        ),
      ),
    ),
    Promise.all(drafts.map((d) => openDraft(ring, userId, d))),
  ])
  return {
    kind: talk.kind,
    version: talk.version,
    // 넘기거나 뺀 말도 그대로 보인다 — 그 표시는 AI 재료에서 빼는 표시다(BR-604·605)
    messages: messages.map((m, i) => ({ role: m.role, kind: m.turn_kind, text: texts[i] })),
    slots: q.slots.map((s, i) => ({
      key: s.key,
      label: s.label,
      order: i + 1,
      closed: states.find((x) => x.slot_key === s.key)?.closed_reason ?? null,
      drafts: drafts.flatMap((d, n) =>
        d.slot_key === s.key ? [{ id: d.id, text: draftTexts[n] }] : [],
      ),
    })),
  }
}

// 이어 하기의 첫 물음(AI가 붙는 #140 전까지, 스펙 20 정한 것 2): 말이 없는 첫 칸, 모두 찼으면 마지막 칸.
// 학생이 넘긴 칸은 피한다 — 새 대화라고 다시 물으면 약속을 어긴다(BR-402)
function resumeSlot(q: Question, drafts: readonly DraftRow[]) {
  const has = (key: string, skipped: boolean) =>
    drafts.some((d) => d.slot_key === key && (d.excluded_reason === 'skipped') === skipped)
  const notSkipped = q.slots.filter((s) => !has(s.key, true))
  const pool = notSkipped.length > 0 ? notSkipped : q.slots
  return pool.find((s) => !has(s.key, false)) ?? pool[pool.length - 1]
}

// 새 대화의 첫 말들: [이어 하기 첫마디], 첫 물음
async function firstMessages(
  env: TalkEnv,
  userId: string,
  q: Question,
  start: TalkStart,
  drafts: readonly DraftRow[],
): Promise<{ kind: TurnKind; targetSlot: SlotKey | null; text: string }[]> {
  if (start === 'resume' && drafts.length > 0) {
    const ring = await loadKeyring(env)
    const opened = await Promise.all(
      drafts.map(async (d) => ({
        slotKey: d.slot_key,
        text: await openDraft(ring, userId, d),
        createdAt: d.created_at,
        excluded: d.excluded_reason !== null,
      })),
    )
    const line = resumeLine(opened, q.slots)
    if (line !== null) {
      const slot = resumeSlot(q, drafts)
      return [
        { kind: 'resume', targetSlot: null, text: line },
        { kind: 'prepared', targetSlot: slot.key, text: slot.prepared[0] },
      ]
    }
  }
  return [{ kind: 'prepared', targetSlot: q.slots[0].key, text: q.first }]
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
  if (!canStartNew(q)) return { error: 'retired_question' }

  // 잠글 열쇠를 먼저 확인한다 — 못 잠그면 끝난 대화를 지우는 일까지 시작하지 않는다(BR-517)
  const key = await sealKeyFor(env, env.DB)
  const cutoff = cutoffFor(now)
  const { drafts } = await loadTalk(env.DB, userId, q.code, cutoff)
  const first = await firstMessages(env, userId, q, start, drafts)

  const slots: SlotState[] = q.slots.map((s) => ({
    key: s.key,
    role: s.role,
    filled: drafts.some((d) => d.slot_key === s.key && d.excluded_reason === null),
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

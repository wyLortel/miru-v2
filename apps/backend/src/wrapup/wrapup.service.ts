// 정리 확인(API-18)과 저장(API-20) — 스펙 41. 둘 다 AI를 부르지 않는다.
import { catalog, type Catalog } from '../catalog/catalog'
import type { Question, SlotKey, SlotRole } from '../catalog/types'
import { cutoffFor } from '../cleanup/expiry'
import { sealKeyFor } from '../crypto/canary'
import { loadKeyring, type Keyring } from '../crypto/keyring'
import { openText, sealText } from '../crypto/textCrypto'
import { GIVE_UP_MS } from '../talk/notice'
import { finishWrapup } from './finishBatch'
import { loadWrapup, type TextRow, type WrapupRows } from './wrapup.repo'

type WrapupEnv = Pick<Env, 'DB' | 'TEXT_KEY_V1'>

// 칸 제목 옆 고정 안내(시안 SC-07). 과거를 말하는 글이라 미래형 문항에는 붙이지 않는다(스펙 41 정한 것 4)
const PAST_GUIDES: Partial<Record<SlotRole, string>> = {
  scene: '이럴 때',
  action: '이렇게 했고',
  thought: '그때 생각은',
}

type Text = { id: string; text: string }
export type WrapupView = {
  talk_version: number
  answer_version: number | null
  slots: {
    key: string
    label: string
    guide: string
    existing: Text[]
    drafts: (Text & { new: true; skipped?: true })[]
  }[]
  observation_possible: boolean
}

const openRow = (
  ring: Keyring,
  owner: string,
  table: 'slot_drafts' | 'answer_sentences',
  row: TextRow,
) => openText(ring, { owner, table, rowId: row.id, column: 'body_enc' }, row.body_enc)

// 대화가 시작한 판의 칸 + 그 판에 없는 칸 키의 글이 있으면 맨 뒤에 그 글의 판의 이름으로(모듈7 5-4).
// 빼고 보이면 학생이 모르는 채 저장이 그 글을 지운다
function slotsToShow(cat: Catalog, q: Question, rows: readonly TextRow[]) {
  const shown = new Map<string, { label: string; guide: string }>(
    q.slots.map((s) => [
      s.key,
      { label: s.label, guide: q.type === 'future_hope' ? '' : (PAST_GUIDES[s.role] ?? '') },
    ]),
  )
  for (const row of rows) {
    if (shown.has(row.slot_key)) continue
    const old = cat
      .getQuestion(q.code, row.question_version)
      ?.slots.find((s) => s.key === row.slot_key)
    shown.set(row.slot_key, { label: old?.label ?? '예전 칸', guide: '' })
  }
  return [...shown]
}

// 대화가 없거나 끝났으면 null. 읽기만 한다
export async function getWrapup(
  env: WrapupEnv,
  userId: string,
  code: string | undefined,
  now: number,
  cat: Catalog = catalog,
): Promise<WrapupView | null> {
  if (!code || !cat.getQuestion(code)) return null
  const { talk, drafts, sentences, answerVersion } = await loadWrapup(
    env.DB,
    userId,
    code,
    cutoffFor(now),
  )
  if (!talk) return null
  const q = cat.getQuestion(code, talk.question_version)
  if (!q) throw new Error('question version missing') // 옛 판 파일은 지우지 않는다(DC-19)

  const ring = await loadKeyring(env)
  const [draftTexts, sentenceTexts] = await Promise.all([
    Promise.all(drafts.map((d) => openRow(ring, userId, 'slot_drafts', d))),
    Promise.all(sentences.map((s) => openRow(ring, userId, 'answer_sentences', s))),
  ])
  // AI에 보낼 수 있는 초안만 관찰의 재료다(BR-605)
  const sendable = new Set(drafts.filter((d) => d.excluded_reason === null).map((d) => d.slot_key))
  return {
    talk_version: talk.version,
    answer_version: answerVersion,
    slots: slotsToShow(cat, q, [...sentences, ...drafts]).map(([key, { label, guide }]) => ({
      key,
      label,
      guide,
      existing: sentences.flatMap((s, i) =>
        s.slot_key === key ? [{ id: s.id, text: sentenceTexts[i] }] : [],
      ),
      // 'removed'는 학생이 남긴 글이다(옆 조각을 뺀 것, #127) → 표시하지 않는다
      drafts: drafts.flatMap((d, i) =>
        d.slot_key === key
          ? [
              {
                id: d.id,
                text: draftTexts[i],
                new: true as const,
                ...(d.excluded_reason === 'skipped' && { skipped: true as const }),
              },
            ]
          : [],
      ),
    })),
    observation_possible: sendable.size >= 2,
  }
}

export type SaveRequest = {
  talkVersion: number
  answerVersion: number | null
  draftIds: readonly string[]
  shownDraftIds: readonly string[] // 정리 화면이 보여 준 초안 전부
  rewrites: readonly { text: string; slotKey: string }[]
}
export type SaveProblem = 'not_found' | 'talk_stale' | 'pending_reply' | 'answer_stale'
export type SaveResult =
  | { answerVersion: number; savedSentences: number }
  | { error: SaveProblem }
  | { error: 'unknown_slot'; index: number }

// 왜 저장할 수 없나. 막는 것은 저장 묶음의 첫 문장이고, 여기는 이유를 알린다.
// 대화 판을 번호보다 먼저 본다: 다른 창이 초안을 빼면 번호도 사라진다(스펙 41 정한 것 2)
function problemOf(rows: WrapupRows, r: SaveRequest, now: number): SaveProblem | null {
  if (!rows.talk) return 'not_found'
  if (rows.talk.version !== r.talkVersion) return 'talk_stale'
  // 방금 한 말이 칸에 담기기 전이다. 10초가 지난 기다림은 죽은 것이라 저장을 잠그지 않는다(DC-30).
  // 기다림이 생기거나 풀리면 대화 판이 오르므로, 이 뒤에 바뀐 것은 첫 문장의 판 조건이 막는다
  const since = rows.talk.waiting_since
  if (since !== null && now - since < GIVE_UP_MS) return 'pending_reply'
  const mine = new Set(rows.drafts.map((d) => d.id))
  if (!r.draftIds.every((id) => mine.has(id))) return 'not_found'
  const shown = new Set(r.shownDraftIds)
  if (rows.drafts.some((d) => !shown.has(d.id))) return 'talk_stale'
  return rows.answerVersion === r.answerVersion ? null : 'answer_stale'
}

export async function saveWrapup(
  env: WrapupEnv,
  userId: string,
  code: string | undefined,
  request: SaveRequest,
  now: number,
  cat: Catalog = catalog,
): Promise<SaveResult> {
  if (!code || !cat.getQuestion(code)) return { error: 'not_found' }
  const key = await sealKeyFor(env, env.DB) // 잠글 수 없으면 아무것도 시작하지 않는다(BR-517)
  const cutoff = cutoffFor(now)
  const rows = await loadWrapup(env.DB, userId, code, cutoff)
  const problem = problemOf(rows, request, now)
  if (problem) return { error: problem }
  const talk = rows.talk!
  const slotKeys = cat.getQuestion(code, talk.question_version)?.slots.map((s) => s.key) ?? []
  const index = request.rewrites.findIndex((r) => !slotKeys.includes(r.slotKey as SlotKey))
  if (index >= 0) return { error: 'unknown_slot', index }

  // 묶음 안에서는 글을 풀 수 없다. 여기서 실패하면 묶음을 보내지 않아 아무것도 안 바뀐다(DC-10)
  const ring = await loadKeyring(env)
  const seal = async (text: string) => {
    const id = crypto.randomUUID()
    const place = {
      owner: userId,
      table: 'answer_sentences',
      rowId: id,
      column: 'body_enc',
    } as const
    return { id, body: await sealText(key, place, text) }
  }
  const chosen = new Set(request.draftIds) // 같은 번호가 두 번 와도 초안마다 한 번
  const [sentences, rewrites] = await Promise.all([
    Promise.all(
      rows.drafts
        .filter((d) => chosen.has(d.id))
        .map(async (d) => ({
          draftId: d.id,
          ...(await seal(await openRow(ring, userId, 'slot_drafts', d))),
        })),
    ),
    Promise.all(
      request.rewrites.map(async (r) => ({
        slotKey: r.slotKey as SlotKey,
        ...(await seal(r.text)),
      })),
    ),
  ])
  const answerVersion = await finishWrapup(env.DB, {
    talkId: talk.id,
    userId,
    code,
    seenTalkVersion: request.talkVersion,
    seenAnswerVersion: request.answerVersion,
    shownDraftIds: request.shownDraftIds,
    sentences,
    rewrites,
    now,
    cutoff,
  })
  if (answerVersion !== null)
    return { answerVersion, savedSentences: sentences.length + rewrites.length }
  // 읽은 뒤 다른 창이 먼저 바꿨다. 다시 읽어 이유만 고른다
  const after = await loadWrapup(env.DB, userId, code, cutoff)
  return { error: problemOf(after, request, now) ?? 'talk_stale' }
}

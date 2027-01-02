// 내 답변 보기(API-21)·고치기와 빼기(API-22)·작성 완료(API-23) — 스펙 44. 셋 다 AI를 부르지 않는다.
import { catalog, type Catalog } from '../catalog/catalog'
import { shownSlots } from '../catalog/shownSlots'
import { sealKeyFor } from '../crypto/canary'
import { loadKeyring } from '../crypto/keyring'
import { openText, sealText } from '../crypto/textCrypto'
import { cardState, questionState, type CardState, type Facts } from '../progress/progress'
import { answerVersion, changeSentences, loadAnswer, writeCompletion } from './answers.repo'

type AnswerEnv = Pick<Env, 'DB' | 'TEXT_KEY_V1'>

export type AnswerView = {
  version: number
  completed: boolean
  card_state: CardState
  slots: {
    key: string
    label: string
    sentences: { id: string; text: string; from_observation: boolean }[]
  }[]
  drafts_left: number
  retired: boolean
}

const place = (owner: string, rowId: string) =>
  ({ owner, table: 'answer_sentences', rowId, column: 'body_enc' }) as const

// 완료 여부도 progress에 묻는다 — 조건을 여기 또 적으면 목록과 어긋날 수 있다(I13)
const stateOf = (facts: Facts) => ({
  completed: questionState(facts) === '작성 완료',
  card_state: cardState(facts).state,
})

// 저장한 적 없는 답변이면 null. 읽기만 한다
export async function getAnswer(
  env: AnswerEnv,
  userId: string,
  code: string | undefined,
  now: number,
  cat: Catalog = catalog,
): Promise<AnswerView | null> {
  const q = code ? cat.getQuestion(code) : null
  if (!q) return null
  const found = await loadAnswer(env.DB, { userId, code: q.code }, now)
  if (!found) return null
  const { version, sentences, facts } = found

  const ring = await loadKeyring(env)
  const texts = await Promise.all(
    sentences.map((s) => openText(ring, place(userId, s.id), s.body_enc)),
  )
  return {
    version,
    ...stateOf(facts),
    slots: shownSlots(cat, q, sentences).map(({ key, label }) => ({
      key,
      label,
      sentences: sentences.flatMap((s, i) =>
        s.slot_key === key
          ? [{ id: s.id, text: texts[i], from_observation: s.from_observation === 1 }]
          : [],
      ),
    })),
    drafts_left: facts.drafts,
    retired: q.retired,
  }
}

export type ChangeRequest = {
  answerVersion: number
  edits: readonly { sentenceId: string; text: string }[]
  removes: readonly string[]
}
export type ChangeResult =
  | { version: number; completed: boolean; removed: number; edited: number }
  | { error: 'empty' | 'duplicate' | 'not_found' | 'answer_stale' }

export async function changeAnswer(
  env: AnswerEnv,
  userId: string,
  code: string | undefined,
  { answerVersion: seenVersion, edits, removes }: ChangeRequest,
  now: number,
  cat: Catalog = catalog,
): Promise<ChangeResult> {
  const ids = [...edits.map((e) => e.sentenceId), ...removes]
  if (ids.length === 0) return { error: 'empty' }
  if (new Set(ids).size < ids.length) return { error: 'duplicate' }
  const q = code ? cat.getQuestion(code) : null
  if (!q) return { error: 'not_found' }
  const owner = { userId, code: q.code }

  // 열쇠는 잠글 글이 있을 때만 — 열쇠가 고장 나도 학생은 뺄 수 있어야 한다
  const key = edits.length > 0 ? await sealKeyFor(env, env.DB) : null
  const sealed = key
    ? await Promise.all(
        edits.map(async ({ sentenceId: id, text }) => ({
          id,
          body: await sealText(key, place(userId, id), text),
        })),
      )
    : []
  const changed = await changeSentences(env.DB, owner, { seenVersion, edits: sealed, removes }, now)
  if (changed) return { ...changed, removed: removes.length, edited: edits.length }

  // 막은 것은 묶음의 첫 문장이고, 여기서는 이유만 고른다. 판을 번호보다 먼저 본다(스펙 44 정한 것 3)
  const current = await answerVersion(env.DB, owner)
  return { error: current === null || current === seenVersion ? 'not_found' : 'answer_stale' }
}

export type CompletionResult =
  { completed: boolean; card_state: CardState } | { error: 'not_found' | 'no_sentences' }

export async function setCompletion(
  db: D1Database,
  userId: string,
  code: string | undefined,
  completed: boolean,
  now: number,
  cat: Catalog = catalog,
): Promise<CompletionResult> {
  const q = code ? cat.getQuestion(code) : null
  if (!q) return { error: 'not_found' }
  const facts = await writeCompletion(db, { userId, code: q.code }, completed, now)
  if (!facts) return { error: 'not_found' }
  if (completed && facts.sentences === 0) return { error: 'no_sentences' }
  return stateOf(facts)
}

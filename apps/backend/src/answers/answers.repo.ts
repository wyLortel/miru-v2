// 내 답변의 SQL(스펙 44). 모든 문장에 학생 번호와 문항이 들어간다(I6).
import { clearDeadFragments } from '../cleanup/cleanup.repo'
import type { Sealed } from '../crypto/textCrypto'
import { NO_FACTS, type Facts } from '../progress/progress'
import { collectFacts, factQueries, type FactResults } from '../progress/progress.repo'

type Owner = { userId: string; code: string }
type SentenceRow = {
  id: string
  slot_key: string
  body_enc: string
  question_version: number
  from_observation: 0 | 1
}

// 문장과 상태를 한 묶음으로 읽는다 — 사이에 다른 창의 고치기가 끼면 글과 완료 표시가 어긋난다
export async function loadAnswer(
  db: D1Database,
  { userId, code }: Owner,
  now: number,
): Promise<{ version: number; sentences: SentenceRow[]; facts: Facts } | null> {
  const [answers, sentences, ...facts] = (await db.batch([
    db
      .prepare(`SELECT version FROM answers WHERE user_id = ? AND question_code = ?`)
      .bind(userId, code),
    db
      .prepare(
        // 보이는 순서는 정리 확인(wrapup.repo)과 같다
        `SELECT s.id, s.slot_key, s.body_enc, s.question_version, s.from_observation
         FROM answers a JOIN answer_sentences s ON s.answer_id = a.id AND s.user_id = a.user_id
         WHERE a.user_id = ? AND a.question_code = ?
         ORDER BY s.position, s.created_at, s.rowid`,
      )
      .bind(userId, code),
    ...factQueries(db, userId),
  ])) as [D1Result<{ version: number }>, D1Result<SentenceRow>, ...FactResults]
  const answer = answers.results[0]
  if (!answer) return null
  return {
    version: answer.version,
    sentences: sentences.results,
    facts: collectFacts(facts, now).get(code) ?? NO_FACTS,
  }
}

export type AnswerChange = {
  seenVersion: number
  edits: readonly { id: string; body: Sealed<'answer_sentences.body_enc'> }[]
  removes: readonly string[] // edits와 합쳐 겹치는 번호가 없어야 한다
}

// 고치기·빼기 묶음. 바꿨으면 새 판과 완료인지, 조건이 맞지 않아 아무것도 안 바뀌었으면 null.
// D1은 0줄 UPDATE를 오류로 보지 않는다 → 조건은 첫 문장만 보고 저장 표시를 찍고, 뒤 문장은 모두 그 표시를 요구한다(DC-37).
// 조각 번호 뒷정리만 예외다 — 글을 바꾸지 않고 늘 돈다(DC-34)
export async function changeSentences(
  db: D1Database,
  { userId, code }: Owner,
  { seenVersion, edits, removes }: AnswerChange,
  now: number,
): Promise<{ version: number; completed: boolean } | null> {
  const token = crypto.randomUUID()
  const ids = JSON.stringify([...edits.map((e) => e.id), ...removes])
  const stamped = `answer_id IN (SELECT id FROM answers
                                 WHERE user_id = ?1 AND question_code = ?2 AND batch_token = ?3)`
  // ?1~?3은 모든 문장이 같이 쓴다. 번호 목록은 JSON 하나로 묶는다 — 매개변수 100개 한도(D1)
  const step = (sql: string, ...more: unknown[]) =>
    db.prepare(sql).bind(userId, code, token, ...more)

  const results = await db.batch<{ version: number; completed: 0 | 1 }>([
    step(
      `UPDATE answers SET version = version + 1, batch_token = ?3
       WHERE user_id = ?1 AND question_code = ?2 AND version = ?4
         AND (SELECT count(*) FROM answer_sentences
              WHERE answer_id = answers.id AND user_id = ?1
                AND id IN (SELECT value FROM json_each(?5))) = ?6`,
      seenVersion,
      ids,
      edits.length + removes.length,
    ),
    // 같은 줄이라 잠근 자리가 그대로다(BR-513). 고치기 전 글은 덮어써서 남기지 않는다(DC-14)
    step(
      `UPDATE answer_sentences
       SET body_enc = j.value ->> 'body', edited_at = max(answer_sentences.created_at, ?5)
       FROM json_each(?4) j
       WHERE answer_sentences.id = j.value ->> 'id' AND user_id = ?1 AND ${stamped}`,
      JSON.stringify(edits),
      now,
    ),
    // 이 문장을 되묻던 대화는 외래 키가 함께 지운다(D-045-3, I2)
    step(
      `DELETE FROM answer_sentences
       WHERE id IN (SELECT value FROM json_each(?4)) AND user_id = ?1 AND ${stamped}`,
      JSON.stringify(removes),
    ),
    // 마지막 문장을 뺐으면 완료도 푼다(I9)
    step(
      `UPDATE answers SET completed_at = NULL
       WHERE user_id = ?1 AND question_code = ?2 AND batch_token = ?3
         AND NOT EXISTS (SELECT 1 FROM answer_sentences WHERE answer_id = answers.id)`,
    ),
    clearDeadFragments(db), // 대화를 지우는 묶음의 끝에 늘 붙인다(DC-34)
    step(
      `SELECT version, completed_at IS NOT NULL AS completed FROM answers
       WHERE user_id = ?1 AND question_code = ?2 AND batch_token = ?3`,
    ),
  ])
  const row = results.at(-1)!.results[0]
  return row ? { version: row.version, completed: row.completed === 1 } : null
}

// 못 바꾼 이유를 고를 때만 읽는다
export const answerVersion = (db: D1Database, { userId, code }: Owner) =>
  db
    .prepare(`SELECT version FROM answers WHERE user_id = ? AND question_code = ?`)
    .bind(userId, code)
    .first<number>('version')

// 완료를 켜고 끈 뒤의 상태. 답변이 없으면 null.
// 문장이 있는지는 켜는 SQL이 본다 — 먼저 읽고 켜면 그 사이 마지막 문장이 빠질 수 있다(I9).
// 이미 완료면 처음 시각을 둔다: 새로 적으면 완료 뒤 고쳤다는 사실이 지워진다(스펙 44 정한 것 9)
export async function writeCompletion(
  db: D1Database,
  { userId, code }: Owner,
  completed: boolean,
  now: number,
): Promise<Facts | null> {
  const write = completed
    ? db
        .prepare(
          `UPDATE answers SET completed_at = max(created_at, ?3)
           WHERE user_id = ?1 AND question_code = ?2 AND completed_at IS NULL
             AND EXISTS (SELECT 1 FROM answer_sentences WHERE answer_id = answers.id)`,
        )
        .bind(userId, code, now)
    : db
        .prepare(`UPDATE answers SET completed_at = NULL WHERE user_id = ? AND question_code = ?`)
        .bind(userId, code)
  const [, found, ...facts] = (await db.batch([
    write,
    db.prepare(`SELECT id FROM answers WHERE user_id = ? AND question_code = ?`).bind(userId, code),
    ...factQueries(db, userId),
  ])) as [D1Result, D1Result<{ id: string }>, ...FactResults]
  if (found.results.length === 0) return null
  return collectFacts(facts, now).get(code) ?? NO_FACTS
}

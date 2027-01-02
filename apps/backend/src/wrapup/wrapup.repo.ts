// 정리 확인의 읽기(스펙 41). 모든 문장에 학생 번호(I6), 대화에는 만료 조건(I10)이 들어간다.
type TalkRow = {
  id: string
  version: number
  question_version: number
  waiting_since: number | null // 교수님 답을 기다리기 시작한 때. 안 기다리면 null
}
type AnswerRow = { version: number }
export type TextRow = { id: string; slot_key: string; body_enc: string; question_version: number }
export type DraftRow = TextRow & { excluded_reason: string | null }

// 화면에 보이는 순서와 저장되는 순서가 같아야 한다 → 저장 SQL(finishBatch)도 이 순서를 쓴다.
// 옮긴 초안은 자리 번호가 겹칠 수 있어 담긴 때로 가른다
export const DRAFT_ORDER = 'd.position, d.created_at, d.rowid'

// 네 질의를 한 묶음으로 읽는다 — 사이에 다른 창의 저장이 끼면 초안은 없고 문장도 없는 화면이 나온다
export async function loadWrapup(db: D1Database, userId: string, code: string, cutoff: number) {
  const [talks, drafts, answers, sentences] = (await db.batch([
    db
      .prepare(
        // 다시 보낸 말이면 시작한 때가 답 자리의 안내 줄에 적힌다(스펙 32 정한 것 4, notice.ts lateOf와 같은 규칙)
        `SELECT t.id, t.version, t.question_version,
                coalesce((SELECT r.created_at FROM talk_messages r
                          WHERE r.talk_id = t.id AND r.reply_to = t.pending_reply_to),
                         (SELECT m.created_at FROM talk_messages m
                          WHERE m.talk_id = t.id AND m.id = t.pending_reply_to)) AS waiting_since
         FROM talks t
         WHERE t.user_id = ? AND t.question_code = ? AND t.scene_id IS NULL
           AND coalesce(t.last_student_message_at, t.created_at) >= ?`,
      )
      .bind(userId, code, cutoff),
    db
      .prepare(
        `SELECT d.id, d.slot_key, d.body_enc, d.question_version, d.excluded_reason
         FROM slot_drafts d
         WHERE d.user_id = ? AND d.question_code = ? AND d.scene_id IS NULL
         ORDER BY ${DRAFT_ORDER}`,
      )
      .bind(userId, code),
    db
      .prepare(`SELECT version FROM answers WHERE user_id = ? AND question_code = ?`)
      .bind(userId, code),
    db
      .prepare(
        `SELECT s.id, s.slot_key, s.body_enc, s.question_version
         FROM answers a JOIN answer_sentences s ON s.answer_id = a.id AND s.user_id = a.user_id
         WHERE a.user_id = ? AND a.question_code = ?
         ORDER BY s.position, s.created_at, s.rowid`,
      )
      .bind(userId, code),
  ])) as [D1Result<TalkRow>, D1Result<DraftRow>, D1Result<AnswerRow>, D1Result<TextRow>]
  return {
    talk: talks.results[0] ?? null, // 문항마다 많아야 하나(uk_talks_q)
    drafts: drafts.results,
    answerVersion: answers.results[0]?.version ?? null,
    sentences: sentences.results,
  }
}
export type WrapupRows = Awaited<ReturnType<typeof loadWrapup>>

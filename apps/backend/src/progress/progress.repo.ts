// 진행 상태의 재료 읽기(스펙 14). 수와 시각만 읽는다 — 글 칸(body_enc)은 SELECT에 없다(BR-109).
import { isExpired } from '../cleanup/expiry'
import { NO_FACTS, type Facts } from './progress'

type DraftRow = { question_code: string; slot_key: string; n: number; last_at: number }
type AnswerRow = {
  question_code: string
  completed_at: number | null
  slot_key: string | null // 문장이 없는 답변이면 NULL
  n: number
  last_created: number | null
  last_edited: number | null
}
type TalkRow = { question_code: string; kind: 'explore' | 'probe'; last_at: number }

export type FactResults = [D1Result<DraftRow>, D1Result<AnswerRow>, D1Result<TalkRow>]

// 학생 한 명의 문항별 재료. 글이 없는 문항은 Map에 없다(NO_FACTS로 본다).
export async function loadFacts(
  db: D1Database,
  userId: string,
  now: number,
): Promise<Map<string, Facts>> {
  return collectFacts((await db.batch(factQueries(db, userId))) as FactResults, now)
}

// 세 질의를 한 묶음으로 읽는다: 저장은 초안을 지우고 문장을 만드는데, 따로 읽으면 그 사이에 끼어
// 글이 어느 쪽에도 없는 순간이 보인다. 내 답변(스펙 44)은 글과 상태를 같은 묶음에 넣으려고 질의만 가져간다.
export const factQueries = (db: D1Database, userId: string) => [
  // 장면 칸 글은 그래프 것(D-052). 넘긴 칸의 초안도 센다 — excluded_reason은 AI 재료에서 빼는 표시다(BR-605)
  db
    .prepare(
      `SELECT question_code, slot_key, count(*) AS n, max(created_at) AS last_at
       FROM slot_drafts WHERE user_id = ? AND scene_id IS NULL
       GROUP BY question_code, slot_key`,
    )
    .bind(userId),
  db
    .prepare(
      `SELECT a.question_code, a.completed_at, s.slot_key, count(s.id) AS n,
              max(s.created_at) AS last_created, max(s.edited_at) AS last_edited
       FROM answers a
       LEFT JOIN answer_sentences s ON s.answer_id = a.id AND s.user_id = a.user_id
       WHERE a.user_id = ?
       GROUP BY a.id, s.slot_key`,
    )
    .bind(userId),
  // 문항마다 대화는 많아야 하나(uk_talks_q). 한마디도 안 했으면 연 때부터 센다
  db
    .prepare(
      `SELECT question_code, kind, coalesce(last_student_message_at, created_at) AS last_at
       FROM talks WHERE user_id = ? AND kind <> 'scene'`,
    )
    .bind(userId),
]

export function collectFacts(
  [drafts, answers, talks]: FactResults,
  now: number,
): Map<string, Facts> {
  const facts = new Map<string, Facts>()
  const update = (code: string, change: (f: Facts) => Partial<Facts>) => {
    const f = facts.get(code) ?? NO_FACTS
    facts.set(code, { ...f, ...change(f) })
  }
  const later = (a: number | null, b: number | null) =>
    a === null ? b : b === null ? a : Math.max(a, b)

  for (const r of drafts.results) {
    update(r.question_code, (f) => ({
      drafts: f.drafts + r.n,
      slotsWithText: new Set([...f.slotsWithText, r.slot_key]),
      lastTextAt: later(f.lastTextAt, r.last_at),
    }))
  }
  for (const r of answers.results) {
    const { slot_key, completed_at } = r
    if (slot_key === null) continue // 문장이 모두 빠진 답변은 글이 없는 것과 같다(BR-804)
    const last = later(r.last_created, r.last_edited)
    update(r.question_code, (f) => ({
      sentences: f.sentences + r.n,
      slotsWithText: new Set([...f.slotsWithText, slot_key]),
      completedAt: completed_at,
      lastEditAfterComplete:
        f.lastEditAfterComplete || (completed_at !== null && last !== null && last > completed_at),
      lastTextAt: later(f.lastTextAt, last),
    }))
  }
  for (const r of talks.results) {
    // 끝난 대화는 청소 전이라도 없는 것으로 본다. 지우는 일은 청소와 대화 열기만 한다(I2)
    if (isExpired(r.last_at, now)) continue
    update(r.question_code, () => ({
      restingTalk: { kind: r.kind, lastStudentAt: r.last_at },
    }))
  }
  return facts
}

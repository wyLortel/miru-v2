// 문항 대화의 SQL(스펙 20). 모든 읽기에 학생 번호(I6)와 만료 조건(I10)이 들어간다.
import { clearDeadFragments, deleteExpiredTalk } from '../cleanup/cleanup.repo'
import type { SlotKey } from '../catalog/types'
import type { Sealed } from '../crypto/textCrypto'
import type { TurnKind } from '../turnPolicy/types'

export type TalkRow = {
  id: string
  kind: 'explore' | 'probe'
  version: number
  question_version: number
  pending_reply_to: string | null
  tip_shown: number
  how_to_say_turns_left: number
  consecutive_questions: number
  progress_signal_sent: number
  wrapup_suggestions: number
  last_at: number // 7일을 세는 기준: 마지막으로 직접 입력한 때, 없으면 만든 때
}
export type MessageRow = {
  id: string
  role: 'student' | 'ai'
  turn_kind: TurnKind | null
  body_enc: string
  position: number
  client_send_id: string | null
  reply_to: string | null
  target_slot_key: SlotKey | null
  excluded_reason: string | null
  stuck_button: 'cant_remember' | 'ask_differently' | null
  created_at: number
}
export type SlotStateRow = {
  slot_key: string
  closed_reason: 'skipped' | 'limit' | null
  asked_count: number
  confirm_used: number
}
export type DraftRow = {
  id: string
  slot_key: string
  position: number
  body_enc: string
  excluded_reason: string | null
  source_message_id: string | null
  source_fragment_no: number | null
  first_slot_key: string | null // 학생이 옮겼으면 처음 담긴 칸
  created_at: number
}

// 칸을 채운 글인가. 'removed'는 학생이 남긴 옆 조각이다 — AI에게만 안 보낸다(스펙 40). 뺀 글은 줄이 없다
export const fillsSlot = (d: Pick<DraftRow, 'excluded_reason'>) => d.excluded_reason !== 'skipped'

const ALIVE = `t.user_id = ?1 AND t.question_code = ?2 AND t.scene_id IS NULL
  AND coalesce(t.last_student_message_at, t.created_at) >= ?3`

// 네 질의를 한 묶음으로 읽는다 — 사이에 지우기나 저장이 끼면 말은 있는데 칸이 빈 화면이 나온다
export async function loadTalk(db: D1Database, userId: string, code: string, cutoff: number) {
  const [talks, messages, states, drafts] = (await db.batch([
    db
      .prepare(
        `SELECT t.id, t.kind, t.version, t.question_version, t.pending_reply_to, t.tip_shown,
                t.how_to_say_turns_left, t.consecutive_questions, t.progress_signal_sent,
                t.wrapup_suggestions,
                coalesce(t.last_student_message_at, t.created_at) AS last_at
         FROM talks t WHERE ${ALIVE}`,
      )
      .bind(userId, code, cutoff),
    db
      .prepare(
        `SELECT m.id, m.role, m.turn_kind, m.body_enc, m.position, m.client_send_id, m.reply_to,
                m.target_slot_key, m.excluded_reason, m.stuck_button, m.created_at
         FROM talks t JOIN talk_messages m ON m.talk_id = t.id AND m.user_id = t.user_id
         WHERE ${ALIVE} ORDER BY m.position`,
      )
      .bind(userId, code, cutoff),
    db
      .prepare(
        `SELECT s.slot_key, s.closed_reason, s.asked_count, s.confirm_used
         FROM talks t JOIN talk_slot_states s ON s.talk_id = t.id AND s.user_id = t.user_id
         WHERE ${ALIVE}`,
      )
      .bind(userId, code, cutoff),
    // 초안은 대화가 아니라 학생×문항에 붙어 있어 대화가 없어도 읽는다(D-045-2).
    // 담긴 순서로 준다: 한마디가 여러 칸에 담기면 시각이 같아 rowid로 가른다(position은 칸마다 따로 센다)
    db
      .prepare(
        `SELECT id, slot_key, position, body_enc, excluded_reason, source_message_id,
                source_fragment_no, first_slot_key, created_at FROM slot_drafts
         WHERE user_id = ? AND question_code = ? AND scene_id IS NULL
         ORDER BY created_at, rowid`,
      )
      .bind(userId, code),
  ])) as [D1Result<TalkRow>, D1Result<MessageRow>, D1Result<SlotStateRow>, D1Result<DraftRow>]
  return {
    talk: talks.results[0] ?? null, // 문항마다 많아야 하나(uk_talks_q)
    messages: messages.results,
    states: states.results,
    drafts: drafts.results,
  }
}

export type NewTalk = {
  id: string
  userId: string
  code: string
  questionVersion: number
  promptVersion: number
  consecutiveQuestions: number
  now: number
  cutoff: number
  slots: { key: SlotKey; askedCount: number }[]
  // 코드가 만든 첫 말들. 순서가 곧 position
  messages: {
    id: string
    kind: TurnKind
    targetSlot: SlotKey | null
    body: Sealed<'talk_messages.body_enc'>
  }[]
}

// 끝난 대화 지우기 → 새 대화 → 칸 상태 → 첫 말을 한 묶음으로. 만들었으면 true.
// 다른 탭이 먼저 열었으면 유일 색인(uk_talks_q)에 걸려 0줄이고, 뒤 문장들은 "내 대화 줄이 있나"를 보고
// 함께 0줄이 된다(I3). 읽고 나서 쓰면 두 탭이 모두 "없음"을 보고 지나간다
export async function insertTalk(db: D1Database, t: NewTalk): Promise<boolean> {
  const mine = `FROM talks WHERE id = ?1 AND user_id = ?2`
  const result = await db.batch([
    deleteExpiredTalk(db, t.userId, t.code, t.cutoff),
    clearDeadFragments(db),
    db
      .prepare(
        `INSERT INTO talks (id, user_id, question_code, kind, question_version, prompt_version,
                            consecutive_questions, created_at)
         VALUES (?, ?, ?, 'explore', ?, ?, ?, ?)
         ON CONFLICT DO NOTHING`,
      )
      .bind(
        t.id,
        t.userId,
        t.code,
        t.questionVersion,
        t.promptVersion,
        t.consecutiveQuestions,
        t.now,
      ),
    ...t.slots.map((s) =>
      db
        .prepare(
          `INSERT INTO talk_slot_states (talk_id, user_id, slot_key, asked_count)
           SELECT id, user_id, ?3, ?4 ${mine}`,
        )
        .bind(t.id, t.userId, s.key, s.askedCount),
    ),
    ...t.messages.map((m, position) =>
      db
        .prepare(
          `INSERT INTO talk_messages (id, talk_id, user_id, position, role, ai_kind, turn_kind,
                                      target_slot_key, body_enc, created_at)
           SELECT ?3, id, user_id, ?4, 'ai', 'notice', ?5, ?6, ?7, ?8 ${mine}`,
        )
        .bind(t.id, t.userId, m.id, position, m.kind, m.targetSlot, m.body, t.now),
    ),
  ])
  return result[2].meta.changes === 1
}

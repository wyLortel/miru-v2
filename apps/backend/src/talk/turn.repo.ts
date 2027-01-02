// 한마디 보내기의 두 묶음(스펙 23, 02 5-1). 조건과 쓰기를 한 SQL에 두어 D1이 승자를 정한다 —
// Workers는 isolate끼리 메모리를 나누지 않아서 "이미 처리 중"을 알 곳이 DB뿐이다(DC-30).
import type { SlotKey } from '../catalog/types'
import { CONSENT_VERSION } from '../consent/consent'
import type { Sealed } from '../crypto/textCrypto'
import type { TurnKind } from '../turnPolicy/types'

type Body = Sealed<'talk_messages.body_enc'>
export type HelpButton = 'cant_remember' | 'ask_differently'

const IS_ALIVE = 'coalesce(last_student_message_at, created_at) >= '
const NEXT_POSITION = (talk: string) =>
  `(SELECT coalesce(max(position), -1) + 1 FROM talk_messages WHERE talk_id = ${talk})`

export type StudentSay = {
  id: string
  talkId: string
  userId: string
  clientSendId: string
  seenVersion: number
  help: HelpButton | null
  body: Body
  now: number
  cutoff: number
}

// 시작 묶음: 답 기다림 표시 + 학생 말. true를 받은 요청만 AI를 부른다(I5).
// 0줄인 UPDATE는 오류가 아니므로 뒤의 INSERT는 표시가 내 것인지 다시 본다(DC-37)
export async function startTurn(db: D1Database, s: StudentSay): Promise<boolean> {
  const [marked] = await db.batch([
    db
      .prepare(
        // max: 시계가 조금 어긋난 기계가 받아도 "마지막 말 >= 만든 시각" 검사에 걸리지 않게
        `UPDATE talks
         SET pending_reply_to = ?1, version = version + 1,
             last_student_message_at =
               CASE WHEN ?2 THEN max(?3, created_at) ELSE last_student_message_at END
         WHERE id = ?4 AND user_id = ?5 AND pending_reply_to IS NULL AND version = ?6
           AND ${IS_ALIVE} ?7
           AND EXISTS (SELECT 1 FROM users WHERE id = ?5 AND ai_consent_version = ?8)
           AND NOT EXISTS (SELECT 1 FROM talk_messages WHERE talk_id = ?4 AND client_send_id = ?9)`,
      )
      .bind(
        s.id,
        s.help === null ? 1 : 0,
        s.now,
        s.talkId,
        s.userId,
        s.seenVersion,
        s.cutoff,
        CONSENT_VERSION,
        s.clientSendId,
      ),
    db
      .prepare(
        `INSERT INTO talk_messages (id, talk_id, user_id, position, role, body_enc, client_send_id,
                                    stuck_button, created_at)
         SELECT ?1, id, user_id, ${NEXT_POSITION('?2')}, 'student', ?3, ?4, ?5, ?6
         FROM talks WHERE id = ?2 AND user_id = ?7 AND pending_reply_to = ?1`,
      )
      .bind(s.id, s.talkId, s.body, s.clientSendId, s.help, s.now, s.userId),
  ])
  return marked.meta.changes === 1
}

// 칸에 담을 조각 하나. 누구의 어느 말인지는 SQL이 다시 확인한다
export type NewDraft = {
  id: string
  slot: SlotKey
  messageId: string
  fragmentNo: number
  body: Sealed<'slot_drafts.body_enc'> // 학생 조각을 이 줄의 자리로 다시 잠근 것
}

export type Reply = {
  id: string
  talkId: string
  userId: string
  replyTo: string // 답하는 학생 말
  kind: TurnKind
  targetSlot: SlotKey | null
  body: Body
  consecutiveQuestions: number
  tipShown: number
  progressSignalSent: number
  wrapupSuggestions: number
  askedSlot: SlotKey | null
  confirmedSlot: SlotKey | null
  closedSlots: readonly SlotKey[] // 이번에 'limit'으로 닫는 칸
  drafts: readonly NewDraft[] // 말한 순서대로
  fallbackDay: string | null // 검사에서 버려진 답이면 그날(KST)
  now: number
  cutoff: number
}

// 답 묶음: 표시가 그 학생 말 그대로일 때만 답과 횟수를 함께 쓴다.
// 그만하기·넘기기·만료·먼저 쓴 늦음 안내 뒤에 온 답은 첫 문장이 0줄이고 나머지도 0줄이 된다
export async function finishTurn(db: D1Database, r: Reply): Promise<boolean> {
  const token = crypto.randomUUID()
  const wrote = 'EXISTS (SELECT 1 FROM talks WHERE id = ?1 AND user_id = ?2 AND batch_token = ?3)'
  const slot = (set: string, key: SlotKey, and: string) =>
    db
      .prepare(
        `UPDATE talk_slot_states SET ${set}
         WHERE talk_id = ?1 AND user_id = ?2 AND slot_key = ?4 AND ${and} AND ${wrote}`,
      )
      .bind(r.talkId, r.userId, token, key)
  const [marked] = await db.batch([
    db
      .prepare(
        `UPDATE talks
         SET pending_reply_to = NULL, version = version + 1, batch_token = ?3,
             consecutive_questions = ?4, tip_shown = ?5, progress_signal_sent = ?6,
             wrapup_suggestions = ?7
         WHERE id = ?1 AND user_id = ?2 AND pending_reply_to = ?8 AND ${IS_ALIVE} ?9`,
      )
      .bind(
        r.talkId,
        r.userId,
        token,
        r.consecutiveQuestions,
        r.tipShown,
        r.progressSignalSent,
        r.wrapupSuggestions,
        r.replyTo,
        r.cutoff,
      ),
    db
      .prepare(
        `INSERT INTO talk_messages (id, talk_id, user_id, position, role, ai_kind, reply_to,
                                    turn_kind, target_slot_key, body_enc, created_at)
         SELECT ?4, ?1, ?2, ${NEXT_POSITION('?1')}, 'ai', 'reply', ?5, ?6, ?7, ?8, ?9 WHERE ${wrote}`,
      )
      .bind(r.talkId, r.userId, token, r.id, r.replyTo, r.kind, r.targetSlot, r.body, r.now),
    // 번호 검사(guard)가 틀려도 학생이 이 대화에서 한 말만 열린 칸에 들어간다(I8).
    // 이미 담긴 조각이면 건너뛴다 — 오류로 두면 묶음 전체가 취소돼 답까지 사라진다
    ...r.drafts.map((d) =>
      db
        .prepare(
          `INSERT INTO slot_drafts (id, user_id, question_code, slot_key, position, body_enc,
                                    source_message_id, source_fragment_no, question_version,
                                    prompt_version, created_at)
           SELECT ?4, t.user_id, t.question_code, s.slot_key,
                  (SELECT coalesce(max(position), -1) + 1 FROM slot_drafts
                   WHERE user_id = t.user_id AND question_code = t.question_code
                     AND scene_id IS NULL AND slot_key = s.slot_key),
                  ?5, m.id, ?6, t.question_version, t.prompt_version, ?7
           FROM talks t
           JOIN talk_messages m ON m.talk_id = t.id AND m.user_id = t.user_id
           JOIN talk_slot_states s ON s.talk_id = t.id AND s.user_id = t.user_id
           WHERE t.id = ?1 AND t.user_id = ?2 AND t.batch_token = ?3
             AND m.id = ?8 AND m.role = 'student' AND m.excluded_reason IS NULL
             AND s.slot_key = ?9 AND s.closed_reason IS NULL
           ON CONFLICT (source_message_id, source_fragment_no) DO NOTHING`,
        )
        .bind(r.talkId, r.userId, token, d.id, d.body, d.fragmentNo, r.now, d.messageId, d.slot),
    ),
    ...(r.askedSlot ? [slot('asked_count = asked_count + 1', r.askedSlot, 'asked_count < 3')] : []),
    ...(r.confirmedSlot ? [slot('confirm_used = 1', r.confirmedSlot, 'confirm_used = 0')] : []),
    ...r.closedSlots.map((key) => slot(`closed_reason = 'limit'`, key, 'closed_reason IS NULL')),
    ...(r.fallbackDay
      ? [
          db
            .prepare(
              `UPDATE ai_usage_total SET fallback_count = fallback_count + 1
               WHERE day_kst = ?4 AND ${wrote}`,
            )
            .bind(r.talkId, r.userId, token, r.fallbackDay),
        ]
      : []),
  ])
  return marked.meta.changes === 1
}

// 시작 묶음이 0줄이었을 때 이유를 알리는 데만 쓴다. 막는 것은 startTurn의 조건이다
export const consentVersionOf = (db: D1Database, userId: string) =>
  db
    .prepare('SELECT ai_consent_version FROM users WHERE id = ?')
    .bind(userId)
    .first<string>('ai_consent_version')

// 넘기기 묶음(스펙 39, 02 5-2 K1~K5). 첫 문장이 이긴 요청만 뒤 문장을 쓴다(DC-37).
import type { SlotKey } from '../catalog/types'
import type { Sealed } from '../crypto/textCrypto'
import type { TurnKind } from '../turnPolicy/types'

export type Skip = {
  talkId: string
  userId: string
  seenVersion: number
  cutoff: number
  now: number
  slot: SlotKey // 닫을 칸
  from: number // 넘긴 이야기가 시작하는 말의 순서
  consecutiveQuestions: number
  askedSlot: SlotKey | null // 물은 횟수를 +1 할 칸
  notice: {
    id: string
    kind: TurnKind
    targetSlot: SlotKey | null
    body: Sealed<'talk_messages.body_enc'>
  }
}

// 묶음 표시에 "어느 판에서 어느 칸을 넘겼고 물음은 어느 줄인가"를 적는다.
// 같은 요청이 또 오면 이것으로 알아보고 칸을 하나 더 닫지 않는다(AC-39.5)
const tokenOf = (seenVersion: number, slot: string, noticeId: string) =>
  `skip:${seenVersion}:${slot}:${noticeId}`

export async function skippedAt(db: D1Database, talkId: string, userId: string, version: number) {
  const token = await db
    .prepare('SELECT batch_token FROM talks WHERE id = ? AND user_id = ?')
    .bind(talkId, userId)
    .first<string | null>('batch_token')
  const [name, seen, slot, noticeId] = token?.split(':') ?? []
  return name === 'skip' && seen === String(version) ? { slot: slot as SlotKey, noticeId } : null
}

export async function writeSkip(db: D1Database, s: Skip): Promise<boolean> {
  const { notice } = s
  const token = tokenOf(s.seenVersion, s.slot, notice.id)
  const wrote = 'EXISTS (SELECT 1 FROM talks WHERE id = ?1 AND user_id = ?2 AND batch_token = ?3)'
  const write = (sql: string, ...rest: unknown[]) =>
    db.prepare(`${sql} AND ${wrote}`).bind(s.talkId, s.userId, token, ...rest)
  const [marked] = await db.batch([
    db
      .prepare(
        // pending_reply_to를 비워야 늦은 AI 답이 0줄이 되고(finishTurn) 학생이 바로 새 말을 보낸다
        `UPDATE talks
         SET pending_reply_to = NULL, version = version + 1, batch_token = ?3,
             consecutive_questions = ?4, how_to_say_turns_left = 0
         WHERE id = ?1 AND user_id = ?2 AND version = ?5
           AND coalesce(last_student_message_at, created_at) >= ?6`,
      )
      .bind(s.talkId, s.userId, token, s.consecutiveQuestions, s.seenVersion, s.cutoff),
    write(
      `UPDATE talk_slot_states SET closed_reason = 'skipped'
       WHERE talk_id = ?1 AND user_id = ?2 AND slot_key = ?4 AND closed_reason IS NULL`,
      s.slot,
    ),
    // 그 말에서 나온 초안은 어느 칸에 담겼든 함께 빠진다(BR-605). 글은 남는다
    write(
      `UPDATE slot_drafts SET excluded_reason = 'skipped'
       WHERE user_id = ?2 AND excluded_reason IS NULL
         AND source_message_id IN (SELECT id FROM talk_messages
                                   WHERE talk_id = ?1 AND user_id = ?2 AND position >= ?4)`,
      s.from,
    ),
    write(
      `UPDATE talk_messages SET excluded_reason = 'skipped'
       WHERE talk_id = ?1 AND user_id = ?2 AND position >= ?4 AND excluded_reason IS NULL`,
      s.from,
    ),
    write(
      `INSERT INTO talk_messages (id, talk_id, user_id, position, role, ai_kind, turn_kind,
                                  target_slot_key, body_enc, created_at)
       SELECT ?4, ?1, ?2,
              (SELECT coalesce(max(position), -1) + 1 FROM talk_messages WHERE talk_id = ?1),
              'ai', 'notice', ?5, ?6, ?7, ?8
       WHERE 1`,
      notice.id,
      notice.kind,
      notice.targetSlot,
      notice.body,
      s.now,
    ),
    ...(s.askedSlot
      ? [
          write(
            `UPDATE talk_slot_states SET asked_count = asked_count + 1
             WHERE talk_id = ?1 AND user_id = ?2 AND slot_key = ?4 AND asked_count < 3`,
            s.askedSlot,
          ),
        ]
      : []),
  ])
  return marked.meta.changes === 1
}

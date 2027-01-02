// 칸 초안 옮기기·빼기의 두 묶음(스펙 40). 조건에 맞는 줄이 없는 UPDATE는 오류가 아니어서(DC-37)
// "고른 것이 모두 내 것인가"를 묶음의 문장마다 다시 본다.
import type { Sealed } from '../crypto/textCrypto'

const MINE = 'user_id = ?1 AND question_code = ?2 AND scene_id IS NULL'
const IS_ALIVE = 'coalesce(last_student_message_at, created_at) >= '

type Owner = { userId: string; code: string; cutoff: number }

const versionQuery = (db: D1Database, { userId, code, cutoff }: Owner) =>
  db
    .prepare(`SELECT version FROM talks WHERE ${MINE} AND ${IS_ALIVE} ?3`)
    .bind(userId, code, cutoff)

// 이 문항의 쉬는 대화가 시작한 판. 옮길 칸은 그 판의 칸이어야 화면에 보인다(BR-410)
export const talkQuestionVersion = (db: D1Database, { userId, code, cutoff }: Owner) =>
  db
    .prepare(`SELECT question_version FROM talks WHERE ${MINE} AND ${IS_ALIVE} ?3`)
    .bind(userId, code, cutoff)
    .first<number>('question_version')

// 칸 키만 바꾼다. 잠근 글은 줄 번호에 묶여 있어 그대로 열린다(BR-513).
// 이미 그 칸이면 0줄이라 같은 요청이 두 번 와도 version이 한 번만 오른다
export async function moveDraft(
  db: D1Database,
  owner: Owner,
  draftId: string,
  slot: string,
): Promise<{ found: boolean; talkVersion: number | null }> {
  const { userId, code, cutoff } = owner
  const [, , drafts, talks] = (await db.batch([
    db
      .prepare(
        `UPDATE talks SET version = version + 1
         WHERE ${MINE} AND ${IS_ALIVE} ?5
           AND EXISTS (SELECT 1 FROM slot_drafts WHERE id = ?3 AND ${MINE} AND slot_key <> ?4)`,
      )
      .bind(userId, code, draftId, slot, cutoff),
    db
      .prepare(
        // 오른쪽 식은 바뀌기 전 값을 읽는다: 첫 칸은 처음 옮길 때 한 번만 적힌다
        `UPDATE slot_drafts
         SET slot_key = ?4, first_slot_key = coalesce(first_slot_key, slot_key),
             position = (SELECT coalesce(max(position), -1) + 1 FROM slot_drafts
                         WHERE ${MINE} AND slot_key = ?4)
         WHERE id = ?3 AND ${MINE} AND slot_key <> ?4`,
      )
      .bind(userId, code, draftId, slot),
    db.prepare(`SELECT id FROM slot_drafts WHERE id = ?3 AND ${MINE}`).bind(userId, code, draftId),
    versionQuery(db, owner),
  ])) as [D1Result, D1Result, D1Result<{ id: string }>, D1Result<{ version: number }>]
  return { found: drafts.results.length === 1, talkVersion: talks.results[0]?.version ?? null }
}

// 첫마디 인용을 떼려고 읽는 것: 고른 초안의 글과 쉬는 대화의 첫마디
export async function loadQuote(db: D1Database, owner: Owner, draftIds: readonly string[]) {
  const { userId, code, cutoff } = owner
  const [drafts, lines] = (await db.batch([
    db
      .prepare(
        `SELECT id, body_enc FROM slot_drafts
         WHERE ${MINE} AND id IN (SELECT value FROM json_each(?3))`,
      )
      .bind(userId, code, JSON.stringify(draftIds)),
    db
      .prepare(
        `SELECT id, body_enc FROM talk_messages
         WHERE user_id = ?1 AND role = 'ai' AND turn_kind = 'resume'
           AND talk_id IN (SELECT id FROM talks WHERE ${MINE} AND ${IS_ALIVE} ?3)`,
      )
      .bind(userId, code, cutoff),
  ])) as [D1Result<Locked>, D1Result<Locked>]
  return { drafts: drafts.results, line: lines.results[0] ?? null }
}
type Locked = { id: string; body_enc: string }

export type NewLine = { id: string; body: Sealed<'talk_messages.body_enc'> }

// 고른 초안을 지우고, 그 한마디에서 나온 것은 모두 AI 재료에서 뺀다(BR-606).
// 고른 것 중 하나라도 내 것이 아니면 모든 문장이 0줄이다(I6). 지웠으면 true
export async function removeDrafts(
  db: D1Database,
  owner: Owner,
  draftIds: readonly string[], // 겹치는 번호 없이
  line: NewLine | null, // 인용을 뗀 첫마디
): Promise<{ removed: boolean; left: number; talkVersion: number | null }> {
  const { userId, code, cutoff } = owner
  const ids = JSON.stringify(draftIds)
  const picked = `FROM slot_drafts WHERE ${MINE} AND id IN (SELECT value FROM json_each(?3))`
  const allMine = `(SELECT count(*) ${picked}) = ?4`
  const sources = `(SELECT source_message_id ${picked} AND source_message_id IS NOT NULL)`
  const aliveTalk = `(SELECT id FROM talks WHERE ${MINE} AND ${IS_ALIVE} ?5)`
  const bind = (sql: string, ...more: unknown[]) =>
    db.prepare(sql).bind(userId, code, ids, draftIds.length, ...more)

  // 지우기가 맨 뒤다: 앞 문장들이 고른 초안에서 원래 한마디를 찾는다
  const results = await db.batch([
    bind(
      `UPDATE talks SET version = version + 1 WHERE ${MINE} AND ${IS_ALIVE} ?5 AND ${allMine}`,
      cutoff,
    ),
    bind(
      `UPDATE talk_messages SET excluded_reason = 'removed'
       WHERE user_id = ?1 AND id IN ${sources} AND talk_id IN ${aliveTalk} AND ${allMine}`,
      cutoff,
    ),
    // 옆 조각: 학생이 남긴 글이라 지우지 않는다. 대화가 지워지면 출처가 비어 위의 표시를 못 찾으므로
    // 초안에도 적어 둔다
    bind(
      `UPDATE slot_drafts SET excluded_reason = 'removed'
       WHERE ${MINE} AND excluded_reason IS NULL AND source_message_id IN ${sources} AND ${allMine}`,
    ),
    ...(line
      ? [
          bind(
            `UPDATE talk_messages SET body_enc = ?6
             WHERE id = ?7 AND user_id = ?1 AND turn_kind = 'resume' AND talk_id IN ${aliveTalk}
               AND ${allMine}`,
            cutoff,
            line.body,
            line.id,
          ),
        ]
      : []),
    bind(`DELETE ${picked} AND ${allMine} RETURNING id`),
    db.prepare(`SELECT count(*) AS n FROM slot_drafts WHERE ${MINE}`).bind(userId, code),
    versionQuery(db, owner),
  ])
  const [gone, left, talks] = results.slice(-3) as [
    D1Result<{ id: string }>,
    D1Result<{ n: number }>,
    D1Result<{ version: number }>,
  ]
  return {
    removed: gone.results.length > 0,
    left: left.results[0].n,
    talkVersion: talks.results[0]?.version ?? null,
  }
}

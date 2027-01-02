// 7일이 지난 대화를 지우는 SQL — 대화를 지우는 네 곳(I2, D-044) 중 하나다.
// 대화 열기(#122)와 매시 청소(#129)가 같은 조건을 쓰도록 여기 둔다.

// 끝난 대화: 기준 시각(마지막 학생 말, 없으면 만든 때)이 cutoffFor(now)보다 앞이다(BR-509).
// 두 곳이 어긋나면 화면에는 살아 있는 대화를 청소가 지운다
const ENDED = `coalesce(last_student_message_at, created_at) < ?`

// 이 학생의 이 문항에서 끝난 대화만. 살아 있으면 0줄이라, 다른 탭이 방금 연 새 대화는 지우지 못한다.
// 말·칸 상태는 CASCADE로 함께 지워지고 칸 초안은 남는다(출처만 NULL)
export function deleteExpiredTalk(db: D1Database, userId: string, code: string, cutoff: number) {
  return db
    .prepare(
      `DELETE FROM talks
       WHERE user_id = ? AND question_code = ? AND scene_id IS NULL AND ${ENDED}`,
    )
    .bind(userId, code, cutoff)
}

// 모든 학생의 끝난 대화를 오래된 것부터 limit개(B-01). 종류는 가리지 않는다 — 면접 연습·장면도 같은 7일이다.
// 먼저 읽고 번호로 지우면 그 사이 학생이 연 대화를 건드린다 → 고르기와 지우기가 한 문장이다.
// RETURNING: meta.changes에는 이어 지워진 줄이 섞일 수 있어 지운 대화 수를 줄로 센다
export function deleteExpiredTalks(db: D1Database, cutoff: number, limit: number) {
  return db
    .prepare(
      `DELETE FROM talks WHERE id IN (
         SELECT id FROM talks WHERE ${ENDED}
         ORDER BY coalesce(last_student_message_at, created_at) LIMIT ?)
       RETURNING id`,
    )
    .bind(cutoff, limit)
}

// 대화를 지운 묶음의 끝에 붙인다(DC-34): SET NULL은 출처만 비우고 조각 번호를 남긴다.
// 대상을 고르지 않는다 — 빠뜨린 줄이 있어도 다음 묶음이 함께 고친다
export function clearDeadFragments(db: D1Database) {
  return db.prepare(
    `UPDATE slot_drafts SET source_fragment_no = NULL
     WHERE source_message_id IS NULL AND source_fragment_no IS NOT NULL`,
  )
}

// 대화가 없는 밑그림 장면(한 줄이 아직 없음)을 대화와 같은 묶음에서 지운다(D-071).
// 남기면 점 목록에도 없고 학생이 열 길도 없는 줄이 쌓인다. 학생이 쓴 글이 하나라도 붙어 있으면 남긴다(큰일 2).
// 장면과 대화를 따로 만들면 그 사이 여기 걸린다 → 장면 시작은 한 묶음이어야 한다(#145)
// only: 학생이 누른 지우기는 그 장면 하나만 본다(스펙 39). 없으면 모든 학생의 것(매시 청소)
export function clearEmptyScenes(db: D1Database, only?: { userId: string; sceneId: string }) {
  const statement = db.prepare(
    `DELETE FROM graph_scenes
     WHERE line_enc IS NULL AND name_enc IS NULL AND memo_enc IS NULL
       AND NOT EXISTS (SELECT 1 FROM talks t WHERE t.scene_id = graph_scenes.id)
       AND NOT EXISTS (SELECT 1 FROM slot_drafts d WHERE d.scene_id = graph_scenes.id)
       ${only ? 'AND id = ? AND user_id = ?' : ''}`,
  )
  return only ? statement.bind(only.sceneId, only.userId) : statement
}

// 끝난 시각이 endedBy 이전인 세션(B-02): 끊은 때·총시간 한도·유휴 한도 중 가장 이른 때가 끝난 시각이다.
// findActiveSession이 이미 막는 줄만 지우므로 로그인은 달라지지 않는다
export function deleteEndedSessions(db: D1Database, endedBy: number, idleMs: number) {
  return db
    .prepare(
      `DELETE FROM login_sessions
       WHERE min(coalesce(revoked_at, expires_at), expires_at, last_used_at + ?) <= ?`,
    )
    .bind(idleMs, endedBy)
}

// 끝났는데 아직 남은 대화 수(스펙 34 AC-34.5). 지우는 조건과 같은 상수를 써야 청소가 놓친 것만 잡힌다
export async function countExpiredTalks(db: D1Database, cutoff: number) {
  const n = await db
    .prepare(`SELECT count(*) AS n FROM talks WHERE ${ENDED}`)
    .bind(cutoff)
    .first<number>('n')
  return n ?? 0
}

// AI 호출 수의 보관 기간(#152). 학생별 수는 누가 언제 썼는지가 남는 자료라 더 짧다.
// 날짜가 'YYYY-MM-DD' 글자라 글자 비교가 곧 날짜 비교다
export const deleteUsageBefore = (db: D1Database, day: string) =>
  db.prepare(`DELETE FROM ai_usage WHERE day_kst < ?`).bind(day)
export const deleteTotalsBefore = (db: D1Database, day: string) =>
  db.prepare(`DELETE FROM ai_usage_total WHERE day_kst < ?`).bind(day)

// 성공 시각. 줄이 없어도 0줄 UPDATE로 조용히 지나가지 않게 넣거나 고친다
export function beat(db: D1Database, job: 'cleanup' | 'daily', at: number, count: number | null) {
  return db
    .prepare(
      `INSERT INTO ops_heartbeat (job, last_at, last_count) VALUES (?, ?, ?)
       ON CONFLICT (job) DO UPDATE SET last_at = excluded.last_at, last_count = excluded.last_count`,
    )
    .bind(job, at, count)
}

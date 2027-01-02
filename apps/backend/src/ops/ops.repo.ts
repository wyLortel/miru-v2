// 운영 점검이 읽고 쓰는 줄. 모두 수와 시각뿐이다 — 학생 번호·글 칸은 SELECT 하지 않는다(BR-514)
const DAY_MS = 86_400_000

type Beat = { last_at: number | null; last_count: number | null }

export const readBeat = (db: D1Database, job: 'cleanup' | 'ai_auth_error') =>
  db.prepare('SELECT last_at, last_count FROM ops_heartbeat WHERE job = ?').bind(job).first<Beat>()

export const readAiTotal = (db: D1Database, day: string) =>
  db
    .prepare(
      `SELECT count AS calls, fail_count AS fail, fallback_count AS fallback
       FROM ai_usage_total WHERE day_kst = ?`,
    )
    .bind(day)
    .first<{ calls: number; fail: number; fallback: number }>()

// OpenAI가 열쇠를 거절한 시각과 수. 종류마다 한 줄이라 24시간 창을 그대로 셀 수 없다 →
// 하루 넘게 쉬지 않고 이어진 거절의 수를 둔다(스펙 34 정한 것 3)
export async function recordAuthError(db: D1Database, now: number) {
  await db
    .prepare(
      `INSERT INTO ops_heartbeat (job, last_at, last_count) VALUES ('ai_auth_error', ?1, 1)
       ON CONFLICT (job) DO UPDATE SET
         last_count = CASE WHEN last_at > ?2 THEN coalesce(last_count, 0) + 1 ELSE 1 END,
         last_at = excluded.last_at`,
    )
    .bind(now, now - DAY_MS)
    .run()
}

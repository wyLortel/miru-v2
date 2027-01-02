// 운영 점검이 읽고 쓰는 줄. 모두 고정 코드·수·시각뿐이다 — 학생 번호·글 칸은 SELECT 하지 않는다(BR-514)
import { dayKst } from '../shared/clock'

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const KST_OFFSET_MS = 9 * HOUR_MS

export const readCleanupAt = (db: D1Database) =>
  db.prepare(`SELECT last_at FROM ops_heartbeat WHERE job = 'cleanup'`).first<number>('last_at')

export const readAiTotal = (db: D1Database, day: string) =>
  db
    .prepare(
      `SELECT count AS calls, fail_count AS fail, fallback_count AS fallback
       FROM ai_usage_total WHERE day_kst = ?`,
    )
    .bind(day)
    .first<{ calls: number; fail: number; fallback: number }>()

// 오류 수는 daily_counts에 시간마다 한 줄로 센다: 이름 'err_h09_uncaught'.
// 이 표는 새 숫자를 줄로 더하라고 만든 표라 마이그레이션이 필요 없다(0003 주석). 시간을 이름에 넣어야 "지난 24시간"을 낼 수 있다
const PREFIX = 'err_h'
const NAME_AT = PREFIX.length + 4 // 'err_h' + '09' + '_' 다음 글자(SQL은 1부터 센다)
const hourKst = (now: number) => new Date(now + KST_OFFSET_MS).toISOString().slice(11, 13)

export const addError = (db: D1Database, code: string, now: number) =>
  db
    .prepare(
      `INSERT INTO daily_counts (day_kst, name, n) VALUES (?, ?, 1)
       ON CONFLICT (day_kst, name) DO UPDATE SET n = n + 1`,
    )
    .bind(dayKst(now), `${PREFIX}${hourKst(now)}_${code.toLowerCase()}`)
    .run()

// 어제 같은 시각의 칸부터 지금까지. 아침 점검은 09:00보다 늦게 도는 날이 있어 늦어도 어제 09시 칸부터 더한다 —
// 조금 겹쳐 세는 쪽이, 두 점검 사이의 오류를 아무 묶음에도 안 넣는 쪽보다 낫다
const CHECK_HOUR = '09'
export async function readErrors24h(db: D1Database, now: number) {
  const from = now - DAY_MS
  const sameHour = hourKst(from)
  const { results } = await db
    .prepare(
      `SELECT upper(substr(name, ?1)) AS code, sum(n) AS n FROM daily_counts
       WHERE name GLOB '${PREFIX}[0-9][0-9]_*'
         AND (day_kst > ?2 OR (day_kst = ?2 AND substr(name, ?1 - 3, 2) >= ?3))
       GROUP BY code ORDER BY code`,
    )
    .bind(NAME_AT, dayKst(from), sameHour < CHECK_HOUR ? sameHour : CHECK_HOUR)
    .all<{ code: string; n: number }>()
  return Object.fromEntries(results.map((r) => [r.code, r.n]))
}

export const deleteErrorsBefore = (db: D1Database, day: string) =>
  db.prepare(`DELETE FROM daily_counts WHERE day_kst < ? AND name GLOB '${PREFIX}*'`).bind(day)

// 이 코드의 알림을 지금 보낼 차례인가. 조건을 SQL 안에 두어 동시에 난 오류 중 하나만 통과한다
export async function claimAlert(db: D1Database, code: string, now: number, gapMs: number) {
  const { meta } = await db
    .prepare(
      `INSERT INTO ops_heartbeat (job, last_at) VALUES (?1, ?2)
       ON CONFLICT (job) DO UPDATE SET last_at = excluded.last_at WHERE last_at <= ?3`,
    )
    .bind(`alert_${code.toLowerCase()}`, now, now - gapMs)
    .run()
  return meta.changes === 1
}

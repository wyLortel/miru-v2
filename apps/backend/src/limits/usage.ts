import { dayKst } from '../shared/clock'
import type { LimitHit } from './reopen'

// 호출 한도(I12, D-026). 숫자는 추정이라 첫 달 청구서로 다시 정한다(DC-27 10)
export const LIMITS = { studentDay: 50, totalDay: 300, totalMonth: 8000 } as const

// 부르기 전에 한 자리를 잡는다. null = 잡았음, 아니면 닿은 한도.
// 읽고 나서 쓰면 마지막 한 자리를 여러 요청이 함께 통과한다 → 조건을 SQL 안에 두고 바뀐 줄 수로 판정한다.
// 세 문장은 D1 묶음 하나(= 한 트랜잭션)라, 중간에 끊겨 전체 수만 늘어난 채 남지 않는다
export async function reserveAiCall(
  db: D1Database,
  userId: string,
  now: number,
): Promise<LimitHit | null> {
  const day = dayKst(now)
  const month = day.slice(0, 7)
  const token = crypto.randomUUID() // 뒤 문장이 "앞 문장이 이번에 통과했나"를 알아보는 표시(DC-37)

  const [total, student] = await db.batch([
    // ① 전체 +1. 오늘 첫 줄(INSERT)도 월 한도를 본다
    db
      .prepare(
        `INSERT INTO ai_usage_total (day_kst, count, batch_token)
         SELECT ?1, 1, ?2
         WHERE (SELECT COALESCE(SUM(count), 0) FROM ai_usage_total
                WHERE day_kst BETWEEN ?3 AND ?4) < ?5
         ON CONFLICT (day_kst) DO UPDATE SET count = count + 1, batch_token = excluded.batch_token
         WHERE count < ?6`,
      )
      .bind(day, token, `${month}-01`, `${month}-31`, LIMITS.totalMonth, LIMITS.totalDay),
    // ② ①이 통과했을 때만 학생 +1
    db
      .prepare(
        `INSERT INTO ai_usage (user_id, day_kst, count, batch_token)
         SELECT ?1, ?2, 1, ?3
         WHERE EXISTS (SELECT 1 FROM ai_usage_total WHERE day_kst = ?2 AND batch_token = ?3)
         ON CONFLICT (user_id, day_kst)
         DO UPDATE SET count = count + 1, batch_token = excluded.batch_token
         WHERE count < ?4`,
      )
      .bind(userId, day, token, LIMITS.studentDay),
    // ③ 학생에서 막혔으면 ①을 되돌린다 — 한 학생이 막힌 채 계속 눌러 모두의 한도를 쓰지 않게
    db
      .prepare(
        `UPDATE ai_usage_total SET count = count - 1
         WHERE day_kst = ?1 AND batch_token = ?2
           AND NOT EXISTS (SELECT 1 FROM ai_usage
                           WHERE user_id = ?3 AND day_kst = ?1 AND batch_token = ?2)`,
      )
      .bind(day, token, userId),
  ])
  if (student.meta.changes === 1) return null
  if (total.meta.changes === 1) return 'student_day'
  // 전체에서 막힘: 이미 정해진 뒤에 안내용으로만 읽는다(통과 판정에는 쓰지 않는다)
  // 둘 다 닿았으면 월 한도다 — 내일 오라고 하면 내일도 막힌다
  const used = await db
    .prepare('SELECT SUM(count) AS n FROM ai_usage_total WHERE day_kst BETWEEN ? AND ?')
    .bind(`${month}-01`, `${month}-31`)
    .first<number>('n')
  return (used ?? 0) >= LIMITS.totalMonth ? 'total_month' : 'total_day'
}

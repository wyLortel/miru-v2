import { dayKst } from '../shared/clock'

// 어느 한도에 닿았나 — 다시 쓸 수 있는 때가 내일인지 다음 달인지 달라진다(D-075)
export type LimitHit = 'student_day' | 'total_day' | 'total_month'

// 한도가 풀리는 한국 날짜 'YYYY-MM-DD'(스펙 32 AC-32.3)
export function openAgainDay(hit: LimitHit, now: number): string {
  const [year, month, day] = dayKst(now).split('-').map(Number)
  // 달·해가 넘어가는 계산은 Date.UTC가 한다(month는 0부터라 그대로 쓰면 다음 달이다)
  const next = hit === 'total_month' ? Date.UTC(year, month, 1) : Date.UTC(year, month - 1, day + 1)
  return new Date(next).toISOString().slice(0, 10)
}

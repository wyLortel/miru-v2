// 예약 작업 두 개의 일(스펙 24). 시각은 부르는 쪽이 하나로 넘긴다(BR-522).
import { sessionLimits } from '../auth/session'
import { deleteErrorsBefore } from '../ops/ops.repo'
import { dayKst } from '../shared/clock'
import {
  beat,
  clearDeadFragments,
  clearEmptyScenes,
  deleteEndedSessions,
  deleteExpiredTalks,
  deleteTotalsBefore,
  deleteUsageBefore,
} from './cleanup.repo'
import { cutoffFor } from './expiry'

const TALKS_PER_RUN = 50
const DAY_MS = 86_400_000
const KEEP_ENDED_SESSIONS_MS = 7 * DAY_MS

// B-01. 세 문장이 한 묶음이라 중간에 실패하면 대화도 그대로 남고 다음 회차가 다시 한다.
// 성공 시각은 묶음이 끝난 뒤에 쓴다: 이것만 실패하면 "멈춘 것처럼" 보일 뿐, 거꾸로(지우지 못했는데 성공)는 없다.
// 열쇠는 보지 않는다 — 열쇠가 고장 나도 "7일 뒤 지운다"는 약속은 지킨다
export async function cleanupExpiredTalks(db: D1Database, now: number, limit = TALKS_PER_RUN) {
  const [deleted] = await db.batch([
    deleteExpiredTalks(db, cutoffFor(now), limit),
    clearEmptyScenes(db),
    clearDeadFragments(db),
  ])
  await beat(db, 'cleanup', now, deleted.results.length).run()
}

const monthStart = (day: string) => `${day.slice(0, 7)}-01`

// B-02: 끝난 세션 줄과 지난 호출 수(스펙 34 AC-34.17·18)
export async function cleanupDaily(env: Env, now: number) {
  const idleMs = sessionLimits(env).idleSeconds * 1000
  const thisMonth = monthStart(dayKst(now))
  const lastMonth = monthStart(dayKst(Date.parse(thisMonth) - DAY_MS))
  await env.DB.batch([
    deleteEndedSessions(env.DB, now - KEEP_ENDED_SESSIONS_MS, idleMs),
    deleteUsageBefore(env.DB, thisMonth),
    deleteTotalsBefore(env.DB, lastMonth),
    deleteErrorsBefore(env.DB, lastMonth),
    beat(env.DB, 'daily', now, null),
  ])
}

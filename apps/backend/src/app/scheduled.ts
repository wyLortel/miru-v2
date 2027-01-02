import { cleanupEndedSessions, cleanupExpiredTalks } from '../cleanup/cleanup'
import { CLEANUP_CRON, DAILY_CRON } from '../cleanup/crons'
import { log } from '../logging/log'
import { readNow } from '../shared/clock'
import { safeErrorName } from './safe-errors'

// Cron 진입점. 요청이 아니라 app.onError·accessLog를 지나지 않으므로 여기서 따로 감싼다(모듈9 L-4).
// 오류를 밖으로 내면 플랫폼이 메시지째 기록한다 → 고정 코드만 남기고 삼킨다.
// 실패는 ops_heartbeat의 시각이 멈춘 것으로 드러난다(cleanup은 #152가 알리고, daily는 주 1회 사람이 본다)
export async function scheduled(controller: ScheduledController, env: Env) {
  const started = readNow()
  const now = controller.scheduledTime
  let job = 'unknown'
  let result = 'OK'
  let errorName: string | undefined
  try {
    if (controller.cron === CLEANUP_CRON) {
      job = 'cleanup'
      await cleanupExpiredTalks(env.DB, now)
    } else if (controller.cron === DAILY_CRON) {
      job = 'daily'
      await cleanupEndedSessions(env, now)
    } else result = 'UNKNOWN_CRON'
  } catch (err) {
    result = 'UNCAUGHT'
    errorName = safeErrorName(err)
  }
  log({
    route: `CRON /${job}`,
    result,
    ms: Math.max(0, readNow() - started),
    error_name: errorName,
  })
}

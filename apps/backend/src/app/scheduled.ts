import { cleanupDaily, cleanupExpiredTalks } from '../cleanup/cleanup'
import { CLEANUP_CRON, DAILY_CRON } from '../cleanup/crons'
import { log } from '../logging/log'
import { countError } from '../ops/report-error'
import { readNow } from '../shared/clock'
import { safeErrorName } from './safe-errors'

// Cron 진입점. 요청이 아니라 app.onError·accessLog를 지나지 않으므로 여기서 따로 감싼다(모듈9 L-4).
// 오류를 밖으로 내면 플랫폼이 메시지째 기록한다 → 고정 코드만 남기고 삼킨다.
// 실패는 아침 묶음의 건수와 ops_heartbeat의 멈춘 시각으로 드러난다(스펙 34)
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
      await cleanupDaily(env, now)
    } else result = 'UNKNOWN_CRON'
  } catch (err) {
    result = 'UNCAUGHT'
    errorName = safeErrorName(err)
    // 바로 알리지 않는다: 다음 회차가 다시 하고, 계속 실패하면 아침 점검이 안다(스펙 34)
    await countError(env.DB, `CRON_${job.toUpperCase()}`, now)
  }
  log({
    route: `CRON /${job}`,
    result,
    ms: Math.max(0, readNow() - started),
    error_name: errorName,
  })
}

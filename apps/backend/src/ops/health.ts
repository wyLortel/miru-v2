import { countExpiredTalks } from '../cleanup/cleanup.repo'
import { cutoffFor } from '../cleanup/expiry'
import { KeyError, sealKeyFor } from '../crypto/canary'
import { aiCallsEnabled } from '../settings/settings'
import { dayKst } from '../shared/clock'
import { readAiTotal, readCleanupAt, readErrors24h } from './ops.repo'

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS

// 학생이 글을 쓸 때와 같은 길로 확인한다 — 여기서 true면 쓰기도 된다
async function canaryOk(env: Env) {
  try {
    await sealKeyFor(env, env.DB)
    return true
  } catch (err) {
    if (err instanceof KeyError) return false
    throw err // DB 고장을 열쇠 고장으로 알리지 않는다
  }
}

// API-26. 숫자만 모은다. 좋고 나쁨은 점검 쪽(scripts/ops/health-check.mjs)이 정한다
export async function opsHealth(env: Env, now: number) {
  const db = env.DB
  const [cleanupAt, expired, canary, errors, enabled, ai] = await Promise.all([
    readCleanupAt(db),
    // 청소는 매시라 1시간까지는 밀린 것이 아니다
    countExpiredTalks(db, cutoffFor(now - HOUR_MS)),
    canaryOk(env),
    readErrors24h(db, now),
    aiCallsEnabled(db),
    readAiTotal(db, dayKst(now - DAY_MS)),
  ])
  return {
    cleanup_age_min: cleanupAt == null ? null : Math.max(0, Math.floor((now - cleanupAt) / 60_000)),
    expired_talks: expired,
    canary_ok: canary,
    ai_auth_errors_24h: errors.AI_AUTH_ERROR ?? 0,
    ai_enabled: enabled ? 1 : 0,
    ai_yesterday: ai ?? { calls: 0, fail: 0, fallback: 0 },
    errors_24h: errors,
  }
}

import { Hono } from 'hono'
import type { AppEnv } from '../app/app-env'
import { errorResponse } from '../shared/errors'
import { safeEqual } from '../shared/ids'

// API-26 운영 점검 — 이 이슈(#105)는 자리만. 숫자(청소·열쇠·AI)는 운영 이슈에서
// 학생 세션이 아니라 전용 토큰으로만 연다(GitHub Actions가 Workers 주소를 직접 부름)
export const ops = new Hono<AppEnv>()

ops.get('/health', (c) => {
  // 비밀값(wrangler secret). 없으면 늘 401
  const expected = (c.env as Env & { OPS_HEALTH_TOKEN?: string }).OPS_HEALTH_TOKEN
  const sent = c.req.header('x-ops-token')
  if (!expected || !sent || !safeEqual(sent, expected)) return errorResponse(c, 'UNAUTHORIZED')
  return c.json({ status: 'ok' })
})

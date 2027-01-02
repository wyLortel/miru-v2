import { Hono } from 'hono'
import type { AppEnv } from '../app/app-env'
import { opsHealth } from '../ops/health'
import { errorResponse } from '../shared/errors'
import { safeEqual } from '../shared/ids'

// API-26 운영 점검(스펙 34). 학생 세션이 아니라 전용 토큰으로만 연다(GitHub Actions가 Workers 주소를 직접 부름)
export const ops = new Hono<AppEnv>()

ops.get('/health', async (c) => {
  // 비밀값(Cloudflare 대시보드에서 우영이 넣음). 없으면 늘 401
  const expected = (c.env as Env & { OPS_HEALTH_TOKEN?: string }).OPS_HEALTH_TOKEN
  const sent = c.req.header('x-ops-token')
  if (!expected || !sent || !safeEqual(sent, expected)) return errorResponse(c, 'UNAUTHORIZED')
  return c.json(await opsHealth(c.env, c.get('now')))
})

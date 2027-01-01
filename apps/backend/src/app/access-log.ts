import type { Context } from 'hono'
import { createMiddleware } from 'hono/factory'
import { matchedRoutes } from 'hono/route'
import { log } from '../logging/log'
import type { AppEnv } from './app-env'

// 등록된 경로 틀(예 'POST /api/v2/auth/logout'). 실제 주소는 쓰지 않는다(BR-514 ③)
// 미들웨어(ALL)만 맞았으면 목록 밖 경로 → 'NOT_FOUND'
function routeTemplate(c: Context) {
  const route = matchedRoutes(c)
    .filter((r) => r.method !== 'ALL')
    .at(-1)
  return route ? `${route.method} ${route.path}` : 'NOT_FOUND'
}

// 요청마다 기록 한 줄, 허락 키만(5-5). 오류 응답도 여기를 지난다(onError는 안쪽에서 처리됨)
export const accessLog = createMiddleware<AppEnv>(async (c, next) => {
  await next()
  log({
    request_id: c.get('requestId'),
    route: routeTemplate(c),
    status: c.res.status,
    result: c.get('result') ?? (c.res.status < 400 ? 'OK' : undefined),
    ms: Math.max(0, Date.now() - c.get('now')),
    error_name: c.get('errorName'),
  })
})

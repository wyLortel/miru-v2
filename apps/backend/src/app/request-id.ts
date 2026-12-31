import { createMiddleware } from 'hono/factory'
import { readNow } from '../shared/clock'
import { newRequestId } from '../shared/ids'
import type { AppEnv } from './app-env'

// 맨 바깥: 요청 번호와 시각을 c에 두고, 모든 응답(오류 포함)에 번호를 붙인다(5-1 1·3번)
export const requestId = createMiddleware<AppEnv>(async (c, next) => {
  const id = newRequestId()
  c.set('requestId', id)
  c.set('now', readNow())
  await next()
  c.res.headers.set('X-Request-Id', id)
})

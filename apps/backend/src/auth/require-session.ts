import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { createDb } from '../db'
import { findActiveSession, sessionCookieName } from './session'

// 로그인이 필요한 경로가 함께 쓰는 환경 타입
// userId는 쿠키가 아니라 서버가 세션에서 확인한 값만 넣음
export type AuthEnv = {
  Bindings: Env
  Variables: { userId: string; sessionId: string }
}

// 개인 응답은 브라우저나 중간 서버가 저장하지 않게
export function noStore(c: Context) {
  c.header('Cache-Control', 'no-store')
}

// 공통 인증 함수: 쿠키 없음·위조·만료·취소면 모두 같은 401
export const requireSession = createMiddleware<AuthEnv>(async (c, next) => {
  noStore(c)

  const token = getCookie(c, sessionCookieName(c.env.APP_ENV))
  const session = token ? await findActiveSession(createDb(c.env.DB), token) : undefined
  if (!session) {
    return c.json({ error: 'unauthorized' }, 401)
  }

  c.set('userId', session.userId)
  c.set('sessionId', session.id)
  await next()
})

// 남의 자료와 없는 자료에 똑같이 돌려줄 응답 → 자료가 있는지조차 알리지 않음
export function ownedNotFound(c: Context) {
  noStore(c)
  return c.json({ error: 'not_found' }, 404)
}

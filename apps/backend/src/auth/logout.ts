import { Hono } from 'hono'
import { getCookie } from 'hono/cookie'
import { createDb } from '../db'
import { hasValidCsrf, isAllowedOrigin, noStore } from './require-session'
import { clearSessionCookie, revokeSession, sessionCookieName } from './session'

export const logout = new Hono<{ Bindings: Env }>()

// 현재 기기의 세션만 취소하고 쿠키 삭제 (다른 기기 접속은 유지)
// 이미 만료된 세션도 로그아웃은 할 수 있어야 하므로 requireSession 대신 직접 확인
logout.post('/', async (c) => {
  noStore(c)

  const token = getCookie(c, sessionCookieName(c.env.APP_ENV))
  if (!token) {
    return c.json({ error: 'unauthorized' }, 401)
  }

  // 다른 사이트가 몰래 로그아웃시키지 못하게 출처와 위조 방지 값 확인
  if (!isAllowedOrigin(c) || !(await hasValidCsrf(c, token))) {
    return c.json({ error: 'forbidden' }, 403)
  }

  await revokeSession(createDb(c.env.DB), token)
  clearSessionCookie(c)
  return c.body(null, 204)
})

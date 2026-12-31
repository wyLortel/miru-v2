import { Hono } from 'hono'
import { getCookie } from 'hono/cookie'
import type { AppEnv } from '../app/app-env'
import { createDb } from '../db'
import { errorResponse, noStore } from '../shared/errors'
import { hasValidCsrf, isAllowedOrigin, unauthorized } from './require-session'
import { clearSessionCookie, revokeSession, sessionCookieName } from './session'

export const logout = new Hono<AppEnv>()

// 현재 기기의 세션만 취소하고 쿠키 삭제 (다른 기기 접속은 유지)
// 이미 만료된 세션도 로그아웃은 할 수 있어야 하므로 requireSession 대신 직접 확인
// Origin(403)·JSON(415)은 바깥 originCheck가 먼저 본다(BR-110 순서)
logout.post('/', async (c) => {
  noStore(c)

  const token = getCookie(c, sessionCookieName(c.env.APP_ENV))
  if (!token) return unauthorized(c, false)

  // 다른 사이트가 몰래 로그아웃시키지 못하게 출처와 위조 방지 값 확인
  if (!isAllowedOrigin(c) || !(await hasValidCsrf(c, token))) {
    return errorResponse(c, 'FORBIDDEN')
  }

  await revokeSession(createDb(c.env.DB), token)
  clearSessionCookie(c)
  return c.body(null, 204)
})

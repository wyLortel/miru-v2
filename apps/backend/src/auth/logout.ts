import { Hono } from 'hono'
import { getCookie } from 'hono/cookie'
import type { AppEnv } from '../app/app-env'
import { createDb } from '../db'
import { errorResponse, noStore } from '../shared/errors'
import { hasValidCsrf, isAllowedOrigin, unauthorized } from './require-session'
import { clearSessionCookie, revokeSession, sessionCookieName } from './session'
import { clearSignupCookie, hasSignupCookie } from './signup'

export const logout = new Hono<AppEnv>()

// 현재 기기의 세션만 취소하고 쿠키 삭제 (다른 기기 접속은 유지)
// 이미 만료된 세션도 로그아웃은 할 수 있어야 하므로 requireSession 대신 직접 확인
// Origin(403)·JSON(415)은 바깥 originCheck가 먼저 본다(BR-110 순서)
logout.post('/', async (c) => {
  noStore(c)

  const token = getCookie(c, sessionCookieName(c.env.APP_ENV))
  const hadSignup = hasSignupCookie(c)
  // 가입 대기 쿠키도 지운다(D-074 ④): SC-03 [동의하지 않고 나가기]는 세션 없이 이 쿠키만 있다.
  // 지우기만 하니 위조 방지 값이 없어도 된다(남이 시켜도 잃는 것은 10분짜리 가입 대기뿐, Origin은 바깥에서 봄)
  if (hadSignup) clearSignupCookie(c)
  if (!token) return hadSignup ? c.body(null, 204) : unauthorized(c, false)

  // 다른 사이트가 몰래 로그아웃시키지 못하게 출처와 위조 방지 값 확인
  if (!isAllowedOrigin(c) || !(await hasValidCsrf(c, token))) {
    return errorResponse(c, 'FORBIDDEN')
  }

  await revokeSession(createDb(c.env.DB), token)
  clearSessionCookie(c)
  return c.body(null, 204)
})

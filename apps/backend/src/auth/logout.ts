import { Hono } from 'hono'
import { getCookie } from 'hono/cookie'
import { createDb } from '../db'
import { errorResponse, noStore } from '../shared/errors'
import {
  clearSiteData,
  hasValidCsrf,
  isAllowedOrigin,
  requireCsrf,
  requireSession,
  unauthorized,
  type AuthEnv,
} from './require-session'
import { clearSessionCookie, revokeAllSessions, revokeSession, sessionCookieName } from './session'
import { clearSignupCookie, hasSignupCookie } from './signup'

// /api/v2/auth 아래: API-03 /logout, API-04 /logout-all (스펙 11, 원본 경로로 옮김 — 2027-01-01 우영)
export const logout = new Hono<AuthEnv>()

// API-03: 현재 기기의 세션만 취소하고 쿠키 삭제 (다른 기기 접속은 유지)
// 이미 만료된 세션도 로그아웃은 할 수 있어야 하므로 requireSession 대신 직접 확인
// Origin(403)·JSON(415)은 바깥 originCheck가 먼저 본다(BR-110 순서)
logout.post('/logout', async (c) => {
  noStore(c)

  const token = getCookie(c, sessionCookieName(c.env.APP_ENV))
  const hadSignup = hasSignupCookie(c)
  // 가입 대기 쿠키도 지운다(D-074 ④): SC-03 [동의하지 않고 나가기]는 세션 없이 이 쿠키만 있다.
  // 지우기만 하니 위조 방지 값이 없어도 된다(남이 시켜도 잃는 것은 10분짜리 가입 대기뿐, Origin은 바깥에서 봄)
  if (hadSignup) clearSignupCookie(c)
  if (!token) {
    if (!hadSignup) return unauthorized(c, false)
    clearSiteData(c)
    return c.body(null, 204)
  }

  // 다른 사이트가 몰래 로그아웃시키지 못하게 출처와 위조 방지 값 확인
  if (!isAllowedOrigin(c) || !(await hasValidCsrf(c, token))) {
    return errorResponse(c, 'FORBIDDEN')
  }

  await revokeSession(createDb(c.env.DB), token)
  clearSessionCookie(c)
  // 204에도 브라우저가 이 사이트의 캐시·쿠키·저장소를 지우게 한다(API-03 응답 칸, 모듈2 S3 — 공용 PC)
  clearSiteData(c)
  return c.body(null, 204)
})

// API-04: 내 모든 기기 세션 끊기(SC-13 [모든 기기에서 로그아웃], D-039-4). 이 기기도 끊긴다.
// 살아 있는 세션이 있어야 한다(requireSession → 끝났으면 401). 쓰기라 출처·위조 방지 값(BR-110):
// 남이 시키면 학생이 모든 곳에서 튕긴다. 로그아웃은 "다음 인증부터 막는다"까지만 약속한다(스펙 11 정한 것 3)
logout.post('/logout-all', requireSession, requireCsrf, async (c) => {
  await revokeAllSessions(createDb(c.env.DB), c.get('userId'))
  clearSessionCookie(c)
  clearSiteData(c)
  return c.body(null, 204)
})

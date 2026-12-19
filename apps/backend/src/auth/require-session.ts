import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { createDb } from '../db'
import { csrfTokenFor, findActiveSession, sessionCookieName } from './session'

// 로그인이 필요한 경로가 함께 쓰는 환경 타입
// userId는 쿠키가 아니라 서버가 세션에서 확인한 값만 넣음
export type AuthEnv = {
  Bindings: Env
  Variables: { userId: string; sessionId: string; sessionToken: string }
}

// 개인 응답은 브라우저나 중간 서버가 저장하지 않게
export function noStore(c: Context) {
  c.header('Cache-Control', 'no-store')
}

// 공통 인증 함수: 쿠키 없음·위조·만료·취소면 모두 같은 401
export const requireSession = createMiddleware<AuthEnv>(async (c, next) => {
  noStore(c)

  const token = getCookie(c, sessionCookieName(c.env.APP_ENV))
  const session = token ? await findActiveSession(createDb(c.env.DB), c.env, token) : undefined
  if (!session) {
    return c.json({ error: 'unauthorized' }, 401)
  }

  c.set('userId', session.userId)
  c.set('sessionId', session.id)
  c.set('sessionToken', token!)
  await next()
})

export const CSRF_HEADER = 'x-csrf-token'

// 쓰기 요청을 허용한 화면 주소에서 보냈는지 (환경별 ALLOWED_ORIGINS)
export function isAllowedOrigin(c: Context) {
  const origin = c.req.header('origin')
  if (!origin) return false
  const env: Env = c.env
  const allowed = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
  return allowed.includes(origin)
}

// 두 문자열을 걸리는 시간 차이 없이 비교
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// 위조 방지 값이 이 세션 것인지
export async function hasValidCsrf(c: Context, sessionToken: string) {
  const sent = c.req.header(CSRF_HEADER)
  return !!sent && safeEqual(sent, await csrfTokenFor(sessionToken))
}

// 저장·수정·삭제 경로에 requireSession 다음으로 붙임: 출처 + 위조 방지 값 확인
export const requireCsrf = createMiddleware<AuthEnv>(async (c, next) => {
  if (!isAllowedOrigin(c) || !(await hasValidCsrf(c, c.get('sessionToken')))) {
    noStore(c)
    return c.json({ error: 'forbidden' }, 403)
  }
  await next()
})

// 남의 자료와 없는 자료에 똑같이 돌려줄 응답 → 자료가 있는지조차 알리지 않음
export function ownedNotFound(c: Context) {
  noStore(c)
  return c.json({ error: 'not_found' }, 404)
}

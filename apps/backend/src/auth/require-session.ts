import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import type { AppVariables } from '../app/app-env'
import { isAllowedOrigin } from '../app/origin-check'
import { createDb } from '../db'
import { errorResponse, noStore, notFound } from '../shared/errors'
import { safeEqual } from '../shared/ids'
import { clearSessionCookie, csrfTokenFor, findActiveSession, sessionCookieName } from './session'

// 로그인이 필요한 경로가 함께 쓰는 환경 타입
// userId는 쿠키가 아니라 서버가 세션에서 확인한 값만 넣음
export type AuthEnv = {
  Bindings: Env
  Variables: AppVariables & { userId: string; sessionId: string; sessionToken: string }
}

// 기존 이름 유지(시험·기능이 함께 씀) — 남의 것과 없는 것은 같은 404(I6)
export { noStore, notFound as ownedNotFound, isAllowedOrigin }

// 브라우저가 이 사이트의 캐시·쿠키·저장소를 지우게 한다(공용 PC, 모듈2 S3). 로그아웃 204·401이 함께 쓴다
export function clearSiteData(c: Context) {
  c.header('Clear-Site-Data', '"cache", "cookies", "storage"')
}

// 401: 세션 쿠키를 가져온 요청이면 쿠키를 지우고 이 사이트의 캐시·저장소도 지우게 한다
// (공용 PC에서 끝난 세션의 흔적이 남지 않게, 01_API_목록 5-1 6번·C-07)
export function unauthorized<E extends { Bindings: Env }>(
  c: Context<E>,
  hadSessionCookie: boolean,
) {
  if (hadSessionCookie) {
    clearSessionCookie(c)
    clearSiteData(c)
  }
  return errorResponse(c, 'UNAUTHORIZED')
}

// 공통 인증 함수: 쿠키 없음·위조·만료·취소면 모두 같은 401
// 쓰기 요청은 이보다 바깥의 originCheck(403·415)를 먼저 지난다(BR-110 순서)
export const requireSession = createMiddleware<AuthEnv>(async (c, next) => {
  noStore(c)

  const token = getCookie(c, sessionCookieName(c.env.APP_ENV))
  const session = token ? await findActiveSession(createDb(c.env.DB), c.env, token) : undefined
  if (!session) return unauthorized(c, token !== undefined)

  c.set('userId', session.userId)
  c.set('sessionId', session.id)
  c.set('sessionToken', token!)
  await next()
})

export const CSRF_HEADER = 'x-csrf-token'

// 위조 방지 값이 이 세션 것인지
export async function hasValidCsrf(c: Context, sessionToken: string) {
  const sent = c.req.header(CSRF_HEADER)
  return !!sent && safeEqual(sent, await csrfTokenFor(sessionToken))
}

// 저장·수정·삭제 경로에 requireSession 다음으로 붙임: 출처 + 위조 방지 값 확인
// 출처는 originCheck가 이미 봤지만, createApp 밖에서 쓰여도 빠지지 않게 한 번 더 본다
export const requireCsrf = createMiddleware<AuthEnv>(async (c, next) => {
  if (!isAllowedOrigin(c) || !(await hasValidCsrf(c, c.get('sessionToken')))) {
    return errorResponse(c, 'FORBIDDEN')
  }
  await next()
})

import type { Context } from 'hono'
import { createMiddleware } from 'hono/factory'
import { errorResponse } from '../shared/errors'
import type { AppEnv } from './app-env'

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

// 쓰기 요청을 허용한 화면 주소에서 보냈는지 — 글자 그대로 같아야 한다(환경별 ALLOWED_ORIGINS)
export function isAllowedOrigin(c: Context) {
  const origin = c.req.header('origin')
  if (!origin) return false
  const env: Env = c.env
  return (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
    .includes(origin)
}

function isJson(c: Context) {
  const type = c.req.header('content-type') ?? ''
  return type.split(';')[0].trim().toLowerCase() === 'application/json'
}

// 쓰기 검사 순서의 앞 두 칸: 403(Origin) → 415(JSON)(BR-110).
// 라우트보다 바깥이라 여기서 걸리면 세션·DB를 읽지 않는다.
// 본문 없는 쓰기(로그아웃·탈퇴)도 JSON 헤더를 요구한다(2026-12-28 우영 결정) — 화면의 요청 도우미가 늘 붙인다
export const originCheck = createMiddleware<AppEnv>(async (c, next) => {
  if (WRITE_METHODS.has(c.req.method)) {
    if (!isAllowedOrigin(c)) return errorResponse(c, 'FORBIDDEN')
    if (!isJson(c)) return errorResponse(c, 'UNSUPPORTED_MEDIA_TYPE')
  }
  await next()
})

import { and, eq, gt, isNull } from 'drizzle-orm'
import type { Context } from 'hono'
import { setCookie } from 'hono/cookie'
import { createDb } from '../db'
import { loginSessions } from '../db/schema'

// 로그인 세션 유지 기간 (7일)
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7

// HTTPS에서는 __Host- 접두사로 Secure + Path=/ + Domain 없음을 브라우저가 강제
// 로컬 http 개발에서는 Secure 쿠키를 못 쓰므로 접두사 없이 사용
export function sessionCookieName(appEnv: string) {
  return appEnv === 'development' ? 'miru_session' : '__Host-miru_session'
}

// 브라우저에 줄 세션 번호: 32바이트 무작위 값을 base64url로
function generateSessionToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

// 서버에는 원본 대신 SHA-256 해시(hex)만 저장 → DB가 새도 쿠키를 만들 수 없음
export async function hashSessionToken(token: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// 로그인 성공 때마다 새 세션을 만들고 원본 번호를 돌려줌 (기기별 접속 구분)
export async function createLoginSession(db: ReturnType<typeof createDb>, userId: string) {
  const token = generateSessionToken()
  const now = new Date()

  await db.insert(loginSessions).values({
    userId,
    tokenHash: await hashSessionToken(token),
    expiresAt: new Date(now.getTime() + SESSION_TTL_SECONDS * 1000),
    createdAt: now,
  })

  return token
}

// 세션 번호만 담은 보호된 쿠키 발급 (학생 글, 이메일은 넣지 않음)
export function setSessionCookie(c: Context<{ Bindings: Env }>, token: string) {
  const isDev = c.env.APP_ENV === 'development'

  setCookie(c, sessionCookieName(c.env.APP_ENV), token, {
    path: '/',
    httpOnly: true,
    secure: !isDev,
    sameSite: 'Lax',
    maxAge: SESSION_TTL_SECONDS,
  })
}

// 쿠키의 세션 번호로 유효한 세션을 찾음: 해시 일치 + 취소 안 됨 + 만료 전
export async function findActiveSession(db: ReturnType<typeof createDb>, token: string) {
  return db
    .select({ id: loginSessions.id, userId: loginSessions.userId })
    .from(loginSessions)
    .where(
      and(
        eq(loginSessions.tokenHash, await hashSessionToken(token)),
        isNull(loginSessions.revokedAt),
        gt(loginSessions.expiresAt, new Date()),
      ),
    )
    .get()
}

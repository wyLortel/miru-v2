import { and, eq, gt, isNull } from 'drizzle-orm'
import type { Context } from 'hono'
import { deleteCookie, setCookie } from 'hono/cookie'
import { createDb } from '../db'
import { loginSessions } from '../db/schema'

type Db = ReturnType<typeof createDb>

// 세션 한도 기본값 (제품 기준은 운영 준비 때 결정 → wrangler vars로 바꿈)
const DEFAULT_IDLE_SECONDS = 60 * 60 * 2 // 마지막 사용 후 2시간
const DEFAULT_ABSOLUTE_SECONDS = 60 * 60 * 24 * 7 // 로그인 후 총 7일

function positiveInt(value: string | undefined, fallback: number) {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : fallback
}

// 환경별 세션 한도 (초)
export function sessionLimits(env: Env) {
  return {
    idleSeconds: positiveInt(env.SESSION_IDLE_SECONDS, DEFAULT_IDLE_SECONDS),
    absoluteSeconds: positiveInt(env.SESSION_ABSOLUTE_SECONDS, DEFAULT_ABSOLUTE_SECONDS),
  }
}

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

// 새 세션 한 줄의 값(원본 번호는 쿠키로만, DB에는 해시). 가입 동의 묶음(API-06)도 이 값을 쓴다
export async function newLoginSession(env: Env, now: number) {
  const token = generateSessionToken()
  return {
    token,
    id: crypto.randomUUID(),
    tokenHash: await hashSessionToken(token),
    // 로그인 후 총시간 한도
    expiresAt: now + sessionLimits(env).absoluteSeconds * 1000,
  }
}

// 로그인 성공 때마다 새 세션을 만들고 원본 번호를 돌려줌 (기기별 접속 구분)
export async function createLoginSession(db: Db, env: Env, userId: string) {
  const now = Date.now()
  const session = await newLoginSession(env, now)

  await db.insert(loginSessions).values({
    id: session.id,
    userId,
    tokenHash: session.tokenHash,
    expiresAt: new Date(session.expiresAt),
    createdAt: new Date(now),
    lastUsedAt: new Date(now),
  })

  return session.token
}

// 세션 번호만 담은 보호된 쿠키 발급 (학생 글, 이메일은 넣지 않음)
// E: 요청마다 다른 값(Variables)이 더 있는 환경도 받게
export function setSessionCookie<E extends { Bindings: Env }>(c: Context<E>, token: string) {
  const isDev = c.env.APP_ENV === 'development'

  setCookie(c, sessionCookieName(c.env.APP_ENV), token, {
    path: '/',
    httpOnly: true,
    secure: !isDev,
    sameSite: 'Lax',
    // Max-Age·Expires 없음: 브라우저를 닫으면 사라지는 세션 쿠키(D-041, 공용 PC).
    // 유휴 2시간·절대 7일은 DB 만료(findActiveSession)가 본다
  })
}

// 로그아웃: 브라우저 쿠키 삭제 (서버 세션 취소는 revokeSession)
export function clearSessionCookie<E extends { Bindings: Env }>(c: Context<E>) {
  deleteCookie(c, sessionCookieName(c.env.APP_ENV), {
    path: '/',
    secure: c.env.APP_ENV !== 'development',
  })
}

// 쿠키의 세션 번호로 유효한 세션을 찾음
// 해시 일치 + 취소 안 됨 + 총시간 한도 전 + 마지막 사용 후 한도 전
// 통과하면 마지막 사용 시각을 지금으로 갱신
export async function findActiveSession(db: Db, env: Env, token: string) {
  const now = new Date()
  const idleCutoff = new Date(now.getTime() - sessionLimits(env).idleSeconds * 1000)

  const session = await db
    .select({ id: loginSessions.id, userId: loginSessions.userId })
    .from(loginSessions)
    .where(
      and(
        eq(loginSessions.tokenHash, await hashSessionToken(token)),
        isNull(loginSessions.revokedAt),
        gt(loginSessions.expiresAt, now),
        gt(loginSessions.lastUsedAt, idleCutoff),
      ),
    )
    .get()

  if (session) {
    await db.update(loginSessions).set({ lastUsedAt: now }).where(eq(loginSessions.id, session.id))
  }
  return session
}

// 이 세션만 취소 (같은 계정의 다른 기기 세션은 그대로)
export async function revokeSession(db: Db, token: string) {
  await db
    .update(loginSessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(loginSessions.tokenHash, await hashSessionToken(token)),
        isNull(loginSessions.revokedAt),
      ),
    )
}

// 이 학생의 모든 기기 세션을 취소 (API-04 모든 기기 로그아웃, D-039-4)
// 줄을 지우지 않고 끊은 시각만 찍는다(DC-04, revokeSession과 같은 방법). 남의 세션은 user_id 조건으로 못 건드린다
export async function revokeAllSessions(db: Db, userId: string) {
  await db
    .update(loginSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(loginSessions.userId, userId), isNull(loginSessions.revokedAt)))
}

// 위조 방지 값: 세션 번호에서 만든 값이라 세션마다 다르고, 쿠키를 못 읽는 다른 사이트는 알 수 없음
// DB에 저장하는 tokenHash와 겹치지 않게 앞에 구분 문자열을 붙여 해시
export async function csrfTokenFor(sessionToken: string) {
  return hashSessionToken(`miru-csrf:${sessionToken}`)
}

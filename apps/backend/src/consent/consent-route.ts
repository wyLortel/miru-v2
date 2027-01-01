import { Hono } from 'hono'
import { getCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { z } from 'zod'
import type { AppVariables } from '../app/app-env'
import { validateJson } from '../app/validate'
import { hasValidCsrf, isAllowedOrigin, unauthorized } from '../auth/require-session'
import {
  findActiveSession,
  newLoginSession,
  sessionCookieName,
  setSessionCookie,
} from '../auth/session'
import { clearSignupCookie, hasSignupCookie, readSignupCookie } from '../auth/signup'
import { createDb } from '../db'
import { errorResponse, noStore } from '../shared/errors'
import { CONSENT_VERSION } from './consent'

// 누가 동의하나: 이미 있는 학생(세션) 또는 동의 전의 처음 온 학생(가입 대기 쿠키)
type Actor = { kind: 'session'; userId: string } | { kind: 'signup'; googleSub: string }

type ConsentEnv = {
  Bindings: Env
  Variables: AppVariables & { actor: Actor; input: { version: string } }
}

// 끄기(false)는 없다 — 철회 = 탈퇴(D-074-2). 받는 칸은 판 하나, 모르는 칸은 422(BR-105)
const consentBody = z.object({ version: z.string().max(40) }).strict()

// 검사 순서(BR-110): 403 Origin → 415 JSON(바깥 originCheck) → 401 → 403 위조 방지 → 422 본문
// 세션이 있으면 세션이 먼저다. 세션 없는 가입 대기에는 위조 방지 값을 줄 수 없어
// Origin 글자 일치 + JSON 헤더 + SameSite=Strict 쿠키로 막는다(스펙 04 "정하지 않은 것")
const identify = createMiddleware<ConsentEnv>(async (c, next) => {
  noStore(c)
  const token = getCookie(c, sessionCookieName(c.env.APP_ENV))
  const session = token ? await findActiveSession(createDb(c.env.DB), c.env, token) : undefined
  // Google 번호는 서명을 확인한 쿠키에서만 꺼낸다 — 본문의 어떤 칸도 계정을 정하지 못한다(AC-2.3)
  const googleSub = await readSignupCookie(c, c.get('now'))

  // 살아 있는 세션과 가입 대기가 함께 오면 누가 누르는지 알 수 없다 → 어느 쪽도 믿지 않는다(닫힌 쪽, AC-2.9).
  // 콜백이 처음 온 계정에 남은 세션을 지우므로(AC-1.5) 보통은 생기지 않는다
  if (session && googleSub) {
    clearSignupCookie(c)
    return unauthorized(c, true)
  }

  if (session) {
    if (!isAllowedOrigin(c) || !(await hasValidCsrf(c, token!))) {
      return errorResponse(c, 'FORBIDDEN')
    }
    c.set('actor', { kind: 'session', userId: session.userId })
    return next()
  }

  if (googleSub) {
    c.set('actor', { kind: 'signup', googleSub })
    return next()
  }
  if (hasSignupCookie(c)) clearSignupCookie(c) // 10분 지났거나 서명이 틀린 쿠키
  return unauthorized(c, token !== undefined)
})

export const consentRoute = new Hono<ConsentEnv>()

consentRoute.put('/', identify, validateJson(consentBody), async (c) => {
  const { version } = c.get('input')
  // 화면이 본 동의서가 지금 판일 때만 받는다 — 옛 화면에서 누른 동의로 새 판을 채우지 않게
  if (version !== CONSENT_VERSION) {
    return errorResponse(c, 'INVALID_INPUT', [{ field: 'version', rule: 'not_current' }])
  }

  const actor = c.get('actor')
  const now = c.get('now')

  if (actor.kind === 'session') {
    // 새 판 동의: 판·시각만 고친다. 같은 판이면 아무것도 바꾸지 않는다(멱등, API-06)
    await c.env.DB.prepare(
      'UPDATE users SET ai_consent_version = ?, ai_consent_at = ? WHERE id = ? AND ai_consent_version IS NOT ?',
    )
      .bind(CONSENT_VERSION, now, actor.userId, CONSENT_VERSION)
      .run()
    return c.json({ consent: 'current' })
  }

  // 가입 동의: 학생 줄 + 세션을 한 묶음으로(D1 batch = 한 트랜잭션, 둘 다 생기거나 둘 다 없음).
  // 세션 줄은 학생 번호를 같은 묶음 안에서 google_sub로 찾는다 — 두 번 왕복하면 사이에서 실패할 때
  // 세션 없는 학생 줄이 남는다. 두 탭이 동시에 보내도 google_sub UNIQUE라 학생 줄은 하나(AC-2.5)
  const session = await newLoginSession(c.env, now)
  const [, sessionInsert] = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO users (id, google_sub, ai_consent_version, ai_consent_at, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(google_sub) DO UPDATE SET
         ai_consent_version = excluded.ai_consent_version,
         ai_consent_at = excluded.ai_consent_at
       WHERE users.ai_consent_version IS NOT excluded.ai_consent_version`,
    ).bind(crypto.randomUUID(), actor.googleSub, CONSENT_VERSION, now, now),
    c.env.DB.prepare(
      `INSERT INTO login_sessions (id, user_id, token_hash, expires_at, created_at, last_used_at)
       SELECT ?, id, ?, ?, ?, ? FROM users WHERE google_sub = ?`,
    ).bind(session.id, session.tokenHash, session.expiresAt, now, now, actor.googleSub),
  ])
  // 세션 줄이 정확히 하나 생겼을 때만 쿠키를 준다 — 앞 SQL이 바뀌어 0줄이 되면 조용히 빈 쿠키를 주지 않게
  if (sessionInsert.meta.changes !== 1) throw new Error('signup session not created')

  setSessionCookie(c, session.token)
  clearSignupCookie(c)
  c.set('result', 'SIGNUP_DONE')
  return c.json({ consent: 'current' })
})

import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  type CryptoKey,
  type JWTVerifyGetKey,
} from 'jose'
import { createGoogleAuth, type GoogleAuthDeps } from '../src/auth/google'
import { createLoginSession, hashSessionToken } from '../src/auth/session'
import { createDb } from '../src/db'
import { loginSessions, users } from '../src/db/schema'
import { TESTER_EMAIL, createStudent, sessionRow } from './helpers'

const START = '/api/v2/auth/google'
const CALLBACK = '/api/v2/auth/google/callback'
const SESSION_COOKIE = '__Host-miru_session'
const KEY_ID = 'test-key'

// 가짜 Google: 테스트용 키로 서명한 id_token을 돌려줌
let googleKey: CryptoKey
let otherKey: CryptoKey // 서명 위조 시험용 (Google 키가 아님)
let jwks: JWTVerifyGetKey

beforeAll(async () => {
  const pair = await generateKeyPair('RS256')
  googleKey = pair.privateKey
  otherKey = (await generateKeyPair('RS256')).privateKey
  const publicJwk = { ...(await exportJWK(pair.publicKey)), kid: KEY_ID, alg: 'RS256' }
  jwks = createLocalJWKSet({ keys: [publicJwk] })
})

type Claims = {
  sub?: string
  iss?: string
  aud?: string
  nonce?: string
  exp?: number
}

// 기본값은 정상 토큰, overrides로 한 항목씩 틀리게 만듦
async function signIdToken(claims: Claims, key: CryptoKey = googleKey) {
  const now = Math.floor(Date.now() / 1000)
  const full = {
    iss: 'https://accounts.google.com',
    aud: env.GOOGLE_CLIENT_ID,
    exp: now + 3600,
    ...claims,
  }
  // 허용 목록(스펙 07)에 든 합성 이메일 — 없으면 콜백이 not_invited로 돌려보낸다
  const jwt = new SignJWT({
    ...(full.nonce !== undefined && { nonce: full.nonce }),
    email: TESTER_EMAIL,
    email_verified: true,
  })
    .setProtectedHeader({ alg: 'RS256', kid: KEY_ID })
    .setIssuer(full.iss)
    .setAudience(full.aud)
    .setIssuedAt(now - 10)
    .setExpirationTime(full.exp)
  if (full.sub) jwt.setSubject(full.sub)
  return jwt.sign(key)
}

// 가짜 Google을 끼운 테스트용 앱
function buildApp(makeIdToken: (nonce: string) => Promise<string>) {
  const exchangeCode = vi.fn<GoogleAuthDeps['exchangeCode']>()
  let currentNonce = ''
  exchangeCode.mockImplementation(() => makeIdToken(currentNonce))
  const api = new Hono<{ Bindings: Env }>().basePath('/api/v2')
  api.route('/auth', createGoogleAuth({ exchangeCode, jwks }))
  return {
    app: api,
    exchangeCode,
    setNonce: (n: string) => (currentNonce = n),
  }
}

function cookieValue(res: Response, name: string) {
  const raw = res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))
  if (!raw) return undefined
  return decodeURIComponent(raw.split(';')[0].split('=').slice(1).join('='))
}

// 로그인 시작 → Google에 보낸 state/nonce와 브라우저 쿠키를 돌려줌
async function startLogin(app: Hono<{ Bindings: Env }>) {
  const res = await app.request(START, {}, env)
  const params = new URL(res.headers.get('location')!).searchParams
  const cookie = ['google_oauth_state', 'google_code_verifier', 'google_oauth_nonce']
    .map((n) => `${n}=${encodeURIComponent(cookieValue(res, n)!)}`)
    .join('; ')
  return { state: params.get('state')!, nonce: params.get('nonce')!, cookie }
}

function callback(app: Hono<{ Bindings: Env }>, query: string, cookie?: string) {
  return app.request(`${CALLBACK}?${query}`, { headers: cookie ? { cookie } : {} }, env)
}

// 전체 흐름: 시작 → Google 복귀
// 처음 온 계정은 동의해야 학생 줄이 생긴다(D-074, signup-consent.test.ts) → 로그인 시험은 이미 있는 계정으로
async function loginAs(sub: string) {
  if (!(await createDb(env.DB).select().from(users).where(eq(users.googleSub, sub)).get()))
    await createStudent(sub)
  return loginFresh(sub)
}

// 계정을 미리 만들지 않고 Google에서 돌아옴
async function loginFresh(sub: string) {
  const ctx = buildApp((nonce) => signIdToken({ sub, nonce }))
  const login = await startLogin(ctx.app)
  ctx.setNonce(login.nonce)
  const res = await callback(ctx.app, `code=fake-code&state=${login.state}`, login.cookie)
  return { res, ctx }
}

async function sessionsOf(sub: string) {
  const db = createDb(env.DB)
  const user = await db.select().from(users).where(eq(users.googleSub, sub)).get()
  if (!user) return { userCount: 0, sessions: [] }
  const sessions = await db.select().from(loginSessions).where(eq(loginSessions.userId, user.id))
  const userCount = (await db.select().from(users).where(eq(users.googleSub, sub))).length
  return { userCount, sessions }
}

async function totalSessions() {
  return (await createDb(env.DB).select().from(loginSessions)).length
}

describe('GET /api/v2/auth/google/callback', () => {
  it('같은 계정으로 두 번 로그인하면 사용자는 하나, 세션은 매번 새로 생긴다', async () => {
    const sub = `sub-${crypto.randomUUID()}`

    const first = await loginAs(sub)
    const second = await loginAs(sub)

    for (const { res } of [first, second]) {
      expect(res.status).toBe(302)
      expect(res.headers.get('location')).toBe('/')
    }

    const token1 = cookieValue(first.res, SESSION_COOKIE)!
    const token2 = cookieValue(second.res, SESSION_COOKIE)!
    expect(token1).toBeTruthy()
    expect(token1).not.toBe(token2)

    const { userCount, sessions } = await sessionsOf(sub)
    expect(userCount).toBe(1)
    expect(sessions).toHaveLength(2)

    // 서버에는 원본이 아닌 해시만 저장
    const hashes = sessions.map((s) => s.tokenHash).sort()
    expect(hashes).toEqual([await hashSessionToken(token1), await hashSessionToken(token2)].sort())
    expect(hashes).not.toContain(token1)
    expect(hashes).not.toContain(token2)
  })

  // 처음 온 계정(스펙 04 AC-1.5)·목록 밖 계정(스펙 07 AC-2.7)과 같은 규칙.
  // 다른 사이트가 시작시킨 로그인은 시작 때 끊지 않으므로(스펙 21 AC-2.1) 콜백이 마지막 자리다
  it('[AC-2.3] 이미 가입한 학생으로 로그인해도 이 브라우저에 남은 앞 학생 세션을 끊는다', async () => {
    const leftByA = await createLoginSession(createDb(env.DB), env, await createStudent())
    const sub = `sub-${crypto.randomUUID()}`
    await createStudent(sub)
    const { app, setNonce } = buildApp((nonce) => signIdToken({ sub, nonce }))
    const login = await startLogin(app)
    setNonce(login.nonce)

    const res = await callback(
      app,
      `code=fake-code&state=${login.state}`,
      `${login.cookie}; ${SESSION_COOKIE}=${leftByA}`,
    )

    expect(res.headers.get('location')).toBe('/')
    expect((await sessionRow(leftByA))?.revokedAt).toBeTruthy()
    // B의 새 세션은 살아 있고, 쿠키는 한 번만 준다(지우는 쿠키와 섞이지 않게)
    const token = cookieValue(res, SESSION_COOKIE)!
    expect((await sessionRow(token))?.revokedAt).toBeNull()
    const given = res.headers.getSetCookie().filter((c) => c.startsWith(`${SESSION_COOKIE}=`))
    expect(given).toHaveLength(1)
  })

  // 가입 대기 쿠키는 SameSite=Strict라 Google에서 돌아오는 요청에 실려 오지 않는다 → 여기서도 붙이지 않는다
  it('[AC-2.4] 가입 대기 쿠키가 요청에 실려 오지 않아도 이미 가입한 학생과 목록 밖 계정에는 지우는 쿠키를 준다', async () => {
    const student = await loginAs(`sub-${crypto.randomUUID()}`)
    expect(student.res.headers.get('location')).toBe('/')

    const { app, setNonce } = buildApp((nonce) =>
      signIdToken({ sub: `sub-${crypto.randomUUID()}`, nonce }),
    )
    const login = await startLogin(app)
    setNonce(login.nonce)
    const notInvited = await app.request(
      `${CALLBACK}?code=fake-code&state=${login.state}`,
      { headers: { cookie: login.cookie } },
      { ...env, TESTER_EMAIL_SHA256: '' }, // 목록이 비면 모두 목록 밖(스펙 07 AC-2.5)
    )
    expect(notInvited.headers.get('location')).toBe('/login?error=not_invited')

    for (const res of [student.res, notInvited]) {
      const cleared = res.headers.getSetCookie().find((c) => c.startsWith('__Host-miru_signup='))
      expect(cleared).toMatch(/Max-Age=0/i)
    }
  })

  it('세션 쿠키는 보호 속성을 갖고 세션 번호 외의 정보를 담지 않는다', async () => {
    const sub = `sub-${crypto.randomUUID()}`
    const { res } = await loginAs(sub)
    const raw = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`))!

    expect(raw).toMatch(/;\s*Secure/i)
    expect(raw).toMatch(/;\s*HttpOnly/i)
    expect(raw).toMatch(/;\s*SameSite=Lax/i)
    expect(raw).toMatch(/;\s*Path=\/(;|$)/i)
    expect(raw).not.toMatch(/Domain=/i)
    expect(cookieValue(res, SESSION_COOKIE)).not.toContain(sub)
  })

  it('콜백이 끝나면 일회용 로그인 쿠키를 지운다', async () => {
    const { res } = await loginAs(`sub-${crypto.randomUUID()}`)
    for (const name of ['google_oauth_state', 'google_code_verifier', 'google_oauth_nonce']) {
      const raw = res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))
      expect(raw).toMatch(/Max-Age=0/i)
    }
  })

  // 스펙 03 AC-4.1(처음 온 계정 → signup_not_ready)은 #109 가입 동의로 바뀌었다 → signup-consent.test.ts 스펙 04 AC-1.x

  it('[AC-1.5] 로그인하면 세션 시각이 epoch 밀리초로 저장된다', async () => {
    const sub = `sub-${crypto.randomUUID()}`
    await loginAs(sub)
    const user = await createDb(env.DB).select().from(users).where(eq(users.googleSub, sub)).get()
    const row = await env.DB.prepare(
      'SELECT created_at, last_used_at, expires_at FROM login_sessions WHERE user_id = ?',
    )
      .bind(user!.id)
      .first<Record<string, number>>()
    // 초 단위(10자리)면 7일이 7,000일이 된다(DC-32)
    for (const value of Object.values(row!)) expect(value).toBeGreaterThanOrEqual(1_600_000_000_000)
  })

  describe('세션을 만들지 않는 경우', () => {
    async function expectNoSession(res: Response, before: number, error: string) {
      expect(res.status).toBe(302)
      expect(res.headers.get('location')).toBe(`/login?error=${error}`)
      expect(cookieValue(res, SESSION_COOKIE)).toBeUndefined()
      expect(await totalSessions()).toBe(before)
    }

    it('학생이 계정 선택을 취소하면 Google에 코드를 제출하지 않는다', async () => {
      const ctx = buildApp((nonce) => signIdToken({ sub: 'x', nonce }))
      const login = await startLogin(ctx.app)
      const before = await totalSessions()

      const res = await callback(ctx.app, `error=access_denied&state=${login.state}`, login.cookie)

      await expectNoSession(res, before, 'google_cancelled')
      expect(ctx.exchangeCode).not.toHaveBeenCalled()
    })

    it('state가 다르면 중단한다', async () => {
      const ctx = buildApp((nonce) => signIdToken({ sub: 'x', nonce }))
      const login = await startLogin(ctx.app)
      const before = await totalSessions()

      const res = await callback(ctx.app, 'code=fake-code&state=other-state', login.cookie)

      await expectNoSession(res, before, 'google_invalid_state')
      expect(ctx.exchangeCode).not.toHaveBeenCalled()
    })

    it('이미 쓴 로그인 시도(쿠키가 지워진 상태)로 다시 돌아오면 중단한다', async () => {
      const sub = `sub-${crypto.randomUUID()}`
      const ctx = buildApp((nonce) => signIdToken({ sub, nonce }))
      const login = await startLogin(ctx.app)
      ctx.setNonce(login.nonce)
      const query = `code=fake-code&state=${login.state}`

      await callback(ctx.app, query, login.cookie)
      const before = await totalSessions()

      // 첫 콜백에서 일회용 쿠키가 지워졌으므로 브라우저는 쿠키 없이 돌아옴
      const replay = await callback(ctx.app, query)

      await expectNoSession(replay, before, 'google_invalid_state')
    })

    it('인증 코드 교환이 실패하면 중단한다', async () => {
      const ctx = buildApp(() => Promise.reject(new Error('invalid_grant')))
      const login = await startLogin(ctx.app)
      const before = await totalSessions()

      const res = await callback(ctx.app, `code=bad&state=${login.state}`, login.cookie)

      await expectNoSession(res, before, 'google_verification_failed')
    })

    const now = () => Math.floor(Date.now() / 1000)
    it.each<[string, (nonce: string) => Promise<string>]>([
      ['서명이 Google 키가 아님', (nonce) => signIdToken({ sub: 'x', nonce }, otherKey)],
      [
        '발급자(iss)가 다름',
        (nonce) => signIdToken({ sub: 'x', nonce, iss: 'https://evil.example' }),
      ],
      ['대상(aud)이 다른 앱', (nonce) => signIdToken({ sub: 'x', nonce, aud: 'other-client-id' })],
      ['만료(exp)가 지남', (nonce) => signIdToken({ sub: 'x', nonce, exp: now() - 600 })],
      ['nonce가 이번 요청과 다름', () => signIdToken({ sub: 'x', nonce: 'other-nonce' })],
      ['nonce가 없음', () => signIdToken({ sub: 'x' })],
      ['sub가 없음', (nonce) => signIdToken({ nonce })],
    ])('id_token 검증 실패: %s', async (_, makeIdToken) => {
      const ctx = buildApp(makeIdToken)
      const login = await startLogin(ctx.app)
      ctx.setNonce(login.nonce)
      const before = await totalSessions()

      const res = await callback(ctx.app, `code=fake-code&state=${login.state}`, login.cookie)

      expect(ctx.exchangeCode).toHaveBeenCalledOnce()
      await expectNoSession(res, before, 'google_verification_failed')
    })
  })
})

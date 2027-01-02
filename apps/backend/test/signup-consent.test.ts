// 가입 동의 흐름(스펙 04, D-074): 처음 온 계정은 동의해야 학생 줄이 생긴다.
// 진짜 로컬 D1에서 줄 수까지 본다(DC-22). Google 번호는 합성값만(D-048-4).
import { env } from 'cloudflare:workers'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type CryptoKey } from 'jose'
import app from '../src/index'
import { createGoogleAuth, type GoogleAuthDeps } from '../src/auth/google'
import { CONSENT_VERSION } from '../src/consent/consent'
import { loginSessions, users } from '../src/db/schema'
import {
  SESSION_COOKIE,
  TESTER_EMAIL,
  createStudent,
  db,
  loginAs,
  sessionRow,
  writeHeaders,
} from './helpers'

const SIGNUP_COOKIE = '__Host-miru_signup'
const START = '/api/v2/auth/google'
const CALLBACK = '/api/v2/auth/google/callback'
const CONSENT = '/api/v2/me/consent'
const KEY_ID = 'test-key'

let googleKey: CryptoKey
let jwks: ReturnType<typeof createLocalJWKSet>

beforeAll(async () => {
  const pair = await generateKeyPair('RS256')
  googleKey = pair.privateKey
  jwks = createLocalJWKSet({
    keys: [{ ...(await exportJWK(pair.publicKey)), kid: KEY_ID, alg: 'RS256' }],
  })
})

afterEach(() => {
  vi.useRealTimers()
})

function signIdToken(sub: string, nonce: string) {
  const now = Math.floor(Date.now() / 1000)
  // 허용 목록(스펙 07)에 든 합성 이메일 — 없으면 콜백이 not_invited로 돌려보낸다
  return new SignJWT({ nonce, email: TESTER_EMAIL, email_verified: true })
    .setProtectedHeader({ alg: 'RS256', kid: KEY_ID })
    .setIssuer('https://accounts.google.com')
    .setAudience(env.GOOGLE_CLIENT_ID)
    .setSubject(sub)
    .setIssuedAt(now - 10)
    .setExpirationTime(now + 3600)
    .sign(googleKey)
}

function setCookieOf(res: Response, name: string) {
  return res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))
}

function cookieValue(res: Response, name: string) {
  const raw = setCookieOf(res, name)
  return raw ? raw.split(';')[0].slice(name.length + 1) : undefined
}

// 가짜 Google로 로그인 시작 → 복귀. 계정을 미리 만들지 않는다
// browserCookie: 이 브라우저에 이미 있던 쿠키(공용 PC의 앞 학생 세션 등)
async function googleReturn(sub: string, bindings: Env = env, browserCookie?: string) {
  let nonce = ''
  const exchangeCode = vi.fn<GoogleAuthDeps['exchangeCode']>(() => signIdToken(sub, nonce))
  const api = new Hono<{ Bindings: Env }>().basePath('/api/v2')
  api.route('/auth', createGoogleAuth({ exchangeCode, jwks }))

  const start = await api.request(START, {}, bindings)
  const params = new URL(start.headers.get('location')!).searchParams
  nonce = params.get('nonce')!
  const cookie = ['google_oauth_state', 'google_code_verifier', 'google_oauth_nonce']
    .map((n) => `${n}=${cookieValue(start, n)}`)
    .concat(browserCookie ?? [])
    .join('; ')
  return api.request(
    `${CALLBACK}?code=fake-code&state=${params.get('state')}`,
    { headers: { cookie } },
    bindings,
  )
}

// 처음 온 계정의 가입 대기 쿠키 헤더
async function pendingSignup(sub: string) {
  const res = await googleReturn(sub)
  return `${SIGNUP_COOKIE}=${cookieValue(res, SIGNUP_COOKIE)}`
}

function putConsent(body: unknown, headers: Record<string, string>) {
  return app.request(
    CONSENT,
    { method: 'PUT', headers: { ...writeHeaders(), ...headers }, body: JSON.stringify(body) },
    env,
  )
}

async function usersWithSub(sub: string) {
  return db.select().from(users).where(eq(users.googleSub, sub))
}

async function totalCounts() {
  return {
    users: (await db.select().from(users)).length,
    sessions: (await db.select().from(loginSessions)).length,
  }
}

const newSub = () => `sub-${crypto.randomUUID()}`

describe('처음 온 계정 (API-02)', () => {
  it('[AC-1.1] 처음 온 계정은 동의 전까지 users 줄이 0개다', async () => {
    const sub = newSub()
    const before = await totalCounts()

    const res = await googleReturn(sub)

    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/consent')
    expect(setCookieOf(res, SESSION_COOKIE)).toBeUndefined()
    expect(cookieValue(res, SIGNUP_COOKIE)).toBeTruthy()
    // 이유까지: 그 계정 줄 0, 전체 학생·세션 수 그대로
    expect(await usersWithSub(sub)).toHaveLength(0)
    expect(await totalCounts()).toEqual(before)
  })

  it('[AC-1.2] 가입 대기 쿠키는 브라우저를 닫으면 사라지는 보호 쿠키이고 서명한 Google 번호만 담는다', async () => {
    const sub = newSub()
    const res = await googleReturn(sub)
    const raw = setCookieOf(res, SIGNUP_COOKIE)!

    expect(raw).toMatch(/;\s*HttpOnly/i)
    expect(raw).toMatch(/;\s*Secure/i)
    expect(raw).toMatch(/;\s*SameSite=Strict/i)
    expect(raw).toMatch(/;\s*Path=\/(;|$)/i)
    // 브라우저를 닫으면 사라진다(공용 PC). 10분은 서명한 만료 시각이 맡는다
    expect(raw).not.toMatch(/Max-Age=|Expires=/i)
    expect(raw).not.toMatch(/Domain=/i)
    // 값 = Google 번호 · 만료 시각 · 서명, 세 조각뿐
    const parts = cookieValue(res, SIGNUP_COOKIE)!.split('.')
    expect(parts).toHaveLength(3)
    expect(atob(parts[0].replace(/-/g, '+').replace(/_/g, '/'))).toBe(sub)
    expect(Number(parts[1])).toBeGreaterThan(Date.now())
    expect(Number(parts[1])).toBeLessThanOrEqual(Date.now() + 10 * 60 * 1000)
  })

  it('[AC-1.3] 가입 대기 쿠키의 Google 번호를 바꾸면 동의해도 학생 줄이 생기지 않는다', async () => {
    const mine = newSub()
    const other = newSub()
    const [, exp, sig] = (await pendingSignup(mine)).split('=')[1].split('.')
    const forged = `${btoa(other).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.${exp}.${sig}`

    const res = await putConsent(
      { version: CONSENT_VERSION },
      { cookie: `${SIGNUP_COOKIE}=${forged}` },
    )

    expect(res.status).toBe(401)
    expect(await usersWithSub(other)).toHaveLength(0)
    expect(await usersWithSub(mine)).toHaveLength(0)
  })

  it('[AC-1.4] 서명 비밀값이 없으면 처음 온 계정은 가입 대기 없이 돌려보낸다', async () => {
    const sub = newSub()

    const res = await googleReturn(sub, { ...env, SIGNUP_COOKIE_SECRET: '' })

    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/login?error=signup_not_ready')
    expect(setCookieOf(res, SIGNUP_COOKIE)).toBeUndefined()
    expect(await usersWithSub(sub)).toHaveLength(0)
  })

  it('[AC-1.5] 처음 온 계정은 이 브라우저에 남은 다른 학생의 세션을 끊고 세션 쿠키를 지운다', async () => {
    // 공용 PC: A가 로그아웃하지 않고 떠남 → B가 처음 쓰는 Google 계정으로 로그인
    const a = await loginAs(await createStudent())
    const sub = newSub()

    const res = await googleReturn(sub, env, a.cookie)

    expect(res.headers.get('location')).toBe('/consent')
    expect(setCookieOf(res, SESSION_COOKIE)).toMatch(/Max-Age=0/i)
    expect((await sessionRow(a.token))?.revokedAt).toBeTruthy()
    // A의 세션으로는 더 이상 /me도 열리지 않는다
    const me = await app.request('/api/v2/me', { headers: { cookie: a.cookie } }, env)
    expect(me.status).toBe(401)
  })
})

describe('동의 (API-06)', () => {
  it('[AC-2.1] 가입 대기 쿠키로 지금 판에 동의하면 학생 줄과 세션이 함께 생긴다', async () => {
    const sub = newSub()
    const cookie = await pendingSignup(sub)

    const res = await putConsent({ version: CONSENT_VERSION }, { cookie })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ consent: 'current' })
    const rows = await usersWithSub(sub)
    expect(rows).toHaveLength(1)
    expect(rows[0].aiConsentVersion).toBe(CONSENT_VERSION)
    expect(rows[0].aiConsentAt.getTime()).toBeGreaterThan(Date.now() - 60_000)
    // 세션 쿠키가 진짜 세션 줄과 이어지고, 가입 대기 쿠키는 지워진다
    const token = cookieValue(res, SESSION_COOKIE)!
    expect((await sessionRow(token))?.userId).toBe(rows[0].id)
    expect(setCookieOf(res, SIGNUP_COOKIE)).toMatch(/Max-Age=0/i)
    // 받은 세션으로 바로 /me가 열린다
    const me = await app.request(
      '/api/v2/me',
      { headers: { cookie: `${SESSION_COOKIE}=${token}` } },
      env,
    )
    expect(me.status).toBe(200)
  })

  it('[AC-2.2] 가입 대기 쿠키가 10분 지나면 동의해도 학생 줄이 생기지 않는다', async () => {
    const sub = newSub()
    const cookie = await pendingSignup(sub)
    const before = await totalCounts()

    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 10 * 60 * 1000 + 1)
    const res = await putConsent({ version: CONSENT_VERSION }, { cookie })

    expect(res.status).toBe(401)
    expect(await usersWithSub(sub)).toHaveLength(0)
    expect(await totalCounts()).toEqual(before)
  })

  it('[AC-2.3] 동의 요청 본문에 다른 google_sub를 넣어도 쿠키의 계정으로만 만든다', async () => {
    const mine = newSub()
    const other = newSub()
    const cookie = await pendingSignup(mine)

    const smuggled = await putConsent({ version: CONSENT_VERSION, google_sub: other }, { cookie })
    // 모르는 칸은 받지 않는다(strict) — 칸 이름과 규칙 이름만
    expect(smuggled.status).toBe(422)
    expect(await smuggled.json()).toMatchObject({
      error: { fields: [{ field: 'google_sub', rule: 'unrecognized_keys' }] },
    })
    expect(await usersWithSub(other)).toHaveLength(0)
    expect(await usersWithSub(mine)).toHaveLength(0)

    const ok = await putConsent({ version: CONSENT_VERSION }, { cookie })
    expect(ok.status).toBe(200)
    expect(await usersWithSub(mine)).toHaveLength(1)
    expect(await usersWithSub(other)).toHaveLength(0)
  })

  it('[AC-2.4] 지금 판이 아닌 version이면 422이고 학생 줄이 생기지 않는다', async () => {
    const sub = newSub()
    const cookie = await pendingSignup(sub)
    const before = await totalCounts()

    const res = await putConsent({ version: 'old-version' }, { cookie })

    expect(res.status).toBe(422)
    expect(await res.json()).toMatchObject({
      error: { fields: [{ field: 'version', rule: 'not_current' }] },
    })
    expect(await totalCounts()).toEqual(before)
  })

  it('[AC-2.5] 두 탭에서 동시에 동의해도 학생 줄은 하나다', async () => {
    const sub = newSub()
    const cookie = await pendingSignup(sub)

    const [first, second] = await Promise.all([
      putConsent({ version: CONSENT_VERSION }, { cookie }),
      putConsent({ version: CONSENT_VERSION }, { cookie }),
    ])

    expect([first.status, second.status]).toEqual([200, 200])
    const rows = await usersWithSub(sub)
    expect(rows).toHaveLength(1)
    // 탭마다 세션은 따로(기기별 접속), 주인은 같은 학생
    const sessions = await db
      .select()
      .from(loginSessions)
      .where(eq(loginSessions.userId, rows[0].id))
    expect(sessions).toHaveLength(2)
  })

  it('[AC-2.6] 세션으로 새 판에 동의하면 판과 시각만 바뀐다', async () => {
    const userId = await createStudent() // 시험 학생의 판은 'test-consent'(옛 판)
    const device = await loginAs(userId)
    const before = await totalCounts()

    const res = await putConsent({ version: CONSENT_VERSION }, writeHeaders(device))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ consent: 'current' })
    const row = await db.select().from(users).where(eq(users.id, userId)).get()
    expect(row?.aiConsentVersion).toBe(CONSENT_VERSION)
    expect(setCookieOf(res, SESSION_COOKIE)).toBeUndefined()
    expect(await totalCounts()).toEqual(before)

    // 같은 판으로 다시 보내면 시각도 그대로(멱등)
    const again = await putConsent({ version: CONSENT_VERSION }, writeHeaders(device))
    expect(again.status).toBe(200)
    const same = await db.select().from(users).where(eq(users.id, userId)).get()
    expect(same?.aiConsentAt.getTime()).toBe(row?.aiConsentAt.getTime())
  })

  it('[AC-2.7] 세션 동의에 위조 방지 값이 없으면 403이고 판이 그대로다', async () => {
    const userId = await createStudent()
    const device = await loginAs(userId)

    const res = await putConsent({ version: CONSENT_VERSION }, { cookie: device.cookie })

    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ error: { code: 'FORBIDDEN' } })
    const row = await db.select().from(users).where(eq(users.id, userId)).get()
    expect(row?.aiConsentVersion).toBe('test-consent')
  })

  it('[AC-2.8] 세션도 가입 대기 쿠키도 없으면 401이다', async () => {
    const before = await totalCounts()

    const res = await putConsent({ version: CONSENT_VERSION }, {})

    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } })
    expect(await totalCounts()).toEqual(before)
  })

  it('[AC-2.9] 세션과 가입 대기 쿠키가 함께 오면 401이고 세션 학생의 동의 판을 바꾸지 않는다', async () => {
    const userId = await createStudent()
    const device = await loginAs(userId)
    const sub = newSub()
    const signup = await pendingSignup(sub)
    const before = await totalCounts()

    const res = await putConsent(
      { version: CONSENT_VERSION },
      { ...writeHeaders(device), cookie: `${device.cookie}; ${signup}` },
    )

    expect(res.status).toBe(401)
    expect(setCookieOf(res, SIGNUP_COOKIE)).toMatch(/Max-Age=0/i)
    expect(setCookieOf(res, SESSION_COOKIE)).toMatch(/Max-Age=0/i)
    const row = await db.select().from(users).where(eq(users.id, userId)).get()
    expect(row?.aiConsentVersion).toBe('test-consent')
    expect(await usersWithSub(sub)).toHaveLength(0)
    expect(await totalCounts()).toEqual(before)
  })
})

describe('동의 상태 (API-05)', () => {
  it('[AC-3.1] 동의서 판이 바뀌면 /me가 outdated를 돌려준다', async () => {
    const device = await loginAs(await createStudent()) // 판 'test-consent' ≠ 지금 판

    const res = await app.request('/api/v2/me', { headers: { cookie: device.cookie } }, env)

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ consent: 'outdated' })
  })

  // #202: AI 검토가 빠진 2026-12-28 동의서에 동의한 학생. 그 동의로 새 범위를 보내면 안 된다(큰일 4)
  it('[AC-3.3] 동의서 판이 오르면 옛 판으로 동의한 학생은 다시 동의해야 한다', async () => {
    const PREVIOUS = '2026-12-28'
    const userId = await createStudent()
    await db.update(users).set({ aiConsentVersion: PREVIOUS }).where(eq(users.id, userId))
    const device = await loginAs(userId)
    const consentOf = async () => {
      const res = await app.request('/api/v2/me', { headers: { cookie: device.cookie } }, env)
      return ((await res.json()) as { consent: string }).consent
    }
    const recordOf = async () => {
      const row = await db.select().from(users).where(eq(users.id, userId)).get()
      return { version: row?.aiConsentVersion, at: row?.aiConsentAt.getTime() }
    }
    const before = await recordOf()

    expect(await consentOf()).toBe('outdated')

    // 옛 동의서를 띄워 둔 탭에서 누른 동의는 새 판 동의가 아니다
    const stale = await putConsent({ version: PREVIOUS }, writeHeaders(device))
    expect(stale.status).toBe(422)
    expect(await stale.json()).toMatchObject({
      error: { fields: [{ field: 'version', rule: 'not_current' }] },
    })
    expect(await recordOf()).toEqual(before) // 판도 동의 시각도 그대로
    expect(await consentOf()).toBe('outdated')

    const agreed = await putConsent({ version: CONSENT_VERSION }, writeHeaders(device))
    expect(agreed.status).toBe(200)
    expect((await recordOf()).version).toBe(CONSENT_VERSION)
    expect(await consentOf()).toBe('current')
  })

  it('[AC-3.2] 지금 판이면 /me가 current를 돌려주고 학생 번호를 담지 않는다', async () => {
    const sub = newSub()
    const signup = await putConsent(
      { version: CONSENT_VERSION },
      { cookie: await pendingSignup(sub) },
    )
    const token = cookieValue(signup, SESSION_COOKIE)!
    const [row] = await usersWithSub(sub)

    const res = await app.request(
      '/api/v2/me',
      { headers: { cookie: `${SESSION_COOKIE}=${token}` } },
      env,
    )

    const text = await res.text()
    expect(JSON.parse(text)).toEqual({
      loggedIn: true,
      consent: 'current',
      csrfToken: expect.any(String),
    })
    expect(text).not.toContain(row.id)
    expect(text).not.toContain(sub)
    expect(text).not.toContain(token)
  })
})

describe('거절하고 나가기 (API-03)', () => {
  function postLogout(headers: Record<string, string>) {
    return app.request(
      '/api/v2/auth/logout',
      { method: 'POST', headers: { ...writeHeaders(), ...headers } },
      env,
    )
  }

  it('[AC-4.1] 세션 없이 가입 대기 쿠키만 있으면 로그아웃이 그 쿠키를 지운다', async () => {
    const sub = newSub()
    const cookie = await pendingSignup(sub)

    const res = await postLogout({ cookie })

    expect(res.status).toBe(204)
    expect(setCookieOf(res, SIGNUP_COOKIE)).toMatch(/Max-Age=0/i)
    // 세션 없는 204에도 사이트 저장소를 지우게 한다(스펙 11 AC-11.2, #111 리뷰 [1])
    expect(res.headers.get('clear-site-data')).toBe('"cache", "cookies", "storage"')
    expect(await usersWithSub(sub)).toHaveLength(0)
  })

  it('[AC-4.2] 세션 로그아웃도 가입 대기 쿠키를 함께 지운다', async () => {
    const device = await loginAs(await createStudent())
    const signup = await pendingSignup(newSub())
    const headers = writeHeaders(device)

    const res = await postLogout({ ...headers, cookie: `${device.cookie}; ${signup}` })

    expect(res.status).toBe(204)
    expect(setCookieOf(res, SIGNUP_COOKIE)).toMatch(/Max-Age=0/i)
    expect((await sessionRow(device.token))?.revokedAt).toBeTruthy()
  })
})

// 스펙 11 AC-11.8(D-041): 세션 쿠키를 주는 곳 둘 — 가입 동의(API-06)와 가입한 학생의 콜백(API-02)
describe('로그인 쿠키는 브라우저를 닫으면 사라진다 (D-041)', () => {
  it('[AC-11.8] 로그인 쿠키에 Max-Age·Expires가 없다 (콜백·가입 동의 둘 다)', async () => {
    const consent = await putConsent(
      { version: CONSENT_VERSION },
      { cookie: await pendingSignup(newSub()) },
    )
    const sub = newSub()
    await createStudent(sub)
    const callback = await googleReturn(sub)

    for (const res of [consent, callback]) {
      const raw = setCookieOf(res, SESSION_COOKIE)!
      expect(cookieValue(res, SESSION_COOKIE)).toBeTruthy() // 지우는 쿠키가 아니라 새 세션
      expect(raw).toMatch(/;\s*HttpOnly/i)
      expect(raw).toMatch(/;\s*Secure/i)
      expect(raw).toMatch(/;\s*SameSite=Lax/i)
      expect(raw).not.toMatch(/Max-Age=|Expires=/i)
    }
  })
})

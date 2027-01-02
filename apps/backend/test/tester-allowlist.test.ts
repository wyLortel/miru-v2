// 테스트 참여자 허용 목록(스펙 07, D-048-7·D-045-1·IF-01): 목록에 없는 계정은 줄 하나 남기지 않고 돌려보낸다.
// 진짜 로컬 D1에서 줄 수와 모든 표의 글자까지 본다(DC-22). 이메일은 합성값만(D-048-4).
import { env } from 'cloudflare:workers'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Hono } from 'hono'
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type CryptoKey } from 'jose'
import app from '../src/index'
import { createApp } from '../src/app/create-app'
import { createGoogleAuth, type GoogleAuthDeps } from '../src/auth/google'
import { CONSENT_VERSION } from '../src/consent/consent'
import { loginSessions, users } from '../src/db/schema'
import { TESTER_EMAIL, createStudent, db, loginAs, sessionRow, writeHeaders } from './helpers'

const START = '/api/v2/auth/google'
const CALLBACK = '/api/v2/auth/google/callback'
const SESSION_COOKIE = '__Host-miru_session'
const SIGNUP_COOKIE = '__Host-miru_signup'
const KEY_ID = 'test-key'
const NOT_INVITED = '/login?error=not_invited'
const STRANGER = 'stranger@example.com'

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
  vi.restoreAllMocks()
})

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

type Identity = { email?: string; email_verified?: unknown }

function signIdToken(sub: string, nonce: string, who: Identity) {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({ nonce, ...who })
    .setProtectedHeader({ alg: 'RS256', kid: KEY_ID })
    .setIssuer('https://accounts.google.com')
    .setAudience(env.GOOGLE_CLIENT_ID)
    .setSubject(sub)
    .setIssuedAt(now - 10)
    .setExpirationTime(now + 3600)
    .sign(googleKey)
}

const cookieValue = (res: Response, name: string) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith(`${name}=`))
    ?.split(';')[0]
    .slice(name.length + 1)

// 가짜 Google로 시작 → 복귀. withLog면 진짜 미들웨어(요청 기록 줄) 아래에 붙인다
async function googleReturn(
  sub: string,
  who: Identity,
  {
    bindings = env,
    withLog = false,
    browserCookie,
  }: { bindings?: Env; withLog?: boolean; browserCookie?: string } = {},
) {
  let nonce = ''
  const exchangeCode = vi.fn<GoogleAuthDeps['exchangeCode']>(() => signIdToken(sub, nonce, who))
  const auth = createGoogleAuth({ exchangeCode, jwks })
  // 두 앱은 경로 타입이 달라 request 한 가지 모양으로 맞춘다
  const logged = createApp((a) => a.route('/t', auth))
  const bare = new Hono<{ Bindings: Env }>().basePath('/api/v2').route('/auth', auth)
  const api = {
    request: async (path: string, init: RequestInit, b: Env) =>
      withLog ? logged.request(path, init, b) : bare.request(path, init, b),
  }
  const base = withLog ? '/api/v2/t' : '/api/v2/auth'

  const start = await api.request(`${base}/google`, {}, bindings)
  const params = new URL(start.headers.get('location')!).searchParams
  nonce = params.get('nonce')!
  const cookie = ['google_oauth_state', 'google_code_verifier', 'google_oauth_nonce']
    .map((n) => `${n}=${cookieValue(start, n)}`)
    .concat(browserCookie ?? [])
    .join('; ')
  return api.request(
    `${base}/google/callback?code=fake-code&state=${params.get('state')}`,
    { headers: { cookie } },
    bindings,
  )
}

const invited: Identity = { email: TESTER_EMAIL, email_verified: true }
const newSub = () => `sub-${crypto.randomUUID()}`

async function counts() {
  return {
    users: (await db.select().from(users)).length,
    sessions: (await db.select().from(loginSessions)).length,
  }
}

function expectNotInvited(res: Response) {
  expect(res.status).toBe(302)
  expect(res.headers.get('location')).toBe(NOT_INVITED)
  expect(cookieValue(res, SESSION_COOKIE)).toBeUndefined()
  expect(res.headers.getSetCookie().find((c) => c.startsWith(`${SIGNUP_COOKIE}=`))).toMatch(
    /^[^=]+=;.*Max-Age=0/i,
  )
}

describe('Google에 묻는 것 (IF-01)', () => {
  it('[AC-1.1] 로그인 시작은 openid email만 요청하고 profile은 요청하지 않는다', async () => {
    const res = await app.request(START, {}, env)
    const scope = new URL(res.headers.get('location')!).searchParams.get('scope')!
    expect(scope.split(' ').sort()).toEqual(['email', 'openid'])
  })
})

describe('콜백에서 목록 대조 (API-02)', () => {
  it('[AC-2.1] 목록에 없는 계정은 학생 줄도 세션도 가입 대기 쿠키도 생기지 않는다', async () => {
    const before = await counts()
    const res = await googleReturn(newSub(), { email: STRANGER, email_verified: true })
    expectNotInvited(res)
    expect(await counts()).toEqual(before)
  })

  it('[AC-2.2] 이미 있는 학생도 목록에서 빠지면 새 세션을 받지 못한다', async () => {
    const sub = newSub()
    await createStudent(sub)
    const before = await counts()
    const res = await googleReturn(sub, { email: STRANGER, email_verified: true })
    expectNotInvited(res)
    expect(await counts()).toEqual(before)
  })

  it('[AC-2.3] email_verified가 false면 목록에 있어도 not_invited다', async () => {
    const before = await counts()
    for (const email_verified of [false, 'true', undefined]) {
      expectNotInvited(await googleReturn(newSub(), { email: TESTER_EMAIL, email_verified }))
    }
    // 이메일이 아예 없는 토큰도 같다
    expectNotInvited(await googleReturn(newSub(), { email_verified: true }))
    expect(await counts()).toEqual(before)
  })

  it('[AC-2.4] 대소문자와 앞뒤 공백이 달라도 같은 이메일로 본다', async () => {
    const res = await googleReturn(newSub(), {
      email: `  ${TESTER_EMAIL.toUpperCase()}\t`,
      email_verified: true,
    })
    expect(res.headers.get('location')).toBe('/consent')
  })

  it('[AC-2.5] 목록 비밀값이 비었거나 해시가 아니면 모두 not_invited다', async () => {
    const sub = newSub()
    await createStudent(sub)
    // undefined = 비밀값을 아예 넣지 않은 환경(리뷰 [3])
    for (const list of [undefined, '', ' , ', 'tester@example.com', 'abc123']) {
      const bindings = { ...env, TESTER_EMAIL_SHA256: list } as Env
      expectNotInvited(await googleReturn(sub, invited, { bindings }))
      expectNotInvited(await googleReturn(newSub(), invited, { bindings }))
    }
    // 목록 칸의 앞뒤 공백·대문자는 허용한다(운영에서 붙여 넣다 생기는 것)
    const loose = ` zzz , ${(await sha256Hex(TESTER_EMAIL)).toUpperCase()} `
    const res = await googleReturn(sub, invited, {
      bindings: { ...env, TESTER_EMAIL_SHA256: loose },
    })
    expect(res.headers.get('location')).toBe('/')
  })

  it('[AC-2.6] 목록에 있으면 처음 온 계정은 가입 대기로 이미 있는 계정은 세션으로 간다', async () => {
    const fresh = await googleReturn(newSub(), invited)
    expect(fresh.headers.get('location')).toBe('/consent')
    expect(cookieValue(fresh, SIGNUP_COOKIE)).toBeTruthy()
    expect(cookieValue(fresh, SESSION_COOKIE)).toBeUndefined()

    const sub = newSub()
    await createStudent(sub)
    const back = await googleReturn(sub, invited)
    expect(back.headers.get('location')).toBe('/')
    expect(cookieValue(back, SESSION_COOKIE)).toBeTruthy()
  })
})

describe('공용 PC (스펙 04 AC-1.5와 같은 규칙)', () => {
  it('[AC-2.7] 목록에 없는 계정이 오면 이 브라우저에 남은 다른 학생 세션을 끊고 가입 대기 쿠키를 지운다', async () => {
    // A가 로그아웃하지 않고 떠났고, C가 가입하다 말았다 → 목록에 없는 B가 같은 브라우저로 로그인
    const a = await loginAs(await createStudent())
    const res = await googleReturn(
      newSub(),
      { email: STRANGER, email_verified: true },
      { browserCookie: `${a.cookie}; ${SIGNUP_COOKIE}=left-by-c` },
    )
    expect(res.headers.get('location')).toBe(NOT_INVITED)
    const cleared = (name: string) =>
      res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))
    expect(cleared(SESSION_COOKIE)).toMatch(/Max-Age=0/i)
    expect(cleared(SIGNUP_COOKIE)).toMatch(/Max-Age=0/i)
    expect((await sessionRow(a.token))?.revokedAt).toBeTruthy()
  })
})

describe('이메일을 남기지 않는다 (D-045-1)', () => {
  it('[AC-3.1] 로그인 뒤 DB 어디에도 이메일과 그 해시가 없다', async () => {
    // 허용된 처음 계정이 동의까지 마치고, 허용 안 된 계정이 한 번 온 뒤
    const signup = await googleReturn(newSub(), invited)
    const consent = await app.request(
      '/api/v2/me/consent',
      {
        method: 'PUT',
        headers: {
          ...writeHeaders(),
          cookie: `${SIGNUP_COOKIE}=${cookieValue(signup, SIGNUP_COOKIE)}`,
        },
        body: JSON.stringify({ version: CONSENT_VERSION }),
      },
      env,
    )
    expect(consent.status).toBe(200)
    await googleReturn(newSub(), { email: STRANGER, email_verified: true })

    const needles = [
      TESTER_EMAIL,
      STRANGER,
      await sha256Hex(TESTER_EMAIL),
      await sha256Hex(STRANGER),
    ]
    const tables = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
    ).all<{ name: string }>()
    expect(tables.results.length).toBeGreaterThan(10)
    for (const { name } of tables.results) {
      const rows = await env.DB.prepare(`SELECT * FROM "${name}"`).all()
      const text = JSON.stringify(rows.results).toLowerCase()
      for (const needle of needles) expect(text, name).not.toContain(needle)
    }
  })

  it('[AC-3.2] 거절 기록 줄에는 결과 코드만 있고 이메일이 없다', async () => {
    const lines: string[] = []
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '))
      })
    }
    const res = await googleReturn(
      newSub(),
      { email: STRANGER, email_verified: true },
      { withLog: true },
    )
    expectNotInvited(res)
    const all = lines.join('\n').toLowerCase()
    expect(all).toContain('"result":"not_invited"')
    expect(all).not.toContain(STRANGER)
    expect(all).not.toContain(await sha256Hex(STRANGER))
  })
})

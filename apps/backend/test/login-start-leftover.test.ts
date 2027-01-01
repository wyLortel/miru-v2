// 로그인 시작 요청이 남은 앞 학생 세션을 끊는다(스펙 21, BR-108, 큰일 1).
// 장면: A가 로그아웃 없이 떠남 → B가 [Google로 시작하기] → Google 화면에서 뒤로 가기 → A의 화면이 열리면 안 된다.
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import app from '../src/index'
import { createStudent, loginAs, sessionRow, SESSION_COOKIE } from './helpers'

const START = '/api/v2/auth/google'
const SIGNUP_COOKIE = '__Host-miru_signup'
const ONE_TIME_COOKIES = ['google_code_verifier', 'google_oauth_nonce', 'google_oauth_state']

const start = (headers: Record<string, string> = {}, bindings: Env = env) =>
  app.request(START, { headers }, bindings)
const me = (cookie: string) => app.request('/api/v2/me', { headers: { cookie } }, env)
const setCookie = (res: Response, name: string) =>
  res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))
const cookieNames = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split('=')[0])
    .sort()

function expectSentToGoogle(res: Response) {
  expect(res.status).toBe(302)
  expect(new URL(res.headers.get('location')!).hostname).toBe('accounts.google.com')
}

describe('로그인 시작 (API-01) — 이 브라우저에 남은 흔적', () => {
  it('[AC-1.1] [BR-108] 로그인 시작 요청은 이 브라우저에 남은 세션을 끊는다', async () => {
    const a = await loginAs(await createStudent())
    expect((await me(a.cookie)).status).toBe(200)

    const res = await start({ cookie: a.cookie })

    expectSentToGoogle(res)
    expect(setCookie(res, SESSION_COOKIE)).toMatch(/Max-Age=0/i)
    expect((await sessionRow(a.token))?.revokedAt).toBeTruthy()
    // 쿠키를 지우지 못한 브라우저가 옛 쿠키를 다시 보내도 서버가 막는다
    expect((await me(a.cookie)).status).toBe(401)
  })

  it('[AC-1.1] 같은 학생이 다른 기기에서 쓰는 세션은 그대로 둔다', async () => {
    const student = await createStudent()
    const schoolPc = await loginAs(student)
    const phone = await loginAs(student)

    await start({ cookie: schoolPc.cookie })

    expect((await sessionRow(schoolPc.token))?.revokedAt).toBeTruthy()
    expect((await me(phone.cookie)).status).toBe(200)
  })

  it('[AC-1.2] 로그인 시작 요청에 세션이 없으면 지금과 같이 Google로 보낸다', async () => {
    const res = await start()
    expectSentToGoogle(res)
    expect(cookieNames(res)).toEqual(ONE_TIME_COOKIES)
  })

  it('[AC-1.3] 로그인 시작 요청은 가입하다 만 가입 대기 쿠키를 지운다', async () => {
    const res = await start({ cookie: `${SIGNUP_COOKIE}=left-by-c` })
    expectSentToGoogle(res)
    expect(setCookie(res, SIGNUP_COOKIE)).toMatch(/Max-Age=0/i)
  })

  it('[AC-1.4] Google 설정이 빠져 로그인 화면으로 돌려보낼 때도 남은 세션을 끊는다', async () => {
    const a = await loginAs(await createStudent())
    const res = await start({ cookie: a.cookie }, { ...env, GOOGLE_CLIENT_ID: '' })
    expect(res.headers.get('location')).toBe('/login?error=google_not_configured')
    expect(setCookie(res, SESSION_COOKIE)).toMatch(/Max-Age=0/i)
    expect((await sessionRow(a.token))?.revokedAt).toBeTruthy()
  })

  it('[AC-1.5] 시작 응답은 Clear-Site-Data를 붙이지 않는다', async () => {
    const a = await loginAs(await createStudent())
    const res = await start({ cookie: a.cookie })
    // 세션을 끊은 응답인데도 없어야 한다 — 로그아웃·401과 다르다
    expect(setCookie(res, SESSION_COOKIE)).toMatch(/Max-Age=0/i)
    expect(res.headers.get('clear-site-data')).toBeNull()
  })

  it('[AC-1.6] 세션 폐기가 DB 오류로 실패해도 이 브라우저의 세션 쿠키는 지운다', async () => {
    const a = await loginAs(await createStudent())
    const broken = {
      prepare() {
        throw new Error('D1 실패(시험)')
      },
    } as unknown as D1Database

    const res = await start({ cookie: a.cookie }, { ...env, DB: broken })

    // 실패를 숨기고 Google로 보내지 않는다
    expect(res.status).toBe(500)
    expect(setCookie(res, SESSION_COOKIE)).toMatch(/Max-Age=0/i)
    expect((await sessionRow(a.token))?.revokedAt).toBeNull()
  })
})

describe('다른 사이트가 보낸 시작 요청 (2027-01-01 우영 결정)', () => {
  it('[AC-2.1] 다른 사이트에서 온 시작 요청은 세션과 쿠키를 그대로 두고 Google로 보낸다', async () => {
    const a = await loginAs(await createStudent())
    const res = await start({
      cookie: `${a.cookie}; ${SIGNUP_COOKIE}=left-by-c`,
      'sec-fetch-site': 'cross-site',
    })
    expectSentToGoogle(res)
    expect(cookieNames(res)).toEqual(ONE_TIME_COOKIES)
    expect((await sessionRow(a.token))?.revokedAt).toBeNull()
    expect((await me(a.cookie)).status).toBe(200)
  })

  // 헤더가 없는 경우는 위 [AC-1.1]이 본다
  it.each(['same-origin', 'same-site', 'none'])(
    '[AC-2.2] Sec-Fetch-Site가 %s면 남은 세션을 끊는다',
    async (site) => {
      const a = await loginAs(await createStudent())
      const res = await start({ cookie: a.cookie, 'sec-fetch-site': site })
      expectSentToGoogle(res)
      expect((await sessionRow(a.token))?.revokedAt).toBeTruthy()
    },
  )
})

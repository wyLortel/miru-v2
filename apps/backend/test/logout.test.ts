import { env } from 'cloudflare:workers'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import app from '../src/index'
import { CSRF_HEADER, requireCsrf, requireSession, type AuthEnv } from '../src/auth/require-session'
import { createLoginSession, csrfTokenFor, hashSessionToken } from '../src/auth/session'
import { createDb } from '../src/db'
import { loginSessions, users } from '../src/db/schema'

const SESSION_COOKIE = '__Host-miru_session'
const ORIGIN = 'http://localhost:3000' // 테스트 환경의 허용 주소
const IDLE_MS = Number(env.SESSION_IDLE_SECONDS) * 1000
const ABSOLUTE_MS = Number(env.SESSION_ABSOLUTE_SECONDS) * 1000
const db = createDb(env.DB)

afterEach(() => {
  vi.useRealTimers()
})

async function createUser() {
  const [user] = await db
    .insert(users)
    .values({ googleSub: `sub-${crypto.randomUUID()}`, createdAt: new Date() })
    .returning()
  return user.id
}

// 한 기기의 접속: 쿠키와 위조 방지 값
async function newDevice(userId: string) {
  const token = await createLoginSession(db, env, userId)
  return { token, cookie: `${SESSION_COOKIE}=${token}`, csrf: await csrfTokenFor(token) }
}

function getMe(cookie: string) {
  return app.request('/api/v2/me', { headers: { cookie } }, env)
}

// 본문 없는 쓰기도 JSON 헤더를 붙인다(2026-12-28 우영 결정, BR-110 415) — 화면 apiWrite와 같게
function postLogout(headers: Record<string, string>) {
  return app.request(
    '/api/v2/logout',
    { method: 'POST', headers: { 'content-type': 'application/json', ...headers } },
    env,
  )
}

async function sessionRow(token: string) {
  return db
    .select()
    .from(loginSessions)
    .where(eq(loginSessions.tokenHash, await hashSessionToken(token)))
    .get()
}

describe('POST /api/v2/logout', () => {
  it('현재 기기 세션만 취소하고 쿠키를 지운다. 이전 쿠키로는 /me가 401', async () => {
    const userId = await createUser()
    const pc = await newDevice(userId)
    const phone = await newDevice(userId)

    const res = await postLogout({ cookie: pc.cookie, origin: ORIGIN, [CSRF_HEADER]: pc.csrf })

    expect(res.status).toBe(204)
    const cleared = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`))
    expect(cleared).toMatch(/Max-Age=0/i)
    expect((await sessionRow(pc.token))?.revokedAt).toBeInstanceOf(Date)

    // 브라우저가 쿠키를 지우지 못했더라도 이전 값은 서버에서 통하지 않음
    expect((await getMe(pc.cookie)).status).toBe(401)
    // 같은 계정의 다른 기기는 유지
    expect((await getMe(phone.cookie)).status).toBe(200)
    expect((await sessionRow(phone.token))?.revokedAt).toBeNull()
  })

  it('/me가 주는 위조 방지 값으로 로그아웃할 수 있다', async () => {
    const device = await newDevice(await createUser())
    const { csrfToken } = await (await getMe(device.cookie)).json<{ csrfToken: string }>()

    const res = await postLogout({
      cookie: device.cookie,
      origin: ORIGIN,
      [CSRF_HEADER]: csrfToken,
    })

    expect(res.status).toBe(204)
  })

  it('이미 만료된 세션도 로그아웃(취소 기록 + 쿠키 삭제)은 된다', async () => {
    const device = await newDevice(await createUser())
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + ABSOLUTE_MS + 1000)

    const res = await postLogout({
      cookie: device.cookie,
      origin: ORIGIN,
      [CSRF_HEADER]: device.csrf,
    })

    expect(res.status).toBe(204)
    expect((await sessionRow(device.token))?.revokedAt).toBeInstanceOf(Date)
  })

  it('쿠키가 없으면 401', async () => {
    expect((await postLogout({ origin: ORIGIN })).status).toBe(401)
  })

  describe('허용하지 않은 출처나 위조 방지 값 문제면 거절하고 세션은 그대로', () => {
    it.each<[string, (d: Awaited<ReturnType<typeof newDevice>>) => Record<string, string>]>([
      ['Origin 없음', (d) => ({ cookie: d.cookie, [CSRF_HEADER]: d.csrf })],
      [
        '다른 사이트 Origin',
        (d) => ({ cookie: d.cookie, origin: 'https://evil.example', [CSRF_HEADER]: d.csrf }),
      ],
      ['위조 방지 값 없음', (d) => ({ cookie: d.cookie, origin: ORIGIN })],
      ['위조 방지 값 틀림', (d) => ({ cookie: d.cookie, origin: ORIGIN, [CSRF_HEADER]: 'wrong' })],
    ])('%s', async (_, headersFor) => {
      const userId = await createUser()
      const device = await newDevice(userId)
      const other = await newDevice(userId)

      // 다른 세션의 위조 방지 값을 써도 거절되는지 함께 확인
      const res = await postLogout(headersFor(device))
      const crossed = await postLogout({
        cookie: device.cookie,
        origin: ORIGIN,
        [CSRF_HEADER]: other.csrf,
      })

      expect(res.status).toBe(403)
      expect(crossed.status).toBe(403)
      expect(res.headers.getSetCookie()).toHaveLength(0)
      expect((await sessionRow(device.token))?.revokedAt).toBeNull()
      expect((await getMe(device.cookie)).status).toBe(200)
    })
  })
})

describe('시험용 시계로 세션 한도 넘기기', () => {
  it('마지막 사용 후 한도를 넘기면 거절 (총시간 한도 전이어도)', async () => {
    const device = await newDevice(await createUser())
    const start = Date.now()
    vi.useFakeTimers({ toFake: ['Date'] })

    vi.setSystemTime(start + IDLE_MS - 60_000)
    expect((await getMe(device.cookie)).status).toBe(200) // 한도 직전 사용 → 마지막 사용 시각 갱신

    vi.setSystemTime(start + IDLE_MS * 2 - 120_000)
    expect((await getMe(device.cookie)).status).toBe(200) // 갱신된 시각 기준으로는 아직 한도 전

    vi.setSystemTime(start + IDLE_MS * 3)
    expect((await getMe(device.cookie)).status).toBe(401) // 마지막 사용 후 한도 초과
  })

  it('계속 사용해도 로그인 후 총시간 한도를 넘기면 거절', async () => {
    const device = await newDevice(await createUser())
    const start = Date.now()
    vi.useFakeTimers({ toFake: ['Date'] })

    // 마지막 사용 한도에 걸리지 않게 한도의 절반마다 사용
    let t = start
    while (t + IDLE_MS / 2 < start + ABSOLUTE_MS) {
      t += IDLE_MS / 2
      vi.setSystemTime(t)
      const res = await getMe(device.cookie)
      if (res.status !== 200) throw new Error(`총시간 한도 전에 거절됨: ${t - start}ms`)
    }

    vi.setSystemTime(start + ABSOLUTE_MS + 1000)
    expect((await getMe(device.cookie)).status).toBe(401)
  })
})

// 저장 기능(#37) 전이라 테스트 안에서만 가상 저장 경로를 만듦
describe('가상 저장: 쓰기 요청 보호와 만료', () => {
  const saves = new Hono<AuthEnv>().basePath('/api/v2')
  let hits = 0

  saves.put('/notes/:id', requireSession, requireCsrf, async (c) => {
    hits++
    const { body } = await c.req.json<{ body: string }>()
    await env.DB.prepare('UPDATE test_saves SET body = ? WHERE id = ? AND user_id = ?')
      .bind(body, c.req.param('id'), c.get('userId'))
      .run()
    return c.json({ ok: true })
  })

  let device: Awaited<ReturnType<typeof newDevice>>
  const NOTE = 'save-1'
  const ORIGINAL = '가상 원문'

  beforeAll(async () => {
    await env.DB.exec(
      'CREATE TABLE IF NOT EXISTS test_saves (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, body TEXT NOT NULL)',
    )
    const userId = await createUser()
    device = await newDevice(userId)
    await env.DB.prepare('INSERT INTO test_saves (id, user_id, body) VALUES (?, ?, ?)')
      .bind(NOTE, userId, ORIGINAL)
      .run()
  })

  function save(headers: Record<string, string>) {
    return saves.request(
      `/api/v2/notes/${NOTE}`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify({ body: '바뀐 글' }),
      },
      env,
    )
  }

  async function currentBody() {
    const row = await env.DB.prepare('SELECT body FROM test_saves WHERE id = ?')
      .bind(NOTE)
      .first<{ body: string }>()
    return row?.body
  }

  it('위조 방지 값이 없거나 출처가 다르면 403, 글은 그대로', async () => {
    hits = 0
    const noCsrf = await save({ cookie: device.cookie, origin: ORIGIN })
    const evil = await save({
      cookie: device.cookie,
      origin: 'https://evil.example',
      [CSRF_HEADER]: device.csrf,
    })

    expect(noCsrf.status).toBe(403)
    expect(evil.status).toBe(403)
    expect(hits).toBe(0) // 저장 코드까지 도달하지 않음
    expect(await currentBody()).toBe(ORIGINAL)
    expect((await getMe(device.cookie)).status).toBe(200) // 세션도 유지
  })

  it('저장 직전 만료되면 401 한 번으로 끝나고 글은 그대로', async () => {
    hits = 0
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + ABSOLUTE_MS + 1000)

    const res = await save({ cookie: device.cookie, origin: ORIGIN, [CSRF_HEADER]: device.csrf })

    expect(res.status).toBe(401)
    // 5-4 오류 모양(2026-12-31 우영 결정)
    expect(await res.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } })
    expect(hits).toBe(0)
    expect(await currentBody()).toBe(ORIGINAL)
  })
})

import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import app from '../src/index'
import { createLoginSession, hashSessionToken } from '../src/auth/session'
import { ownedNotFound, requireSession, type AuthEnv } from '../src/auth/require-session'
import { createDb } from '../src/db'
import { loginSessions, users } from '../src/db/schema'
import { studentValues } from './helpers'

const SESSION_COOKIE = '__Host-miru_session'
const db = createDb(env.DB)

// 가상 사용자 + 세션 하나 만들고 브라우저가 보낼 쿠키 헤더를 돌려줌
async function createUserWithSession() {
  const [user] = await db.insert(users).values(studentValues()).returning()
  const token = await createLoginSession(db, env, user.id)
  return { userId: user.id, token, cookie: `${SESSION_COOKIE}=${token}` }
}

// target: 요청을 보낼 앱 (기본은 실제 앱, 가상 자료 시험 때는 테스트용 앱)
function get(path: string, cookie?: string, target: Hono<AuthEnv> | typeof app = app) {
  return target.request(path, { headers: cookie ? { cookie } : {} }, env)
}

describe('GET /api/v2/me', () => {
  it('정상 쿠키면 로그인 상태와 동의 여부만 돌려준다', async () => {
    const { token, cookie, userId } = await createUserWithSession()

    const res = await get('/api/v2/me', cookie)

    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const text = await res.text()
    // 동의 상태 값은 스펙 04 AC-3.x(signup-consent.test.ts)가 본다. 시험 학생은 옛 판이라 outdated
    expect(JSON.parse(text)).toEqual({
      loggedIn: true,
      consent: 'outdated',
      csrfToken: expect.any(String),
    })
    // 세션 번호나 사용자 번호가 응답에 섞이지 않음
    expect(text).not.toContain(token)
    expect(text).not.toContain(userId)
  })

  describe('로그인이 확인되지 않으면 모두 같은 401', () => {
    async function expect401(res: Response) {
      expect(res.status).toBe(401)
      expect(res.headers.get('cache-control')).toBe('no-store')
      // 5-4 오류 모양(2026-12-31 우영 결정)
      expect(await res.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } })
    }

    it('쿠키 없음', async () => {
      await expect401(await get('/api/v2/me'))
    })

    it('모르는 세션 번호', async () => {
      await expect401(await get('/api/v2/me', `${SESSION_COOKIE}=not-a-real-session`))
    })

    it('만료된 세션', async () => {
      const { token, cookie } = await createUserWithSession()
      // 시간을 앞당기는 대신 만료 시각을 과거로 바꿈.
      // 만든 때·마지막 사용도 함께 당긴다: DB가 만료 시각 >= 만든 때를 본다(0002 CHECK). 마지막 사용은 한도 안
      const past = Date.now() - 2000
      await db
        .update(loginSessions)
        .set({
          createdAt: new Date(past),
          lastUsedAt: new Date(past),
          expiresAt: new Date(past + 1000),
        })
        .where(eq(loginSessions.tokenHash, await hashSessionToken(token)))

      await expect401(await get('/api/v2/me', cookie))
    })

    it('취소된 세션', async () => {
      const { token, cookie } = await createUserWithSession()
      await db
        .update(loginSessions)
        .set({ revokedAt: new Date() })
        .where(eq(loginSessions.tokenHash, await hashSessionToken(token)))

      await expect401(await get('/api/v2/me', cookie))
    })

    it('개발용 쿠키 이름(miru_session)은 HTTPS 환경에서 받지 않는다', async () => {
      const { token } = await createUserWithSession()
      await expect401(await get('/api/v2/me', `miru_session=${token}`))
    })
  })
})

// 개인 자료 기능(#36~) 전이라 테스트 안에서만 가상 개인 자료 테이블과 경로를 만듦
// 실제 기능도 이 방식(WHERE id = ? AND user_id = ? + ownedNotFound)을 그대로 따름
describe('가상 개인 자료: 본인 것만 읽고 고친다', () => {
  const notes = new Hono<AuthEnv>().basePath('/api/v2')

  notes.get('/notes/:id', requireSession, async (c) => {
    const note = await env.DB.prepare(
      'SELECT id, body FROM test_notes WHERE id = ? AND user_id = ?',
    )
      .bind(c.req.param('id'), c.get('userId'))
      .first()
    if (!note) return ownedNotFound(c)
    return c.json(note)
  })

  notes.patch('/notes/:id', requireSession, async (c) => {
    const { body } = await c.req.json<{ body: string }>()
    const result = await env.DB.prepare(
      'UPDATE test_notes SET body = ? WHERE id = ? AND user_id = ?',
    )
      .bind(body, c.req.param('id'), c.get('userId'))
      .run()
    if (result.meta.changes === 0) return ownedNotFound(c)
    return c.json({ ok: true })
  })

  let a: Awaited<ReturnType<typeof createUserWithSession>>
  let b: Awaited<ReturnType<typeof createUserWithSession>>
  const A_NOTE = 'note-a'
  const A_TEXT = '가상 글: 팀 발표 자료를 모았어요.'

  beforeAll(async () => {
    await env.DB.exec(
      'CREATE TABLE IF NOT EXISTS test_notes (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, body TEXT NOT NULL)',
    )
    a = await createUserWithSession()
    b = await createUserWithSession()
    await env.DB.prepare('INSERT INTO test_notes (id, user_id, body) VALUES (?, ?, ?)')
      .bind(A_NOTE, a.userId, A_TEXT)
      .run()
  })

  it('A는 자기 자료를 연다', async () => {
    const res = await get(`/api/v2/notes/${A_NOTE}`, a.cookie, notes)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: A_NOTE, body: A_TEXT })
  })

  it('B가 A의 자료와 없는 자료를 요청하면 상태와 본문이 똑같다', async () => {
    const others = await get(`/api/v2/notes/${A_NOTE}`, b.cookie, notes)
    const missing = await get('/api/v2/notes/does-not-exist', b.cookie, notes)

    expect(others.status).toBe(404)
    expect(missing.status).toBe(404)
    const othersText = await others.text()
    expect(othersText).toBe(await missing.text())
    expect(othersText).not.toContain(A_TEXT)
    expect(others.headers.get('cache-control')).toBe('no-store')
  })

  it('B가 A의 자료를 고치려 하면 거절되고 A의 원문이 유지된다', async () => {
    const res = await notes.request(
      `/api/v2/notes/${A_NOTE}`,
      {
        method: 'PATCH',
        headers: { cookie: b.cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ body: 'B가 바꾼 글' }),
      },
      env,
    )

    expect(res.status).toBe(404)
    const row = await env.DB.prepare('SELECT body FROM test_notes WHERE id = ?')
      .bind(A_NOTE)
      .first()
    expect(row).toEqual({ body: A_TEXT })
  })

  it('로그인하지 않으면 자료 경로도 401', async () => {
    const res = await get(`/api/v2/notes/${A_NOTE}`, undefined, notes)
    expect(res.status).toBe(401)
  })
})

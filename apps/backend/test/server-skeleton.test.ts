// 서버 뼈대 시험 — docs/spec/02-server-skeleton.md (#105)
import { env } from 'cloudflare:workers'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import app from '../src/index'
import { createApp } from '../src/app/create-app'
import { validateJson } from '../src/app/validate'
import { requireSession } from '../src/auth/require-session'
import { log } from '../src/logging/log'
import { notFound } from '../src/shared/errors'
import { API_LIST, OUTSIDE_LIST } from './api-list'
import {
  CANARY,
  ORIGIN,
  SESSION_COOKIE,
  createStudent,
  loginAs,
  sessionRow,
  twoStudents,
  writeHeaders,
} from './helpers'

const LOG_KEYS = [
  'request_id',
  'route',
  'status',
  'result',
  'ms',
  'error_name',
  'model',
  'prompt_version',
  'tokens_in',
  'tokens_out',
]

const SECURITY_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'x-vercel-enable-rewrite-caching': '0',
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

// console의 모든 출력을 모은다 — 학생 글이 기록으로 새는지 보는 그물(모듈9 L-5)
function captureConsole() {
  const lines: string[] = []
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '))
    })
  }
  return lines
}

type ErrorBody = { error: { code: string; message: string; request_id: string; fields?: unknown } }

// 시험에서만 쓰는 경로를 진짜 미들웨어 아래에 붙인 앱
const testApp = createApp((api) => {
  // 학생 글을 되비춘 AI 답을 JSON으로 읽다 실패한 경우(모듈9 L3) — V8 메시지에 받은 글이 들어감
  api.get('/test/boom', (c) => c.json(JSON.parse(CANARY)))
  // SQL과 학생 글이 메시지에 든 오류(D1 오류를 그대로 던진 경우)
  api.get('/test/boom-sql', () => {
    throw new Error(`SELECT * FROM talks WHERE text = '${CANARY}'`)
  })
  // 표준이 아닌 오류 이름 — 이름도 보낸 쪽 글일 수 있다
  api.get('/test/boom-named', () => {
    throw Object.assign(new Error('x'), { name: CANARY })
  })
  api.post('/test/echo', validateJson(z.object({ text: z.string() }).strict()), (c) =>
    c.json({ ok: true }),
  )
  api.post('/test/write', requireSession, (c) => c.json({ ok: true }))
  api.get('/test/owned', requireSession, async (c) => {
    const row = await env.DB.prepare('SELECT body FROM test_owned_105 WHERE id = ? AND user_id = ?')
      .bind(c.req.header('x-item-id') ?? '', c.get('userId'))
      .first<{ body: string }>()
    if (!row) return notFound(c)
    return c.json({ body: row.body })
  })
})

describe('경로 목록 (BR-113)', () => {
  it('[AC-1.1] 서버에 등록된 경로와 메서드는 모두 API 목록 안에 있다', () => {
    expect(API_LIST).toHaveLength(34) // 원본 2절 "34개"

    const allowed = new Set(
      [...API_LIST.map(([, m, p]) => [m, p]), ...OUTSIDE_LIST].map(([m, p]) => `${m} /api/v2${p}`),
    )
    const registered = new Set(
      app.routes.filter((r) => r.method !== 'ALL').map((r) => `${r.method} ${r.path}`),
    )

    expect(registered.size).toBeGreaterThan(0)
    expect([...registered].filter((r) => !allowed.has(r))).toEqual([])

    // .all()·.use(경로, 처리 함수)도 ALL로 등록된다 → 미들웨어 자리('/*') 말고는 없어야 한다(리뷰 [2])
    expect(app.routes.filter((r) => r.method === 'ALL' && r.path !== '/*')).toEqual([])
  })

  it('[AC-1.2] 목록에 없는 경로는 404이고 본문에 경로 정보가 없다', async () => {
    for (const path of ['/api/v2/zz-not-listed-9f1', '/zz-not-listed-9f1', '/', '/health']) {
      const res = await app.request(path, {}, env)
      const text = await res.text()

      expect(res.status, path).toBe(404)
      expect((JSON.parse(text) as ErrorBody).error.code).toBe('NOT_FOUND')
      expect(text).not.toContain('zz-not-listed-9f1')
      expect(text).not.toContain('/api')
    }
  })

  it('[AC-1.3] 잘못된 메서드와 옛 관리자 주소는 404다', async () => {
    const wrongMethods: [string, string][] = [
      ['GET', '/api/v2/auth/logout'],
      ['POST', '/api/v2/me'],
      ['DELETE', '/api/v2/auth/google'],
      ['PUT', '/api/v2/health'],
    ]
    const oldPaths = [
      '/api/admin/users',
      '/api/v2/admin',
      '/api/v2/admin/users',
      '/api/v2/boards',
      '/api/v2/notifications',
      '/api/v2/inquiries',
    ]
    const device = await loginAs(await createStudent())
    const requests: [string, string][] = [
      ...wrongMethods,
      ...oldPaths.map((p) => ['GET', p] as [string, string]),
    ]

    for (const [method, path] of requests) {
      const res = await app.request(path, { method, headers: writeHeaders(device) }, env)
      expect(res.status, `${method} ${path}`).toBe(404)
      expect(((await res.json()) as ErrorBody).error.code).toBe('NOT_FOUND')
    }
  })
})

describe('오류 응답 (5-4, BR-514)', () => {
  it('[AC-2.1] 오류 응답에 요청 번호가 있고 스택·SQL이 없다', async () => {
    captureConsole()
    for (const path of ['/api/v2/test/boom', '/api/v2/test/boom-sql', '/api/v2/test/boom-named']) {
      const res = await testApp.request(path, {}, env)
      const text = await res.text()
      const body = JSON.parse(text) as ErrorBody

      expect(res.status, path).toBe(500)
      expect(Object.keys(body)).toEqual(['error'])
      expect(Object.keys(body.error).sort()).toEqual(['code', 'message', 'request_id'])
      expect(body.error.code).toBe('INTERNAL')
      expect(body.error.request_id).toMatch(/^r_[0-9a-f]{16}$/)
      for (const leak of [CANARY, '카나리', 'SELECT', 'talks', 'SyntaxError', 'JSON']) {
        expect(text, path).not.toContain(leak)
      }
      expect(text).not.toMatch(/\bat\s.+:\d+/) // 스택 줄
    }
  })

  it('[AC-5.3] 잡히지 않은 오류의 기록에는 결과 코드와 표준 오류 이름만 남는다', async () => {
    const lines = captureConsole()

    await testApp.request('/api/v2/test/boom', {}, env)
    await testApp.request('/api/v2/test/boom-named', {}, env)

    expect(lines).toHaveLength(2)
    const [parsed, named] = lines.map((l) => JSON.parse(l) as Record<string, unknown>)
    expect(parsed).toMatchObject({ status: 500, result: 'UNCAUGHT', error_name: 'SyntaxError' })
    expect(named).toMatchObject({ status: 500, result: 'UNCAUGHT', error_name: 'Other' })
    for (const line of lines) expect(line).not.toContain('카나리')
  })

  it('[AC-2.2] 오류 응답에도 Cache-Control: no-store가 있다', async () => {
    captureConsole()
    const expired = await loginAs(await createStudent())
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + Number(env.SESSION_ABSOLUTE_SECONDS) * 1000 + 1000)

    const cases: [number, Response | Promise<Response>][] = [
      [404, app.request('/api/v2/zz-not-listed', {}, env)],
      [500, testApp.request('/api/v2/test/boom', {}, env)],
      [401, app.request('/api/v2/me', { headers: { cookie: expired.cookie } }, env)],
      [
        403,
        app.request(
          '/api/v2/auth/logout',
          {
            method: 'POST',
            headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
          },
          env,
        ),
      ],
      [
        415,
        app.request('/api/v2/auth/logout', { method: 'POST', headers: { origin: ORIGIN } }, env),
      ],
      [200, app.request('/api/v2/health', {}, env)],
    ]

    for (const [status, pending] of cases) {
      const res = await pending
      expect(res.status).toBe(status)
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        expect(res.headers.get(name), `${status} ${name}`).toBe(value)
      }
    }
  })

  it('[AC-2.3] 모든 응답의 X-Request-Id가 오류 본문의 request_id와 같다', async () => {
    const ok = await app.request('/api/v2/health', {}, env)
    const missing1 = await app.request('/api/v2/zz-not-listed', {}, env)
    const missing2 = await app.request('/api/v2/zz-not-listed', {}, env)

    expect(ok.headers.get('x-request-id')).toMatch(/^r_[0-9a-f]{16}$/)
    const id1 = ((await missing1.json()) as ErrorBody).error.request_id
    expect(id1).toBe(missing1.headers.get('x-request-id'))
    expect(id1).not.toBe(missing2.headers.get('x-request-id')) // 요청마다 새 번호
  })
})

describe('쓰기 요청 검사 순서 (BR-110: 403 → 415 → 401)', () => {
  // 세션을 읽으면 마지막 사용 시각이 바뀐다 → 1분 뒤로 옮겨 두고 바뀌었는지 본다
  async function freshDeviceAMinuteLater() {
    const device = await loginAs(await createStudent())
    const before = (await sessionRow(device.token))!.lastUsedAt.getTime()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 60_000)
    return { device, before }
  }

  it('[AC-3.1] Origin이 다르면 403이고 세션을 읽지 않는다', async () => {
    const { device, before } = await freshDeviceAMinuteLater()

    for (const origin of [
      'https://evil.example',
      `${ORIGIN}/`,
      'http://localhost:3000.evil.example',
      undefined,
    ]) {
      const headers = { ...writeHeaders(device) }
      if (origin === undefined) delete headers.origin
      else headers.origin = origin

      for (const path of ['/api/v2/test/write', '/api/v2/auth/logout', '/api/v2/auth/logout-all']) {
        const res = await testApp.request(path, { method: 'POST', headers }, env)
        expect(res.status, `${origin} ${path}`).toBe(403)
        expect(((await res.json()) as ErrorBody).error.code).toBe('FORBIDDEN')
        expect(res.headers.getSetCookie()).toHaveLength(0)
      }
    }

    const row = await sessionRow(device.token)
    expect(row?.lastUsedAt.getTime()).toBe(before) // 세션을 읽지 않음
    expect(row?.revokedAt).toBeNull() // 로그아웃도 안 됨
  })

  it('[AC-3.2] JSON이 아닌 쓰기 요청은 415다', async () => {
    const { device, before } = await freshDeviceAMinuteLater()

    for (const type of [
      'text/plain',
      'application/x-www-form-urlencoded',
      'multipart/form-data',
      'application/jsonx',
    ]) {
      const res = await testApp.request(
        '/api/v2/test/write',
        { method: 'POST', headers: { ...writeHeaders(device), 'content-type': type }, body: '{}' },
        env,
      )
      expect(res.status, type).toBe(415)
      expect(((await res.json()) as ErrorBody).error.code).toBe('UNSUPPORTED_MEDIA_TYPE')
    }
    // 415 요청들은 세션을 읽지 않았다 → 마지막 사용 시각 그대로(리뷰 [1]: 200보다 먼저 본다)
    expect((await sessionRow(device.token))!.lastUsedAt.getTime()).toBe(before)

    const ok = await testApp.request(
      '/api/v2/test/write',
      {
        method: 'POST',
        headers: { ...writeHeaders(device), 'content-type': 'application/json; charset=utf-8' },
        body: '{}',
      },
      env,
    )
    expect(ok.status).toBe(200) // 매개변수가 붙은 JSON은 통과

    // 시험이 시각 변화를 볼 수 있는지: 세션을 읽은 200은 시각을 바꾼다
    expect((await sessionRow(device.token))!.lastUsedAt.getTime()).toBeGreaterThan(before)
  })

  it('[AC-3.2] 본문 없는 로그아웃도 JSON 헤더가 없으면 415다', async () => {
    const { device } = await freshDeviceAMinuteLater()
    const headers = writeHeaders(device)
    delete headers['content-type']

    // 모든 기기 로그아웃도 같다 — requireCsrf는 JSON을 다시 보지 않아 바깥 originCheck가 맡는다(#111 리뷰 [5])
    for (const path of ['/api/v2/auth/logout', '/api/v2/auth/logout-all']) {
      const res = await app.request(path, { method: 'POST', headers }, env)
      expect(res.status, path).toBe(415)
      expect(((await res.json()) as ErrorBody).error.code).toBe('UNSUPPORTED_MEDIA_TYPE')
    }
    // 로그아웃은 세션을 취소하지 않았다(로그아웃은 원래 마지막 사용 시각을 바꾸지 않아 취소 여부로 본다)
    expect((await sessionRow(device.token))?.revokedAt).toBeNull()
  })

  it('[AC-3.3] 끝난 세션 쿠키를 가져오면 401과 함께 쿠키와 사이트 자료를 지운다', async () => {
    const device = await loginAs(await createStudent())
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + Number(env.SESSION_ABSOLUTE_SECONDS) * 1000 + 1000)

    const withCookie = await app.request('/api/v2/me', { headers: { cookie: device.cookie } }, env)
    const withoutCookie = await app.request('/api/v2/me', {}, env)

    expect(withCookie.status).toBe(401)
    expect(((await withCookie.json()) as ErrorBody).error.code).toBe('UNAUTHORIZED')
    expect(withCookie.headers.get('clear-site-data')).toBe('"cache", "cookies", "storage"')
    const cleared = withCookie.headers
      .getSetCookie()
      .find((c) => c.startsWith(`${SESSION_COOKIE}=`))
    expect(cleared).toMatch(/Max-Age=0/i)

    expect(withoutCookie.status).toBe(401)
    expect(withoutCookie.headers.get('clear-site-data')).toBeNull()
    expect(withoutCookie.headers.getSetCookie()).toHaveLength(0)
  })
})

describe('같은 404 (I6, BR-106)', () => {
  beforeAll(async () => {
    await env.DB.exec(
      'CREATE TABLE IF NOT EXISTS test_owned_105 (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, body TEXT NOT NULL)',
    )
  })

  it('[I6] 남의 자료와 없는 자료의 404는 요청 번호 말고는 같다', async () => {
    const { a, b } = await twoStudents()
    const itemId = `item-${crypto.randomUUID()}`
    await env.DB.prepare('INSERT INTO test_owned_105 (id, user_id, body) VALUES (?, ?, ?)')
      .bind(itemId, a.userId, CANARY)
      .run()

    const get = (device: typeof a, id: string) =>
      testApp.request(
        '/api/v2/test/owned',
        { headers: { cookie: device.cookie, 'x-item-id': id } },
        env,
      )

    const mine = await get(a, itemId)
    const others = await get(b, itemId)
    const missing = await get(b, `item-${crypto.randomUUID()}`)

    expect(mine.status).toBe(200) // 시험이 진짜로 자료를 만들었는지(우연한 404가 아님)
    expect(others.status).toBe(404)
    expect(missing.status).toBe(404)

    const strip = async (res: Response) => {
      const body = (await res.json()) as ErrorBody
      return { ...body.error, request_id: undefined }
    }
    const othersBody = await strip(others)
    expect(othersBody).toEqual(await strip(missing))
    expect(othersBody.code).toBe('NOT_FOUND')
    expect(JSON.stringify(othersBody)).not.toContain(CANARY)
    expect([...others.headers.keys()].sort()).toEqual([...missing.headers.keys()].sort())
  })
})

describe('기록 (DC-21, I1)', () => {
  it('[AC-5.1] log()에 허락되지 않은 키를 넘기면 그 키는 기록에 남지 않는다', () => {
    const lines = captureConsole()

    log({
      request_id: 'r_0000000000000000',
      route: 'POST /api/v2/auth/logout',
      status: 500,
      result: 'INTERNAL',
      ms: 3,
      // 아래는 허락되지 않은 키 — 타입도 막지만, 실수로 넘겨도 버려야 한다
      ...({
        text: CANARY,
        body: CANARY,
        user_id: 'u-1',
        email: 'a@example.com',
        message: CANARY,
      } as object),
    })
    log({ result: CANARY as 'INTERNAL', route: CANARY }) // 허락 키라도 값이 틀 모양이 아니면 버림

    expect(lines).toHaveLength(2)
    const first = JSON.parse(lines[0]) as Record<string, unknown>
    expect(Object.keys(first).every((k) => LOG_KEYS.includes(k))).toBe(true)
    expect(first).toMatchObject({
      request_id: 'r_0000000000000000',
      status: 500,
      result: 'INTERNAL',
    })
    for (const line of lines) {
      expect(line).not.toContain('카나리')
      expect(line).not.toContain('u-1')
      expect(line).not.toContain('example.com')
    }
  })

  it('[AC-5.2] 로그인 실패 리디렉트는 결과 코드가 OK가 아니다', async () => {
    const lines = captureConsole()
    const callback = '/api/v2/auth/google/callback'

    const cancelled = await app.request(`${callback}?error=access_denied`, {}, env)
    const invalid = await app.request(`${callback}?code=c&state=s`, {}, env) // 시작 쿠키 없음

    expect([cancelled.status, invalid.status]).toEqual([302, 302])
    const results = lines.map((l) => JSON.parse(l) as { result?: string; route?: string })
    expect(results).toMatchObject([
      { route: `GET ${callback}`, result: 'GOOGLE_CANCELLED' },
      { route: `GET ${callback}`, result: 'GOOGLE_INVALID_STATE' },
    ])
    for (const line of lines) expect(line).not.toContain('code=') // 쿼리는 남기지 않음
  })

  it('[AC-5.2] 요청마다 기록 한 줄이고 경로는 틀 모양만 남는다', async () => {
    const lines = captureConsole()

    const me = await app.request('/api/v2/me', {}, env)
    const missing = await app.request('/api/v2/zz-not-listed/123?q=xyz', {}, env)

    expect(lines).toHaveLength(2)
    const [meLine, missingLine] = lines.map((l) => JSON.parse(l) as Record<string, unknown>)
    expect(meLine).toMatchObject({
      request_id: me.headers.get('x-request-id'),
      route: 'GET /api/v2/me',
      status: 401,
      result: 'UNAUTHORIZED',
    })
    expect(typeof meLine.ms).toBe('number')
    expect(missingLine).toMatchObject({
      route: 'NOT_FOUND',
      status: 404,
      request_id: missing.headers.get('x-request-id'),
    })
    expect(lines[1]).not.toContain('zz-not-listed')
    // 요청 번호는 무작위 16진수(0-9a-f)라 'abc'면 우연히 들어 있어 깨졌다(#222). xyz는 16진수에 없고, 기록 칸(error_name)의 영문자 모양은 똑같이 지나간다
    expect(lines[1]).not.toContain('xyz')
    for (const line of lines.map((l) => JSON.parse(l) as object)) {
      expect(Object.keys(line).every((k) => LOG_KEYS.includes(k))).toBe(true)
    }
  })

  it('[I1] 학생 글을 보낸 요청이 실패해도 응답과 기록에 그 글이 없다', async () => {
    const lines = captureConsole()
    const device = await loginAs(await createStudent())
    const encoded = encodeURIComponent(CANARY)

    const responses = await Promise.all([
      testApp.request('/api/v2/test/boom', {}, env), // 500: 오류 메시지에 글
      testApp.request(
        '/api/v2/test/echo',
        {
          method: 'POST',
          headers: writeHeaders(device),
          body: JSON.stringify({ text: 'ok', extra: CANARY }),
        },
        env,
      ), // 422: 모르는 칸
      testApp.request(
        '/api/v2/test/echo',
        {
          method: 'POST',
          headers: writeHeaders(device),
          body: JSON.stringify({ text: { nested: CANARY } }),
        },
        env,
      ), // 422: 모양 틀림
      testApp.request(
        '/api/v2/test/echo',
        { method: 'POST', headers: writeHeaders(device), body: CANARY },
        env,
      ), // 422: JSON 아님
      app.request(`/api/v2/zz-${encoded}?q=${encoded}`, {}, env), // 404: 주소에 글
      app.request(
        '/api/v2/auth/logout',
        { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'text/plain' }, body: CANARY },
        env,
      ), // 415
    ])

    expect(responses.map((r) => r.status)).toEqual([500, 422, 422, 422, 404, 415])
    const bodies = await Promise.all(responses.map((r) => r.text()))
    expect(lines.length).toBeGreaterThanOrEqual(responses.length)
    for (const text of [...bodies, ...lines]) {
      expect(text).not.toContain('카나리')
      expect(text).not.toContain(encoded)
    }
  })
})

describe('입력 검사 (5-1 8번)', () => {
  it('[AC-6.1] 모르는 칸이 있으면 422이고 응답에 받은 값이 없다', async () => {
    const device = await loginAs(await createStudent())
    const post = (body: string) =>
      testApp.request(
        '/api/v2/test/echo',
        { method: 'POST', headers: writeHeaders(device), body },
        env,
      )

    const unknown = await post(JSON.stringify({ text: 'ok', extra: CANARY }))
    const wrongType = await post(JSON.stringify({ text: 7731 }))
    const notJson = await post(CANARY)
    const ok = await post(JSON.stringify({ text: 'ok' }))

    expect(ok.status).toBe(200)
    expect(unknown.status).toBe(422)
    const unknownBody = (await unknown.json()) as ErrorBody
    expect(unknownBody.error.code).toBe('INVALID_INPUT')
    expect(unknownBody.error.fields).toEqual([{ field: 'extra', rule: 'unrecognized_keys' }])

    expect(wrongType.status).toBe(422)
    const wrongText = await wrongType.text()
    expect((JSON.parse(wrongText) as ErrorBody).error.fields).toEqual([
      { field: 'text', rule: 'invalid_type' },
    ])
    expect(wrongText).not.toContain('7731')

    expect(notJson.status).toBe(422)
    expect(((await notJson.json()) as ErrorBody).error.fields).toEqual([
      { field: '(body)', rule: 'invalid_json' },
    ])
  })
})

describe('운영 점검 자리 (API-26)', () => {
  it('[AC-7.1] 운영 점검은 학생 세션이 아니라 전용 토큰으로만 열린다', async () => {
    const device = await loginAs(await createStudent())
    const withToken = { ...env, OPS_HEALTH_TOKEN: 'ops-token-for-test' }
    const get = (headers: Record<string, string>, bindings: object = withToken) =>
      app.request('/api/v2/ops/health', { headers }, bindings)

    const cases: [string, Response][] = [
      ['토큰 없음', await get({})],
      ['학생 세션', await get({ cookie: device.cookie })],
      ['틀린 토큰', await get({ 'x-ops-token': 'ops-token-for-tesT' })],
      ['비밀값이 없는 환경', await get({ 'x-ops-token': '' }, env)],
      ['비밀값이 없는 환경 + 아무 값', await get({ 'x-ops-token': 'undefined' }, env)],
    ]
    for (const [name, res] of cases) {
      expect(res.status, name).toBe(401)
      expect(((await res.json()) as ErrorBody).error.code, name).toBe('UNAUTHORIZED')
    }

    const ok = await get({ 'x-ops-token': 'ops-token-for-test' })
    expect(ok.status).toBe(200)
    expect(ok.headers.get('cache-control')).toBe('no-store')
  })
})

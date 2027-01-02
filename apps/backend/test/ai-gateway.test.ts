// 스펙 17 — 밖으로 나가는 한 곳(I7·I12). 진짜 로컬 D1 + 가짜 OpenAI(fetch만 바꿈).
import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { callAI, type GatewayCtx } from '../src/aiGateway/gateway'
import { OUTPUTS, type CallKind } from '../src/aiGateway/schemas'
import { createApp } from '../src/app/create-app'
import { CONSENT_VERSION } from '../src/consent/consent'
import { LIMITS } from '../src/limits/usage'
import { readErrors24h } from '../src/ops/ops.repo'
import { dayKst } from '../src/shared/clock'
import { CANARY } from './helpers'
import { count, DB, run, uuid } from './rows'

const NOW = Date.UTC(2027, 0, 15, 3) // 한국 2027-01-15 12:00
const TODAY = '2027-01-15'
// 학생 글이 없는 재료라 sources도 비어 있다. 학생 글이 있을 때의 확인은 ai-context.test.ts
const REQ = {
  kind: 'turn',
  instructions: '합성 지침',
  input: '{"recent":[]}',
  sources: [],
} as const
const KEY = 'test'.repeat(8)

const TURN = {
  ack: '',
  question: '그때 무엇을 먼저 해 보셨어요?',
  target_slot: 'action',
  slot_assignments: [{ part: '12.1', slot: 'trigger' }],
  caution_item: null,
}

// ───── 가짜 OpenAI ─────
const aiBody = (text: string, over: Record<string, unknown> = {}) => ({
  status: 'completed',
  output: [
    { type: 'reasoning', summary: [] },
    { type: 'message', content: [{ type: 'output_text', text }] },
  ],
  usage: { input_tokens: 10, output_tokens: 5 },
  ...over,
})
const fetchMock = vi.fn<typeof fetch>()
const aiSays = (body: unknown, status = 200) =>
  fetchMock.mockImplementation(async () => Response.json(body, { status }))

beforeEach(async () => {
  fetchMock.mockReset()
  aiSays(aiBody(JSON.stringify(TURN)))
  vi.stubGlobal('fetch', fetchMock)
  await run('DELETE FROM ai_usage_total')
  await run('INSERT OR REPLACE INTO settings (id, ai_calls_enabled) VALUES (1, 1)')
})
afterEach(() => vi.unstubAllGlobals())

// ───── 재료 ─────
async function student(version = CONSENT_VERSION) {
  const id = uuid()
  await run(
    `INSERT INTO users (id, google_sub, ai_consent_version, ai_consent_at, created_at) VALUES (?, ?, ?, ?, ?)`,
    id,
    `sub-${id}`,
    version,
    NOW,
    NOW,
  )
  return id
}
const ctx = (userId: string, over: Partial<GatewayCtx['env']> = {}, now = NOW): GatewayCtx => ({
  env: { ...env, AI_MODE: 'openai', OPENAI_API_KEY: KEY, ...over },
  userId,
  now,
})
const used = (userId: string, n: number, day = TODAY) =>
  run('INSERT INTO ai_usage (user_id, day_kst, count) VALUES (?, ?, ?)', userId, day, n)
const usedTotal = (n: number, day = TODAY) =>
  run('INSERT INTO ai_usage_total (day_kst, count) VALUES (?, ?)', day, n)
const studentCount = async (userId: string, day = TODAY) =>
  (await DB.prepare('SELECT count FROM ai_usage WHERE user_id = ? AND day_kst = ?')
    .bind(userId, day)
    .first<number>('count')) ?? 0
const totalCount = async (day = TODAY) =>
  (await DB.prepare('SELECT count FROM ai_usage_total WHERE day_kst = ?')
    .bind(day)
    .first<number>('count')) ?? 0

// 한 표를 읽을 때만 고장 나는 DB. 나머지 SQL은 진짜 D1로 간다
const brokenDb = (pattern: RegExp) =>
  new Proxy(DB, {
    get(target, prop) {
      if (prop === 'prepare') {
        return (sql: string) => {
          if (pattern.test(sql)) throw new Error(`D1_ERROR ${CANARY}`)
          return target.prepare(sql)
        }
      }
      const value = Reflect.get(target, prop)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })

// 막힌 호출은 세 가지가 함께 참이다: 이유가 맞고, 외부 호출 0번, 세지 않음
async function expectBlocked(c: GatewayCtx, reason: string, limit?: string) {
  const before = [await studentCount(c.userId), await totalCount()]
  expect(await callAI(c, REQ)).toEqual({ ok: false, reason, ...(limit && { limit }) })
  expect(fetchMock).not.toHaveBeenCalled()
  expect([await studentCount(c.userId), await totalCount()]).toEqual(before)
}

const sent = () => {
  const [url, init] = fetchMock.mock.calls[0]
  return { url: String(url), init: init!, body: JSON.parse(init!.body as string) }
}

describe('부르기 전 확인', () => {
  it('[AC-17.11] 다 통과하면 OpenAI를 한 번 부르고 학생·전체 수가 1씩 는다', async () => {
    const u = await student()
    expect(await callAI(ctx(u), REQ)).toEqual({ ok: true, output: TURN })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect([await studentCount(u), await totalCount()]).toEqual([1, 1])
  })

  it('[I7] 동의 기록을 읽다 실패하면 OpenAI를 부르지 않는다', async () => {
    const u = await student()
    await expectBlocked(ctx(u, { DB: brokenDb(/\busers\b/) }), 'consent_unavailable')
  })

  it('[I7] 동의서 판이 옛것(ai_consent_version ≠ CONSENT_VERSION)이면 OpenAI를 한 번도 부르지 않고 403이다', async () => {
    const old = await student('2020-01-01')
    for (const userId of [old, uuid()]) {
      const app = createApp((api) => {
        api.post('/t', async (c) => c.json(await callAI(ctx(userId), REQ)))
      })
      const res = await app.request(
        '/api/v2/t',
        {
          method: 'POST',
          headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
          body: '{}',
        },
        env,
      )
      expect(res.status).toBe(403)
      expect(await res.json()).toMatchObject({
        error: {
          code: 'CONSENT_NEEDED',
          message: '동의 내용이 바뀌었어요. 새 내용을 확인해 주세요.',
        },
      })
    }
    expect(fetchMock).not.toHaveBeenCalled()
    expect([await studentCount(old), await totalCount()]).toEqual([0, 0])
  })

  it('[AC-17.3] 비상 스위치를 읽다 실패하면 꺼진 것으로 본다', async () => {
    await expectBlocked(ctx(await student(), { DB: brokenDb(/\bsettings\b/) }), 'switch_off')
  })

  it('[AC-17.3] 비상 스위치가 0이거나 줄이 없으면 부르지 않고, 다시 켜면 바로 부른다', async () => {
    const u = await student()
    await run('UPDATE settings SET ai_calls_enabled = 0')
    await expectBlocked(ctx(u), 'switch_off')
    await run('DELETE FROM settings')
    await expectBlocked(ctx(u), 'switch_off')
    await run('INSERT INTO settings (id, ai_calls_enabled) VALUES (1, 1)')
    expect(await callAI(ctx(u), REQ)).toMatchObject({ ok: true })
  })

  it('[AC-17.4] 열쇠가 없거나 AI_MODE가 모르는 값이면 부르지도 세지도 않는다', async () => {
    const u = await student()
    await expectBlocked(ctx(u, { OPENAI_API_KEY: undefined }), 'provider_down')
    await expectBlocked(ctx(u, { OPENAI_API_KEY: '' }), 'provider_down')
    await expectBlocked(ctx(u, { AI_MODE: 'opneai' as never }), 'provider_down')
  })
})

describe('호출 한도', () => {
  it('[I12] 하루 50번째 다음 턴은 OpenAI를 부르지 않고 한도 안내를 돌려준다', async () => {
    const u = await student()
    await used(u, 49)
    expect(await callAI(ctx(u), REQ)).toMatchObject({ ok: true }) // 50번째는 된다
    fetchMock.mockClear()
    await expectBlocked(ctx(u), 'limit', 'student_day')
    expect(await studentCount(u)).toBe(50)
  })

  it('[I12] 전체 하루 한도에 닿으면 학생 한도가 남아도 부르지 않는다', async () => {
    await usedTotal(299)
    expect(await callAI(ctx(await student()), REQ)).toMatchObject({ ok: true }) // 300번째
    fetchMock.mockClear()
    await expectBlocked(ctx(await student()), 'limit', 'total_day')
    expect(await totalCount()).toBe(300)
  })

  it('[I12] 그달 8,000번에 닿으면 새 날짜의 첫 호출도 부르지 않는다', async () => {
    for (let d = 1; d <= 14; d++) await usedTotal(571, `2027-01-${String(d).padStart(2, '0')}`)
    await run(`UPDATE ai_usage_total SET count = 576 WHERE day_kst = '2027-01-01'`) // 합 7,999
    await usedTotal(5_000, '2026-12-31') // 지난달은 세지 않는다
    const u = await student()
    expect(await callAI(ctx(u), REQ)).toMatchObject({ ok: true }) // 8,000번째
    fetchMock.mockClear()
    await expectBlocked(ctx(await student()), 'limit', 'total_month') // 오늘 줄이 있을 때
    await run('DELETE FROM ai_usage_total WHERE day_kst = ?', TODAY)
    await run(`UPDATE ai_usage_total SET count = 577 WHERE day_kst = '2027-01-01'`) // 합 8,000
    await expectBlocked(ctx(await student()), 'limit', 'total_month') // 오늘 첫 줄일 때
    expect(await count('ai_usage_total', 'day_kst = ?', TODAY)).toBe(0)
  })

  it('[AC-17.7] 학생 한도에서 막히면 전체 사용 수가 늘지 않는다', async () => {
    const u = await student()
    await used(u, LIMITS.studentDay)
    await usedTotal(120)
    await expectBlocked(ctx(u), 'limit', 'student_day')
    expect(await totalCount()).toBe(120)
  })

  it('[I12] 마지막 한 자리를 두 요청이 동시에 노리면 하나만 통과한다', async () => {
    const passed = (rs: { ok: boolean }[]) => rs.filter((r) => r.ok).length
    // 학생의 마지막 한 자리
    const u = await student()
    await used(u, 49)
    expect(passed(await Promise.all([1, 2, 3].map(() => callAI(ctx(u), REQ))))).toBe(1)
    expect([await studentCount(u), await totalCount()]).toEqual([50, 1])
    // 전체의 마지막 한 자리(서로 다른 학생)
    await run('UPDATE ai_usage_total SET count = 299')
    const [a, b] = [await student(), await student()]
    fetchMock.mockClear()
    expect(passed(await Promise.all([a, b].map((id) => callAI(ctx(id), REQ))))).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await totalCount()).toBe(300)
    expect((await studentCount(a)) + (await studentCount(b))).toBe(1)
  })

  it('[AC-17.9] 하루는 한국 자정에 바뀐다', async () => {
    expect(dayKst(Date.UTC(2027, 0, 31, 14, 59, 59, 999))).toBe('2027-01-31')
    expect(dayKst(Date.UTC(2027, 0, 31, 15))).toBe('2027-02-01')
    const u = await student()
    await used(u, 50, '2027-01-31')
    const late = ctx(u, {}, Date.UTC(2027, 0, 31, 14, 59))
    expect(await callAI(late, REQ)).toEqual({ ok: false, reason: 'limit', limit: 'student_day' })
    const next = ctx(u, {}, Date.UTC(2027, 0, 31, 15))
    expect(await callAI(next, REQ)).toMatchObject({ ok: true })
    expect(await studentCount(u, '2027-02-01')).toBe(1)
  })

  it('[AC-17.9] 실패한 호출도 세고, 예약하다 실패하면 부르지 않는다', async () => {
    const u = await student()
    aiSays({}, 500)
    await callAI(ctx(u), REQ)
    expect([await studentCount(u), await totalCount()]).toEqual([1, 1])
    fetchMock.mockClear()
    await expectBlocked(ctx(u, { DB: brokenDb(/\bai_usage\b/) }), 'limit_unavailable')
  })
})

describe('부르기', () => {
  it('[AC-17.10] 요청 본문에 user_id·이메일이 없다', async () => {
    const u = await student()
    await callAI(ctx(u), REQ)
    const { init } = sent()
    const all = JSON.stringify([init.body, [...new Headers(init.headers)]])
    for (const secret of [u, `sub-${u}`, 'user_id', 'email', '@']) expect(all).not.toContain(secret)
    expect(init.body).not.toContain(KEY)
  })

  it('[AC-17.11] 요청 본문에 store: false·reasoning.effort·출력 상한·엄격한 모양이 늘 들어 있다', async () => {
    await callAI(ctx(await student()), REQ)
    const { url, init, body } = sent()
    expect(url).toBe('https://api.openai.com/v1/responses')
    expect(init.redirect).toBe('manual') // 학생 글이 다른 주소로 따라가지 않게
    expect(body).toMatchObject({
      model: 'gpt-6-luna',
      store: false,
      reasoning: { effort: 'none' },
      max_output_tokens: 600,
      instructions: REQ.instructions,
      input: REQ.input,
      text: { format: { type: 'json_schema', name: 'turn', strict: true } },
    })
    expect(body.stream).toBeUndefined()
    const { schema } = body.text.format
    expect(schema.$schema).toBeUndefined()
    expect(schema.additionalProperties).toBe(false)
    expect(schema.required.sort()).toEqual(Object.keys(TURN).sort())
    const item = schema.properties.slot_assignments.items
    expect([item.additionalProperties, item.required]).toEqual([false, ['part', 'slot']])
  })

  it('[AC-17.17] 모든 호출 종류의 요청 본문 model은 늘 루나다', async () => {
    const kinds = Object.keys(OUTPUTS) as CallKind[]
    expect(kinds.length).toBeGreaterThan(0)
    // 환경 변수나 요청에 다른 모델을 끼워 넣어도 바뀌지 않는다
    const otherModel = { OPENAI_MODEL: 'other-model', AI_MODEL: 'other-model' } as never
    for (const kind of kinds) {
      fetchMock.mockClear()
      await callAI(ctx(await student(), otherModel), {
        ...REQ,
        kind,
        model: 'other-model',
      } as never)
      expect(sent().body.model).toBe('gpt-6-luna')
      expect(sent().init.body).not.toContain('other-model')
    }
  })

  it(
    '[AC-17.12] 머리말이 늦든 본문이 늦든 4초에 끊고 늦음을 돌려준다',
    { timeout: 15_000 },
    async () => {
      const onAbort = (init: RequestInit | undefined, f: (e: unknown) => void) =>
        init!.signal!.addEventListener('abort', () => f(init!.signal!.reason))
      const slowHeader: typeof fetch = (_, init) => new Promise((_ok, no) => onAbort(init, no))
      const slowBody: typeof fetch = async (_, init) =>
        new Response(new ReadableStream({ start: (s) => onAbort(init, (e) => s.error(e)) }))
      for (const slow of [slowHeader, slowBody]) {
        fetchMock.mockReset()
        fetchMock.mockImplementation(slow)
        const start = Date.now()
        expect(await callAI(ctx(await student()), REQ)).toEqual({ ok: false, reason: 'timeout' })
        expect(Date.now() - start).toBeGreaterThanOrEqual(3_900)
        expect(Date.now() - start).toBeLessThan(5_000)
        expect(fetchMock).toHaveBeenCalledTimes(1)
      }
    },
  )

  const err = (code: string | null, type = 'x') => ({ error: { code, type, message: CANARY } })
  const text = (t: string) => aiBody(t)
  const cases: [string, unknown, number, string][] = [
    ['열쇠 틀림', err(null), 401, 'auth_error'],
    ['잔액 없음', err('credit_balance_exhausted'), 429, 'provider_down'],
    ['지출 한도', err('project_spend_limit_exceeded'), 429, 'provider_down'],
    ['잔액(종류로만 옴)', err(null, 'insufficient_quota'), 429, 'provider_down'],
    ['잠깐 몰림', err('slow_down', 'rate_limit_error'), 429, 'error'],
    ['모양 거절', err('invalid_json_schema'), 400, 'error'],
    ['권한 없음', err(null), 403, 'error'],
    ['모델 이름 틀림', err(null), 404, 'error'],
    ['서버 오류', err(null), 500, 'error'],
    ['다른 주소로 보냄', {}, 302, 'error'],
    ['응답이 실패 상태', { ...text(CANARY), status: 'failed' }, 200, 'error'],
    ['말로 답함', text(CANARY), 200, 'shape'],
    ['칸이 빠짐', text(JSON.stringify({ ...TURN, ack: undefined })), 200, 'shape'],
    ['모르는 칸이 있음', text(JSON.stringify({ ...TURN, answer: CANARY })), 200, 'shape'],
    ['길이 초과로 잘림', { ...text(JSON.stringify(TURN)), status: 'incomplete' }, 200, 'shape'],
    [
      '거절',
      aiBody('', {
        output: [{ type: 'message', content: [{ type: 'refusal', refusal: CANARY }] }],
      }),
      200,
      'shape',
    ],
  ]
  it.each(cases)(
    '[AC-17.14] 실패는 고정 이유로만 돌려주고 다시 부르지 않는다: %s',
    async (_name, body, status, reason) => {
      aiSays(body, status)
      expect(await callAI(ctx(await student()), REQ)).toEqual({ ok: false, reason })
      expect(fetchMock).toHaveBeenCalledTimes(1) // AC-17.13
    },
  )

  it('[AC-34.9] 실패는 이유마다 고정 코드로 세고 성공은 세지 않는다', async () => {
    await run('DELETE FROM daily_counts')
    const u = await student()
    await callAI(ctx(u), REQ)
    for (const [, body, status] of cases) {
      aiSays(body, status)
      await callAI(ctx(u), REQ)
    }
    const expected: Record<string, number> = {}
    for (const [, , , reason] of cases) {
      const code = `AI_${reason.toUpperCase()}`
      expected[code] = (expected[code] ?? 0) + 1
    }
    expect(await readErrors24h(DB, NOW)).toEqual(expected)
  })

  it('[AC-34.9] 열쇠가 없거나 AI_MODE가 openai가 아니면 AI_NOT_CONFIGURED로 센다', async () => {
    await run('DELETE FROM daily_counts')
    const u = await student()
    for (const over of [{ OPENAI_API_KEY: undefined }, { AI_MODE: 'off' as never }])
      expect(await callAI(ctx(u, over), REQ)).toEqual({ ok: false, reason: 'provider_down' })
    expect(await readErrors24h(DB, NOW)).toEqual({ AI_NOT_CONFIGURED: 2 })
  })

  it('[AC-34.9] 오류를 세다 실패해도 돌려주는 이유는 같다', async () => {
    aiSays(err(null), 401)
    const broken = ctx(await student(), { DB: brokenDb(/daily_counts/) })
    expect(await callAI(broken, REQ)).toEqual({ ok: false, reason: 'auth_error' })
  })

  it('[AC-17.14] 연결 실패와 JSON이 아닌 응답은 error다', async () => {
    fetchMock.mockRejectedValue(new TypeError(CANARY))
    expect(await callAI(ctx(await student()), REQ)).toEqual({ ok: false, reason: 'error' })
    fetchMock.mockImplementation(async () => new Response(`<html>${CANARY}`))
    expect(await callAI(ctx(await student()), REQ)).toEqual({ ok: false, reason: 'error' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('[AC-17.15] AI가 말로 답하거나 오류 글을 줘도 응답과 로그에 그 글이 없다', async () => {
    const u = await student()
    const lines: unknown[] = []
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...a) => void lines.push(...a))
    }
    const app = createApp((api) => {
      api.get('/t', async (c) =>
        c.json(await callAI(ctx(u), { ...REQ, input: JSON.stringify(CANARY) })),
      )
    })
    for (const [, body, status] of cases) {
      aiSays(body, status)
      const res = await app.request('/api/v2/t', {}, env)
      expect(res.status).toBe(200) // 500이면 글이 없는 것이 당연해 아무것도 증명하지 못한다
      expect(await res.text()).not.toContain('카나리')
    }
    vi.restoreAllMocks()
    expect(lines.length).toBe(cases.length) // 요청마다 기록 한 줄은 있다
    expect(JSON.stringify(lines)).not.toContain('카나리')
  })

  it('[AC-17.16] mock은 밖으로 나가지 않지만 스위치·동의·한도는 같은 길을 지난다', async () => {
    const mock = { AI_MODE: 'mock', OPENAI_API_KEY: undefined } as const
    const u = await student()
    const result = await callAI(ctx(u, mock), REQ)
    expect(result).toMatchObject({ ok: true, output: { slot_assignments: [], caution_item: null } })
    expect(fetchMock).not.toHaveBeenCalled()
    expect([await studentCount(u), await totalCount()]).toEqual([1, 1])
    await run('UPDATE ai_usage SET count = 50 WHERE user_id = ?', u)
    await expectBlocked(ctx(u, mock), 'limit', 'student_day')
    await expect(callAI(ctx(await student('2020-01-01'), mock), REQ)).rejects.toThrow('consent')
    await run('UPDATE settings SET ai_calls_enabled = 0')
    await expectBlocked(ctx(await student(), mock), 'switch_off')
  })
})

// 운영 점검 API-26 — 스펙 34, 진짜 로컬 D1에서(DC-22, I1). 학생 글은 합성만(D-048-4).
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app/create-app'
import { expiresAt } from '../src/cleanup/expiry'
import { KeyError, makeCanary } from '../src/crypto/canary'
import { claimAlert, readErrors24h } from '../src/ops/ops.repo'
import { countError } from '../src/ops/report-error'
import { CANARY, createStudent, loginAs } from './helpers'
import { DB, count, message, run, talk } from './rows'

const TOKEN = 'test'.repeat(8)
const HOUR = 3_600_000
const DAY = 24 * HOUR
const NOW = Date.UTC(2027, 0, 15, 0) // 한국 2027-01-15 09:00, 아침 점검 시각
const app = createApp()

const call = (headers: Record<string, string> = { 'x-ops-token': TOKEN }, over = {}) =>
  app.request(`/api/v2/ops/health`, { headers }, { ...env, OPS_HEALTH_TOKEN: TOKEN, ...over })
const health = async (over = {}) => {
  const res = await call(undefined, over)
  expect(res.status).toBe(200)
  return (await res.json()) as Record<string, unknown>
}
const beat = (job: string, at: number | null, n: number | null = null) =>
  run('UPDATE ops_heartbeat SET last_at = ?, last_count = ? WHERE job = ?', at, n, job)
const canary = async (key: string) =>
  run(
    `INSERT OR REPLACE INTO key_canaries (key_version, canary_enc, created_at) VALUES ('v1', ?, ?)`,
    await makeCanary(key),
    NOW,
  )
const newKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))

const logged: string[] = []
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  for (const table of ['users', 'ai_usage_total', 'key_canaries', 'daily_counts'])
    await run(`DELETE FROM ${table}`)
  await run('UPDATE ops_heartbeat SET last_at = NULL, last_count = NULL')
  await run('INSERT OR REPLACE INTO settings (id, ai_calls_enabled) VALUES (1, 0)')
  logged.length = 0
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const)
    vi.spyOn(console, level).mockImplementation((...a) => void logged.push(a.map(String).join(' ')))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('API-26 /ops/health', () => {
  it('[AC-34.1] 아무 일도 없던 서버는 정해진 칸만 돌려준다', async () => {
    expect(await health()).toEqual({
      cleanup_age_min: null,
      expired_talks: 0,
      canary_ok: false,
      ai_auth_errors_24h: 0,
      ai_enabled: 0,
      ai_yesterday: { calls: 0, fail: 0, fallback: 0 },
      errors_24h: {},
    })
  })

  it('[AC-34.2] 토큰이 없거나 틀리면 401이다', async () => {
    const { cookie } = await loginAs(await createStudent())
    const noDb = {
      DB: {
        prepare: () => {
          throw new Error('DB를 읽었다')
        },
      },
    }
    for (const headers of [{}, { cookie }, { 'x-ops-token': `${TOKEN}x` }] as Record<
      string,
      string
    >[]) {
      const res = await call(headers, noDb)
      expect(res.status).toBe(401)
      expect(await res.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } })
    }
  })

  it('[I1] ops/health 응답에 학생 번호·글이 없다', async () => {
    const u = await createStudent()
    const t = await talk(u, { question_code: 'q_canary', created_at: NOW - 30 * DAY })
    const m = await message(t, u)
    await run(`INSERT INTO ai_usage (user_id, day_kst, count) VALUES (?, '2027-01-14', 3)`, u)
    await beat('cleanup', NOW - HOUR, 2)

    const res = await call()
    const out = (await res.text()) + JSON.stringify([...res.headers]) + logged.join('\n')
    expect(out).toContain('"expired_talks":1') // 학생 자료를 실제로 센 응답이다
    for (const secret of [u, t, m, 'q_canary', 'v1:', TOKEN]) expect(out).not.toContain(secret)
  })

  it('[I1] 숫자를 읽다 오류가 나면 500이고 오류 글이 응답·기록에 없다', async () => {
    const DB = {
      prepare: () => {
        throw new TypeError(CANARY)
      },
    }
    const res = await call(undefined, { DB })
    expect(res.status).toBe(500)
    expect((await res.text()) + logged.join('\n')).not.toContain(CANARY)
  })

  it('[AC-34.4] 마지막 청소 성공에서 지난 분을 돌려준다', async () => {
    await beat('cleanup', NOW - 181 * 60_000 - 59_000, 0)
    await beat('daily', NOW)
    expect((await health()).cleanup_age_min).toBe(181)
  })

  it('[AC-34.5] 끝난 지 1시간이 된 대화부터 밀린 대화로 센다', async () => {
    const u = await createStudent()
    const said = NOW - 20 * DAY
    await talk(u, { created_at: said - DAY, last_student_message_at: said })
    await talk(u, { created_at: said, last_student_message_at: NOW }) // 오래 전에 만들었지만 쉬는 대화
    const end = expiresAt(said)
    for (const [at, n] of [
      [end, 0],
      [end + HOUR - 1, 0],
      [end + HOUR, 1],
    ]) {
      vi.setSystemTime(at)
      expect((await health()).expired_talks).toBe(n)
    }
    expect(await count('talks')).toBe(2) // 세기만 한다
  })

  it('[AC-34.6] 열쇠 확인값이 안 풀리면 canary_ok만 false다', async () => {
    const key = newKey()
    await beat('cleanup', NOW)
    await canary(newKey())
    expect(await health({ TEXT_KEY_V1: key })).toMatchObject({
      canary_ok: false,
      cleanup_age_min: 0,
    })
    expect((await health({ TEXT_KEY_V1: '' })).canary_ok).toBe(false)
    await canary(key)
    expect((await health({ TEXT_KEY_V1: key })).canary_ok).toBe(true)
  })

  it('[AC-34.7] AI 숫자는 한국 날짜로 어제 줄이다', async () => {
    await run('UPDATE settings SET ai_calls_enabled = 1')
    for (const [day, n] of [
      ['2027-01-13', 1],
      ['2027-01-14', 42],
      ['2027-01-15', 7],
    ])
      await run(
        'INSERT INTO ai_usage_total (day_kst, count, fail_count, fallback_count) VALUES (?, ?, ?, ?)',
        day,
        n,
        Number(n) * 2,
        Number(n) * 3,
      )
    expect(await health()).toMatchObject({
      ai_enabled: 1,
      ai_yesterday: { calls: 42, fail: 84, fallback: 126 },
    })
    // UTC로는 아직 15일이지만 한국은 16일 0시다
    vi.setSystemTime(Date.UTC(2027, 0, 15, 15))
    expect(await health()).toMatchObject({ ai_yesterday: { calls: 7 } })
  })

  it('[AC-34.9] 지난 24시간의 오류를 코드별로 더하고, 그보다 오래된 시간은 빼고 센다', async () => {
    for (const [at, code] of [
      [NOW - 25 * HOUR, 'UNCAUGHT'], // 어제 08시 칸 → 빠짐
      [NOW - DAY, 'UNCAUGHT'],
      [NOW - 9 * HOUR - 1, 'AI_AUTH_ERROR'], // 한국 어제 23시
      [NOW - 9 * HOUR, 'AI_AUTH_ERROR'], // 한국 오늘 0시
      [NOW, 'UNCAUGHT'],
    ] as const)
      await countError(DB, code, at)
    await run(`INSERT INTO daily_counts (day_kst, name, n) VALUES ('2027-01-15', 'btn_skip', 9)`)
    expect(await health()).toMatchObject({
      errors_24h: { AI_AUTH_ERROR: 2, UNCAUGHT: 2 },
      ai_auth_errors_24h: 2,
    })
  })

  it('[AC-34.19] 점검이 늦게 돌아도 앞 점검 뒤의 오류가 빠지지 않는다', async () => {
    await countError(DB, 'AI_TIMEOUT', NOW + 20 * 60_000) // 어제 점검이 09:10에 돈 뒤인 09:20
    vi.setSystemTime(NOW + DAY + 65 * 60_000) // 오늘은 10:05에 돈다
    expect((await health()).errors_24h).toEqual({ AI_TIMEOUT: 1 })
  })

  it('[I1] 코드 모양이 아닌 글은 UNKNOWN으로만 센다', async () => {
    await countError(DB, CANARY, NOW)
    expect((await health()).errors_24h).toEqual({ UNKNOWN: 1 })
  })
})

describe('바로 알림', () => {
  const WEBHOOK = 'https://slack.invalid/hook'
  const fetchMock = vi.fn<typeof fetch>()
  const bad = createApp((api) => {
    api.get('/t500', () => {
      throw new TypeError(CANARY)
    })
    api.get('/t503', () => {
      throw new KeyError()
    })
  })
  // 시각은 시험마다 하루씩 띄운다: 같은 isolate가 기억하는 "마지막으로 보낸 때"가 시험끼리 섞이지 않게
  let day = 0
  const start = () => NOW + ++day * 30 * DAY
  // 응답을 먼저 받고, waitUntil에 맡긴 일이 끝나기를 기다린다
  async function hit(path: string, at: number, over: object = {}, headers = {}) {
    vi.setSystemTime(at)
    const ctx = createExecutionContext()
    const bindings = { ...env, APP_ENV: 'staging', SLACK_WEBHOOK_URL: WEBHOOK, ...over }
    const res = await bad.request(`/api/v2${path}?q=${CANARY}`, { headers }, bindings, ctx)
    const body = await res.text()
    await waitOnExecutionContext(ctx)
    return { status: res.status, body }
  }
  const sent = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init!.body as string))

  beforeEach(async () => {
    await run(`DELETE FROM ops_heartbeat WHERE job GLOB 'alert_*'`)
    fetchMock.mockReset().mockImplementation(async () => new Response('ok'))
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('[AC-34.20] 500이 나면 Slack에 결과 코드만 한 번 보낸다', async () => {
    const t = start()
    expect((await hit('/t500', t)).status).toBe(500)
    expect(String(fetchMock.mock.calls[0][0])).toBe(WEBHOOK)
    expect(sent()).toEqual([{ text: '[장애] UNCAUGHT (staging)' }])
  })

  it('[AC-34.21] 같은 코드는 10분 안에 다시 보내지 않고 건수는 모두 센다', async () => {
    const t = start()
    for (const at of [t, t + 1, t + 10 * 60_000 - 1]) await hit('/t500', at)
    await hit('/t503', t + 2) // 다른 코드는 따로 센다
    expect(sent().map((b) => b.text)).toEqual([
      '[장애] UNCAUGHT (staging)',
      '[장애] KEY_UNAVAILABLE (staging)',
    ])
    await hit('/t500', t + 10 * 60_000)
    expect(sent()).toHaveLength(3)
    expect(await readErrors24h(DB, t + HOUR)).toEqual({ KEY_UNAVAILABLE: 1, UNCAUGHT: 4 })
  })

  it('[AC-34.21] 다른 isolate가 방금 보냈으면 보내지 않고, 동시에 나도 하나만 차례를 얻는다', async () => {
    const t = start()
    const claims = await Promise.all([1, 2, 3].map(() => claimAlert(DB, 'UNCAUGHT', t, 600_000)))
    expect(claims.filter(Boolean)).toHaveLength(1)
    await hit('/t500', t + 1)
    expect(fetchMock).not.toHaveBeenCalled()
    await hit('/t500', t + 600_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('[AC-34.21] D1이 고장 나도 알리고, 그때도 10분에 한 번이다', async () => {
    const t = start()
    const broken = {
      DB: {
        prepare: () => {
          throw new Error(CANARY)
        },
      },
    }
    for (const at of [t, t + 1, t + 2]) expect((await hit('/t500', at, broken)).status).toBe(500)
    expect(sent()).toEqual([{ text: '[장애] UNCAUGHT (staging)' }])
  })

  it('[AC-34.21] D1이 답하지 않아도 알림은 간다', async () => {
    const stuck = { prepare: () => ({ bind: () => ({ run: () => new Promise(() => {}) }) }) }
    vi.setSystemTime(start())
    const bindings = { ...env, APP_ENV: 'staging', SLACK_WEBHOOK_URL: WEBHOOK, DB: stuck }
    const res = await bad.request('/api/v2/t500', {}, bindings, createExecutionContext())
    expect(res.status).toBe(500)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1), 4_000)
  })

  it('[AC-34.22] Slack 전송이 실패해도 응답은 그대로이고 다시 알리지 않는다', async () => {
    const quiet = await hit('/t500', start(), { SLACK_WEBHOOK_URL: undefined })
    for (const broken of [
      async () => Promise.reject(new Error(CANARY)),
      async () => new Response(CANARY, { status: 500 }),
    ]) {
      fetchMock.mockReset().mockImplementation(broken)
      logged.length = 0
      const res = await hit('/t500', start())
      const noId = (body: string) => body.replace(/r_[0-9a-f]{16}/, '')
      expect({ ...res, body: noId(res.body) }).toEqual({ ...quiet, body: noId(quiet.body) })
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(logged).toHaveLength(1) // 요청 기록 한 줄뿐이다
    }
  })

  it('[AC-34.22] 응답은 Slack을 기다리지 않는다', async () => {
    let release = () => {}
    fetchMock.mockImplementation(
      () => new Promise((done) => (release = () => done(new Response('ok')))),
    )
    vi.setSystemTime(start())
    const ctx = createExecutionContext()
    const bindings = { ...env, APP_ENV: 'staging', SLACK_WEBHOOK_URL: WEBHOOK }
    const res = await bad.request('/api/v2/t500', {}, bindings, ctx) // 기다린다면 여기서 멈춘다
    expect(res.status).toBe(500)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    release()
    await waitOnExecutionContext(ctx)
  })

  it('[I1] 알림 본문에 학생 번호·글·주소·오류 글이 없다', async () => {
    const device = await loginAs(await createStudent())
    await hit('/t500', start(), {}, { cookie: device.cookie, 'x-question-code': 'q_canary' })
    const [, init] = fetchMock.mock.calls[0]
    expect(JSON.stringify(sent())).toBe('[{"text":"[장애] UNCAUGHT (staging)"}]')
    expect(init!.headers).toEqual({ 'content-type': 'application/json' })
  })

  it('[AC-34.23] 주소가 없거나 로컬·시험이면 보내지 않고 세기만 한다', async () => {
    const t = start()
    for (const over of [
      { SLACK_WEBHOOK_URL: undefined },
      { APP_ENV: 'development' },
      { APP_ENV: 'test' },
    ])
      await hit('/t500', t, over)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await readErrors24h(DB, t)).toEqual({ UNCAUGHT: 3 })
  })

  it('[AC-34.20] 4xx는 세지도 알리지도 않는다', async () => {
    const t = start()
    expect((await hit('/none', t)).status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await readErrors24h(DB, t)).toEqual({})
  })
})

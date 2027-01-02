// 운영 점검 API-26 — 스펙 34, 진짜 로컬 D1에서(DC-22, I1). 학생 글은 합성만(D-048-4).
import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app/create-app'
import { expiresAt } from '../src/cleanup/expiry'
import { makeCanary } from '../src/crypto/canary'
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
  for (const table of ['users', 'ai_usage_total', 'key_canaries']) await run(`DELETE FROM ${table}`)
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
  it('[AC-34.1] 아무 일도 없던 서버는 정해진 일곱 칸만 돌려준다', async () => {
    expect(await health()).toEqual({
      cleanup_age_min: null,
      expired_talks: 0,
      canary_ok: false,
      ai_auth_errors_24h: 0,
      ai_enabled: 0,
      ai_yesterday: { calls: 0, fail: 0, fallback: 0 },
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

  it('[AC-34.9] 열쇠 거절은 24시간 안의 것만 센다', async () => {
    await beat('ai_auth_error', NOW - DAY + 1, 3)
    expect((await health()).ai_auth_errors_24h).toBe(3)
    await beat('ai_auth_error', NOW - DAY, 3)
    expect((await health()).ai_auth_errors_24h).toBe(0)
  })
})

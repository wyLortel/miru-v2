// 매시 청소(B-01)와 하루 정리(B-02) — 스펙 24, 진짜 로컬 D1에서(DC-22, I1·I2).
// 학생 글은 합성만(D-048-4).
import { createScheduledController } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLEANUP_CRON, DAILY_CRON } from '../src/cleanup/crons'
import { cutoffFor, expiresAt } from '../src/cleanup/expiry'
import worker from '../src/index'
import { CANARY } from './helpers'
import {
  DB,
  T0,
  answer,
  count,
  draft,
  enc,
  message,
  run,
  sentence,
  student,
  talk,
  uuid,
} from './rows'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const END = expiresAt(T0) // T0에 한 말의 대화가 끝나는 때

const cron = (expression: string, now: number, e: Env = env) =>
  worker.scheduled(createScheduledController({ cron: expression, scheduledTime: now }), e)
const cleanup = (now: number, e?: Env) => cron(CLEANUP_CRON, now, e)
const daily = (now: number, e?: Env) => cron(DAILY_CRON, now, e)

const heartbeat = (job: string) =>
  DB.prepare(`SELECT last_at, last_count FROM ops_heartbeat WHERE job = ?`).bind(job).first()
const exists = async (table: string, id: string) => (await count(table, 'id = ?', id)) === 1
const draftRow = (id: string) =>
  DB.prepare(`SELECT body_enc, source_message_id, source_fragment_no FROM slot_drafts WHERE id = ?`)
    .bind(id)
    .first()

async function scene(userId: string, over: Record<string, unknown> = {}) {
  const row = {
    id: uuid(),
    user_id: userId,
    point_enc: enc(4),
    client_send_id: uuid(),
    created_at: T0,
    updated_at: T0,
    ...over,
  }
  const cols = Object.keys(row)
  await run(
    `INSERT INTO graph_scenes (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    ...Object.values(row),
  )
  return row.id as string
}
const sceneTalk = (userId: string, sceneId: string, createdAt = T0) =>
  talk(userId, {
    question_code: 'graph_scene',
    kind: 'scene',
    scene_id: sceneId,
    created_at: createdAt,
  })

async function session(userId: string, over: Record<string, unknown> = {}) {
  const id = uuid()
  const row = {
    id,
    user_id: userId,
    token_hash: id.replaceAll('-', '').repeat(2),
    created_at: T0,
    last_used_at: T0,
    expires_at: T0 + 7 * DAY,
    revoked_at: null,
    ...over,
  }
  const cols = Object.keys(row)
  await run(
    `INSERT INTO login_sessions (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    ...Object.values(row),
  )
  return id
}

const logged: string[] = []
beforeEach(async () => {
  await run(`DELETE FROM users`)
  await run(`UPDATE ops_heartbeat SET last_at = NULL, last_count = NULL`)
  logged.length = 0
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const)
    vi.spyOn(console, level).mockImplementation((...a) => void logged.push(a.map(String).join(' ')))
})
afterEach(() => vi.restoreAllMocks())

describe('B-01 매시 청소', () => {
  it('[I2] 청소는 7일 지난 대화만 지우고 칸 초안은 남긴다', async () => {
    const [a, b] = [await student(), await student()]
    // 끝난 대화: 말한 것, 말하지 않은 것, 다른 학생의 것
    const spoken = await talk(a, { created_at: T0 - DAY, last_student_message_at: T0 })
    const said = await message(spoken, a)
    const silent = await talk(a)
    const others = await talk(b)
    // 쉬는 대화: 만든 지는 오래됐지만 마지막 말이 하루 늦다
    const resting = await talk(a, { created_at: T0 - 30 * DAY, last_student_message_at: T0 + DAY })
    const restingSaid = await message(resting, a)
    const old = await draft(a, { source_message_id: said, source_fragment_no: 2 })
    const live = await draft(a, { source_message_id: restingSaid, source_fragment_no: 1 })
    const kept = await sentence(await answer(a), a)

    await cleanup(END)

    for (const id of [spoken, silent, others]) expect(await exists('talks', id)).toBe(false)
    expect(await exists('talk_messages', said)).toBe(false)
    expect(await exists('talks', resting)).toBe(true)
    expect(await exists('talk_messages', restingSaid)).toBe(true)
    expect(await exists('answer_sentences', kept)).toBe(true)
    // DC-34: 글은 그대로, 출처와 조각 번호는 둘 다 빈다. 살아 있는 출처는 그대로다
    expect(await draftRow(old)).toEqual({
      body_enc: enc(4),
      source_message_id: null,
      source_fragment_no: null,
    })
    expect(await draftRow(live)).toEqual({
      body_enc: enc(4),
      source_message_id: restingSaid,
      source_fragment_no: 1,
    })
  })

  it('[BR-509] 7일째 밤 12시(KST) 바로 전에는 남고 그때부터 지운다', async () => {
    const u = await student()
    const id = await talk(u)
    const nextDay = await talk(u, { created_at: cutoffFor(END) }) // 다음 날 0시 정각의 대화는 하루 더 산다
    await cleanup(END - 1)
    expect(await exists('talks', id)).toBe(true)
    await cleanup(END)
    expect(await exists('talks', id)).toBe(false)
    expect(await exists('talks', nextDay)).toBe(true)
  })

  it('[AC-24.1] 끝난 면접 연습과 장면 대화도 지우고 답변 문장과 한 줄 있는 장면은 남긴다', async () => {
    const u = await student()
    const s = await sentence(await answer(u), u)
    const sc = await scene(u, { line_enc: enc(4) })
    await talk(u, { kind: 'probe', target_sentence_id: s })
    await sceneTalk(u, sc)
    await cleanup(END)
    expect(await count('talks')).toBe(0)
    expect(await exists('answer_sentences', s)).toBe(true)
    expect(await exists('graph_scenes', sc)).toBe(true)
  })

  it('[AC-24.5] 대화가 끝난 밑그림 장면은 함께 지우고 대화가 쉬는 밑그림 장면은 남긴다', async () => {
    const u = await student()
    const ended = await scene(u)
    const resting = await scene(u)
    await sceneTalk(u, ended)
    await sceneTalk(u, resting, T0 + DAY)
    await cleanup(END)
    expect(await exists('graph_scenes', ended)).toBe(false)
    expect(await exists('graph_scenes', resting)).toBe(true)
    expect(await count('talks', 'scene_id = ?', resting)).toBe(1)
  })

  it('[AC-24.5] 학생 글이 하나라도 있는 장면은 한 줄이 없어도 지우지 않는다', async () => {
    const u = await student()
    const named = await scene(u, { name_enc: enc(4) })
    const noted = await scene(u, { memo_enc: enc(4) })
    const drafted = await scene(u)
    const d = await draft(u, { question_code: 'graph_scene', scene_id: drafted })
    await cleanup(END)
    for (const id of [named, noted, drafted]) expect(await exists('graph_scenes', id)).toBe(true)
    expect(await exists('slot_drafts', d)).toBe(true)
  })

  it('[AC-24.4] 한 회차는 오래된 것부터 50개만 지우고 남은 것은 다음 회차가 지운다', async () => {
    const u = await student()
    const newest = [await talk(u, { created_at: T0 + 2 }), await talk(u, { created_at: T0 + 1 })]
    for (let i = 0; i < 50; i++) await talk(u, { created_at: T0 - i })
    await cleanup(END)
    expect(await count('talks')).toBe(2)
    for (const id of newest) expect(await exists('talks', id)).toBe(true)
    expect(await heartbeat('cleanup')).toEqual({ last_at: END, last_count: 50 })
    await cleanup(END + HOUR)
    expect(await count('talks')).toBe(0)
    expect(await heartbeat('cleanup')).toEqual({ last_at: END + HOUR, last_count: 2 })
  })

  it('[AC-24.6] 청소가 성공하면 ops_heartbeat 시각이 바뀐다', async () => {
    const u = await student()
    const t = await talk(u)
    await message(t, u) // 이어 지워지는 말은 지운 대화 수에 들지 않는다
    await cleanup(END)
    expect(await heartbeat('cleanup')).toEqual({ last_at: END, last_count: 1 })
    // 지울 것이 없어도 성공이다
    await cleanup(END + HOUR)
    expect(await heartbeat('cleanup')).toEqual({ last_at: END + HOUR, last_count: 0 })
    expect(await heartbeat('daily')).toEqual({ last_at: null, last_count: null })
  })

  it('[AC-24.6] 묶음이 중간에 실패하면 대화·장면·시각이 그대로고 다음 회차가 지운다', async () => {
    const u = await student()
    const t = await talk(u)
    await draft(u, { source_message_id: await message(t, u), source_fragment_no: 0 })
    // 밑그림 장면 정리도 같은 묶음이다(AC-24.5): 대화가 끝난 것과, 대화가 이미 없는 것
    const scenes = [await scene(u), await scene(u)]
    await sceneTalk(u, scenes[0])
    // 뒷정리 두 문장을 하나씩 실패하게 한다
    for (const when of ['UPDATE OF source_fragment_no ON slot_drafts', 'DELETE ON graph_scenes']) {
      logged.length = 0
      await run(
        `CREATE TRIGGER fail_sweep BEFORE ${when} BEGIN SELECT RAISE(ABORT, 'synthetic'); END`,
      )
      try {
        await cleanup(END)
      } finally {
        await run(`DROP TRIGGER fail_sweep`)
      }
      expect(JSON.parse(logged[0])).toMatchObject({ route: 'CRON /cleanup', result: 'UNCAUGHT' })
      expect(await exists('talks', t)).toBe(true)
      expect(await count('talks')).toBe(2)
      for (const id of scenes) expect(await exists('graph_scenes', id)).toBe(true)
      expect(await heartbeat('cleanup')).toEqual({ last_at: null, last_count: null })
    }

    await cleanup(END + HOUR)
    expect(await count('talks')).toBe(0)
    expect(await count('graph_scenes')).toBe(0)
    expect(await heartbeat('cleanup')).toEqual({ last_at: END + HOUR, last_count: 2 })
  })
})

describe('B-02 하루 정리', () => {
  it('[AC-24.7] 끝난 지 7일 지난 세션 줄만 지운다', async () => {
    const u = await student()
    const now = T0 + 60 * DAY
    const idle = Number(env.SESSION_IDLE_SECONDS) * 1000
    const edge = now - 7 * DAY // 이때 끝났으면 딱 7일
    const at = (end: number) => ({
      revoked: { created_at: T0, last_used_at: end, expires_at: now + DAY, revoked_at: end },
      absolute: { created_at: T0, last_used_at: end, expires_at: end },
      idle: { created_at: T0, last_used_at: end - idle, expires_at: now + DAY },
    })
    for (const over of Object.values(at(edge))) await session(u, over)
    const kept = []
    for (const over of Object.values(at(edge + 1))) kept.push(await session(u, over))
    kept.push(await session(u, { created_at: now, last_used_at: now, expires_at: now + 7 * DAY }))

    await daily(now)

    const { results } = await DB.prepare(`SELECT id FROM login_sessions`).all<{ id: string }>()
    expect(results.map((r) => r.id).sort()).toEqual(kept.sort())
    expect(await count('users', 'id = ?', u)).toBe(1)
  })

  it('[AC-24.8] 하루 정리는 daily 시각만 남기고 대화는 건드리지 않는다', async () => {
    const t = await talk(await student())
    await daily(END)
    expect(await heartbeat('daily')).toEqual({ last_at: END, last_count: null })
    expect(await heartbeat('cleanup')).toEqual({ last_at: null, last_count: null })
    expect(await exists('talks', t)).toBe(true)
  })
})

describe('B-02 호출 수 보관', () => {
  it('[AC-34.17] 학생별 호출 수는 이번 달 것만, 전체 수는 지난달 것까지 남긴다', async () => {
    const u = await student()
    await run(`DELETE FROM ai_usage_total`)
    for (const day of ['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01']) {
      await run(`INSERT INTO ai_usage (user_id, day_kst, count) VALUES (?, ?, 1)`, u, day)
      await run(`INSERT INTO ai_usage_total (day_kst, count) VALUES (?, 1)`, day)
    }
    const days = async (table: string) =>
      (
        await DB.prepare(`SELECT day_kst FROM ${table} ORDER BY day_kst`).all<{ day_kst: string }>()
      ).results.map((r) => r.day_kst)

    // UTC로는 12월 31일이지만 한국은 1월 1일 03:00 — 새 달로 센다
    await daily(Date.UTC(2026, 11, 31, 18))
    expect(await days('ai_usage')).toEqual(['2027-01-01'])
    expect(await days('ai_usage_total')).toEqual(['2026-12-01', '2026-12-31', '2027-01-01'])
  })

  it('[AC-34.18] 오류 수도 지난달 것까지 남기고 다른 하루 수는 건드리지 않는다', async () => {
    await run(`DELETE FROM daily_counts`)
    for (const day of ['2026-11-30', '2026-12-01'])
      for (const name of ['err_h09_uncaught', 'btn_skip'])
        await run(`INSERT INTO daily_counts (day_kst, name, n) VALUES (?, ?, 1)`, day, name)
    await daily(Date.UTC(2026, 11, 31, 18))
    expect(await count('daily_counts', `name = 'btn_skip'`)).toBe(2)
    expect(await count('daily_counts', `name = 'err_h09_uncaught'`)).toBe(1)
  })

  it('[AC-34.9] 실패한 예약 작업은 작업 이름으로 센다', async () => {
    await run(`DELETE FROM daily_counts`)
    await run(`CREATE TRIGGER fail_daily BEFORE UPDATE ON ops_heartbeat WHEN NEW.job = 'daily'
               BEGIN SELECT RAISE(ABORT, 'synthetic'); END`)
    try {
      await daily(END)
    } finally {
      await run(`DROP TRIGGER fail_daily`)
    }
    expect(await count('daily_counts', `name GLOB 'err_h*_cron_daily' AND n = 1`)).toBe(1)
  })

  it('[AC-34.18] 전체 수는 지난달이 끝날 때까지 남는다', async () => {
    await run(`DELETE FROM ai_usage_total`)
    await run(`INSERT INTO ai_usage_total (day_kst, count) VALUES ('2026-12-01', 1)`)
    await daily(Date.UTC(2027, 0, 30, 18)) // 한국 1월 31일
    expect(await count('ai_usage_total')).toBe(1)
    await daily(Date.UTC(2027, 0, 31, 18)) // 한국 2월 1일
    expect(await count('ai_usage_total')).toBe(0)
  })
})

describe('예약 진입점', () => {
  it('[AC-24.9] 모르는 cron이면 아무 줄도 바꾸지 않고 고정 코드만 남긴다', async () => {
    const u = await student()
    const t = await talk(u)
    const s = await session(u)
    await cron('* * * * *', END + 60 * DAY)
    expect(await exists('talks', t)).toBe(true)
    expect(await exists('login_sessions', s)).toBe(true)
    expect(await count('ops_heartbeat', 'last_at IS NOT NULL')).toBe(0)
    expect(logged.map((l) => JSON.parse(l))).toEqual([
      { route: 'CRON /unknown', result: 'UNKNOWN_CRON', ms: expect.any(Number) },
    ])
  })

  it('[I1] 청소 작업에서 오류가 나도 학생 글이 기록에 없다', async () => {
    const broken = {
      ...env,
      DB: {
        prepare: () => {
          throw new TypeError(CANARY)
        },
      } as unknown as D1Database,
    }
    await expect(cleanup(END, broken)).resolves.toBeUndefined() // 밖으로 나간 오류는 플랫폼이 메시지째 적는다
    await expect(daily(END, broken)).resolves.toBeUndefined()
    expect(logged.map((l) => JSON.parse(l))).toEqual(
      ['cleanup', 'daily'].map((job) => ({
        route: `CRON /${job}`,
        result: 'UNCAUGHT',
        ms: expect.any(Number),
        error_name: 'TypeError',
      })),
    )
  })

  it('[AC-24.10] 성공한 회차는 작업 이름과 결과만 한 줄 남긴다', async () => {
    await cleanup(END)
    await daily(END)
    expect(logged.map((l) => JSON.parse(l))).toEqual(
      ['cleanup', 'daily'].map((job) => ({
        route: `CRON /${job}`,
        result: 'OK',
        ms: expect.any(Number),
      })),
    )
  })
})

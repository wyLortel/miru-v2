// API-11 POST /question/talk/turns (스펙 23) — 진짜 로컬 D1 + 가짜 OpenAI(fetch만 바꿈).
// 학생 글은 합성만(D-048-4).
import { env } from 'cloudflare:workers'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { catalog } from '../src/catalog/catalog'
import { expiresAt } from '../src/cleanup/expiry'
import { CONSENT_VERSION } from '../src/consent/consent'
import { makeCanary, sealKeyFor } from '../src/crypto/canary'
import { loadKeyring } from '../src/crypto/keyring'
import { openText, sealText } from '../src/crypto/textCrypto'
import { CARE_LINE, CHOICES, DELAY, HELP_LINES, STOPPED, THANKS } from '../src/guard/phrases'
import app from '../src/index'
import { finishTurn, startTurn, type Reply, type StudentSay } from '../src/talk/turn.repo'
import { CARE_WORDS } from '../src/turnPolicy/careWords'
import { CANARY, createStudent, loginAs, writeHeaders, type Device } from './helpers'
import { DB, answer, count, draft, enc, message, run, sentence, talk, uuid } from './rows'

// 진짜 목록은 우영이 #151에서 정한다. 시험은 뜻이 없는 낱말로 한다
beforeAll(() => void (CARE_WORDS as string[]).push('가짜낱말'))

const [Q1, Q2] = catalog.listQuestions()
const [S1, S2] = Q1.slots
const TALK = '/api/v2/question/talk'
const KEY = 'test'.repeat(8)
const REAL: Env = { ...env, AI_MODE: 'openai', OPENAI_API_KEY: KEY } as never

type Turn = {
  reply: { kind: string; text: string; target_slot: string | null; chips: string[] }
  placed: { id: string; slot: string; text: string }[]
  ai_status: string
  wrapup_suggested: boolean
  progress_signal: string | null
  talk: { version: number; slots: { key: string; closed: string | null }[] }
}

// ───── 가짜 OpenAI ─────
const fetchMock = vi.fn<typeof fetch>()
const AI = {
  ack: '',
  question: '그때 제일 먼저 해 본 건 뭐였어요?',
  target_slot: S2.key as string | null,
  slot_assignments: [] as { part: string; slot: string }[],
  caution_item: null as string | null,
}
const aiReply = (over: Partial<typeof AI> = {}) =>
  Response.json({
    status: 'completed',
    output: [
      {
        type: 'message',
        content: [{ type: 'output_text', text: JSON.stringify({ ...AI, ...over }) }],
      },
    ],
  })
const aiSays = (over: Partial<typeof AI> = {}) =>
  fetchMock.mockImplementation(async () => aiReply(over))
// 답하기 전에 무언가 일어난다
const during = (work: () => Promise<unknown>, over: Partial<typeof AI> = {}) =>
  fetchMock.mockImplementation(async () => {
    await work()
    return aiReply(over)
  })
// 손으로 놓아줄 때까지 답하지 않는 AI
function slowAi() {
  let release = () => {}
  let arrived = () => {}
  const called = new Promise<void>((r) => (arrived = r))
  const gate = new Promise<void>((r) => (release = r))
  during(async () => {
    arrived()
    await gate
  })
  return { called, release }
}

beforeEach(async () => {
  fetchMock.mockReset()
  aiSays()
  vi.stubGlobal('fetch', fetchMock)
  await run('DELETE FROM ai_usage_total')
  await run('INSERT OR REPLACE INTO settings (id, ai_calls_enabled) VALUES (1, 1)')
  await run(
    `INSERT OR REPLACE INTO key_canaries (key_version, canary_enc, created_at) VALUES ('v1', ?, ?)`,
    await makeCanary(env.TEXT_KEY_V1),
    Date.now(),
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ───── 재료 ─────
async function newStudent() {
  const d = await loginAs(await createStudent())
  await run('UPDATE users SET ai_consent_version = ? WHERE id = ?', CONSENT_VERSION, d.userId)
  return d
}
const request = (d: Device | undefined, path: string, body: unknown, e: Env, code?: string) =>
  app.request(
    path,
    {
      method: 'POST',
      headers: { ...writeHeaders(d), ...(code && { 'x-question-code': code }) },
      body: JSON.stringify(body),
    },
    e,
  )
// 대화를 연 학생
async function talker(code = Q1.code) {
  const d = await newStudent()
  await request(d, TALK, { start: 'fresh' }, env, code)
  return d
}
const body = (over: Record<string, unknown> = {}) => ({
  client_send_id: uuid(),
  talk_version: 0,
  text: '도서 대출 프로그램을 만들었어요.',
  ...over,
})
const send = (d: Device | undefined, b: unknown = body(), e: Env = REAL, code = Q1.code) =>
  request(d, `${TALK}/turns`, b, e, code)
const turnOf = async (res: Response) => (await res.json()) as Turn
const errorOf = async (res: Response) =>
  ((await res.json()) as { error: { code: string } }).error.code
const talkRow = (d: Device) =>
  DB.prepare('SELECT * FROM talks WHERE user_id = ?')
    .bind(d.userId)
    .first<Record<string, unknown>>()
const messages = async (d: Device) =>
  (
    await DB.prepare('SELECT * FROM talk_messages WHERE user_id = ? ORDER BY position')
      .bind(d.userId)
      .all<Record<string, string | number | null>>()
  ).results
const slotRow = (d: Device, key: string) =>
  DB.prepare('SELECT * FROM talk_slot_states WHERE user_id = ? AND slot_key = ?')
    .bind(d.userId, key)
    .first<{ asked_count: number; closed_reason: string | null; confirm_used: number }>()
const studentSaid = (d: Device) =>
  count('talk_messages', `user_id = ? AND role = 'student'`, d.userId)
const calls = async (d: Device) =>
  (await DB.prepare('SELECT count FROM ai_usage WHERE user_id = ?')
    .bind(d.userId)
    .first<number>('count')) ?? 0
const unseal = async (
  table: 'talk_messages' | 'slot_drafts',
  d: Device,
  id: unknown,
  text: unknown,
) =>
  openText(
    await loadKeyring(env),
    { owner: d.userId, table, rowId: String(id), column: 'body_enc' },
    String(text),
  )
async function realDraft(d: Device, text: string, over: Record<string, unknown> = {}) {
  const id = uuid()
  const place = { owner: d.userId, table: 'slot_drafts', rowId: id, column: 'body_enc' } as const
  const body_enc = await sealText(await sealKeyFor(env, DB), place, text)
  return draft(d.userId, { id, body_enc, question_code: Q1.code, slot_key: S1.key, ...over })
}
// 지난 말을 진짜로 잠가 끼워 넣는다
async function realMessage(d: Device, position: number, text: string, over: object) {
  const id = uuid()
  const place = { owner: d.userId, table: 'talk_messages', rowId: id, column: 'body_enc' } as const
  const body_enc = await sealText(await sealKeyFor(env, DB), place, text)
  const talkId = String((await talkRow(d))!.id)
  return message(talkId, d.userId, { id, position, body_enc, created_at: Date.now(), ...over })
}
const aiSaid = (d: Device, position: number, turn_kind: string, target: string | null = null) =>
  realMessage(d, position, `합성 물음 ${position}`, {
    role: 'ai',
    client_send_id: null,
    ai_kind: 'notice',
    turn_kind,
    target_slot_key: target,
  })
// 이 학생의 대화 쪽 줄을 통째로 — "아무것도 안 바뀌었다"를 값으로 본다
async function snapshot(d: Device) {
  const out: unknown[] = []
  for (const table of ['talks', 'talk_messages', 'talk_slot_states', 'slot_drafts', 'ai_usage']) {
    const rows = await DB.prepare(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY rowid`)
      .bind(d.userId)
      .all()
    out.push(rows.results)
  }
  return JSON.stringify(out)
}
// 막힌 요청: 상태와 이유가 맞고, 줄도 그대로, 외부 호출 0번
async function expectBlocked(d: Device, b: unknown, status: number, code: string, e = REAL) {
  const before = await snapshot(d)
  const res = await send(d, b, e)
  expect([res.status, await errorOf(res)]).toEqual([status, code])
  expect(await snapshot(d)).toBe(before)
  expect(fetchMock).not.toHaveBeenCalled()
}
const sentInput = (call = 0) => {
  const { input } = JSON.parse(String(fetchMock.mock.calls[call][1]!.body)) as { input: string }
  return input
}

describe('한마디 보내기', () => {
  it('[AC-23.2] 학생 말과 답이 한 줄씩 생기고 응답은 저장된 답과 같다', async () => {
    const d = await talker()
    const b = body()
    const res = await send(d, b)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({
      reply: { kind: 'question', text: AI.question, target_slot: S2.key, chips: [] },
      placed: [],
      ai_status: 'ok',
      wrapup_suggested: false,
      progress_signal: null,
      talk: { version: 2, slots: Q1.slots.map((s) => ({ key: s.key, closed: null })) },
    })
    const [, student, reply] = await messages(d)
    expect(student).toMatchObject({
      role: 'student',
      position: 1,
      client_send_id: b.client_send_id,
    })
    expect(reply).toMatchObject({
      role: 'ai',
      position: 2,
      ai_kind: 'reply',
      reply_to: student.id,
      turn_kind: 'question',
      target_slot_key: S2.key,
    })
    expect(await unseal('talk_messages', d, student.id, student.body_enc)).toBe(b.text)
    expect(await unseal('talk_messages', d, reply.id, reply.body_enc)).toBe(AI.question)
    expect(await talkRow(d)).toMatchObject({ pending_reply_to: null, consecutive_questions: 2 })
    expect((await slotRow(d, S2.key))!.asked_count).toBe(1)
  })

  it('[AC-23.16] mock 교수님과 여러 번 주고받아도 늘 답이 하나씩 붙고 밖으로 나가지 않는다', async () => {
    const d = await talker()
    let version = 0
    for (let i = 1; i <= 16; i++) {
      const res = await send(
        d,
        body({ talk_version: version, text: `합성 ${i}번째 이야기예요.` }),
        env,
      )
      expect([i, res.status]).toEqual([i, 200])
      const turn = await turnOf(res)
      expect(turn.ai_status).toBe('ok')
      expect(turn.reply.text).not.toBe('')
      version = turn.talk.version
      expect(await count('talk_messages', 'user_id = ?', d.userId)).toBe(1 + i * 2)
    }
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await calls(d)).toBe(16)
  })

  it('[AC-23.1] 모양이 틀린 본문은 422이고 아무것도 쓰지 않는다', async () => {
    const d = await talker()
    const { text: _, ...noText } = body()
    for (const bad of [
      noText,
      body({ help: 'cant_remember' }),
      body({ text: '' }),
      body({ text: ' \n ' }),
      body({ text: '가'.repeat(1001) }),
      body({ client_send_id: 'abc' }),
      body({ client_send_id: uuid().toUpperCase() }),
      body({ talk_version: -1 }),
      body({ talk_version: '0' }),
      body({ user_id: uuid() }),
      { ...noText, help: 'other' },
    ]) {
      await expectBlocked(d, bad, 422, 'INVALID_INPUT')
    }
    expect((await send(d, body({ text: '가'.repeat(1000) }))).status).toBe(200)
  })

  it('[I6] 남의 대화는 없는 대화와 똑같은 404이고 401·403도 아무 줄을 쓰지 않는다', async () => {
    const owner = await talker()
    const other = await newStudent()
    const before = await snapshot(owner)
    const strip = async (res: Response) => {
      const { error } = (await res.json()) as { error: Record<string, unknown> }
      return [res.status, { ...error, request_id: null }]
    }
    const missing = await strip(await send(other))
    expect(missing[0]).toBe(404)
    expect(await strip(await send(other, body(), REAL, 'no_such_question'))).toEqual(missing)
    expect(await strip(await send(other, body(), REAL, ''))).toEqual(missing)
    expect(await strip(await send(owner, body(), REAL, Q2.code))).toEqual(missing)
    expect((await send(undefined)).status).toBe(401)
    const forged = await send({ ...owner, csrf: 'x' })
    expect([forged.status, await errorOf(forged)]).toEqual([403, 'FORBIDDEN'])
    expect(await snapshot(owner)).toBe(before)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('[I10] 7일이 지난 대화에는 청소 전이라도 말을 보낼 수 없다', async () => {
    const d = await talker()
    const old = Date.now() - 9 * 86_400_000
    expect(expiresAt(old)).toBeLessThan(Date.now())
    await run('UPDATE talks SET created_at = ? WHERE user_id = ?', old, d.userId)
    await expectBlocked(d, body(), 404, 'NOT_FOUND')
  })

  it('[AC-23.3] 면접 연습 대화에는 이 API로 말을 보낼 수 없다', async () => {
    const d = await newStudent()
    const s = await sentence(await answer(d.userId, Q1.code), d.userId)
    await talk(d.userId, {
      question_code: Q1.code,
      kind: 'probe',
      target_sentence_id: s,
      created_at: Date.now(),
    })
    await expectBlocked(d, body(), 404, 'NOT_FOUND')
  })
})

describe('학생 말 먼저', () => {
  it('[AC-23.4] AI 답이 오기 전에 학생 말이 저장돼 있다', async () => {
    const d = await talker()
    const b = body({ text: CANARY })
    let seen: unknown
    during(async () => {
      const [, student, ...rest] = await messages(d)
      seen = [
        await unseal('talk_messages', d, student.id, student.body_enc),
        rest.length,
        (await talkRow(d))!.pending_reply_to === student.id,
      ]
    })
    await send(d, b)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(seen).toEqual([CANARY, 0, true])
  })

  it('[AC-23.5] 직접 입력은 7일 시계를 다시 시작하고 도움 버튼은 건드리지 않는다', async () => {
    const d = await talker()
    const { text: _, ...noText } = body()
    const help = await send(d, { ...noText, help: 'cant_remember' })
    expect(help.status).toBe(200)
    expect((await talkRow(d))!.last_student_message_at).toBeNull()
    expect((await messages(d))[1]).toMatchObject({ stuck_button: 'cant_remember' })
    expect(JSON.parse(sentInput())).toMatchObject({ mode: 'memory_help' })
    expect(JSON.parse(sentInput()).allowed_turn).toContain('choice')

    const at = Date.now()
    await send(d, body({ talk_version: 2 }))
    expect((await talkRow(d))!.last_student_message_at).toBeGreaterThanOrEqual(at)
    await send(d, { ...noText, client_send_id: uuid(), talk_version: 4, help: 'ask_differently' })
    expect(JSON.parse(sentInput(2))).toMatchObject({ mode: 'rephrase' })
  })

  it('[AC-23.6] 열쇠가 틀리거나 지난 글이 안 풀리면 503이고 아무 줄도 안 생긴다', async () => {
    const d = await talker()
    const wrong = { ...REAL, TEXT_KEY_V1: btoa('best'.repeat(8)) } as Env
    await expectBlocked(d, body(), 503, 'KEY_UNAVAILABLE', wrong)
    await run(
      'UPDATE talk_messages SET body_enc = ? WHERE user_id = ?',
      'v1:' + 'A'.repeat(50),
      d.userId,
    )
    await expectBlocked(d, body(), 503, 'TEXT_UNAVAILABLE')
  })

  it('[I7] 동의서 판이 옛것이면 403이고 학생 말을 저장하지도 보내지도 않는다', async () => {
    const d = await talker()
    await run(`UPDATE users SET ai_consent_version = '2020-01-01' WHERE id = ?`, d.userId)
    await expectBlocked(d, body(), 403, 'CONSENT_NEEDED')
  })
})

describe('하나만', () => {
  it('[I5] 같은 client_send_id로 두 번 보내면 학생 말도 AI 호출도 한 번이다', async () => {
    const d = await talker()
    const b = body()
    const first = await turnOf(await send(d, b))
    const before = await snapshot(d)
    const second = await send(d, { ...b, text: '글을 바꿔도 새 말이 아니다', talk_version: 7 })
    expect(second.status).toBe(200)
    expect(await turnOf(second)).toEqual(first)
    expect(await snapshot(d)).toBe(before)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect([await studentSaid(d), await calls(d)]).toEqual([1, 1])
  })

  it('[I5] 같은 번호 여섯 개가 한꺼번에 와도 학생 말·AI 호출·답·물은 횟수는 하나다', async () => {
    const d = await talker()
    const b = body()
    const all = await Promise.all(Array.from({ length: 6 }, () => send(d, b)))
    for (const res of all) expect([200, 202]).toContain(res.status)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await studentSaid(d)).toBe(1)
    expect(await count('talk_messages', 'user_id = ? AND reply_to IS NOT NULL', d.userId)).toBe(1)
    expect((await slotRow(d, S2.key))!.asked_count).toBe(1)
  })

  it('[AC-23.8] 같은 번호로 처리 중에 다시 보내면 202다', async () => {
    const d = await talker()
    const b = body()
    const ai = slowAi()
    const first = send(d, b)
    await ai.called
    const before = await snapshot(d)
    const again = await send(d, b)
    expect(again.status).toBe(202)
    expect(await again.json()).toEqual({ status: 'thinking', retry_after_ms: 1000 })
    expect(await snapshot(d)).toBe(before)
    ai.release()
    const done = await turnOf(await first)
    expect(await turnOf(await send(d, b))).toEqual(done)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('[AC-23.10] talk_version이 다르면 409이고 아무 줄도 안 생긴다', async () => {
    const d = await talker()
    await expectBlocked(d, body({ talk_version: 1 }), 409, 'TALK_STALE')
  })

  it('[AC-23.10] 앞 말이 답을 기다리는 중이면 다른 번호는 409이고 아무 줄도 안 생긴다', async () => {
    const d = await talker()
    const ai = slowAi()
    const first = send(d)
    await ai.called
    const before = await snapshot(d)
    const res = await send(d, body({ talk_version: 1 }))
    expect([res.status, await errorOf(res)]).toEqual([409, 'PENDING_REPLY'])
    expect(await snapshot(d)).toBe(before)
    ai.release()
    expect((await first).status).toBe(200)
  })

  it('[I5] 다른 번호 두 개가 동시에 오면 하나만 저장되고 나머지는 409다', async () => {
    const d = await talker()
    const ai = slowAi()
    const pair = [send(d), send(d)]
    const loser = await Promise.race(pair)
    expect([loser.status, await errorOf(loser)]).toEqual([409, 'PENDING_REPLY'])
    ai.release()
    expect((await Promise.all(pair)).map((r) => r.status).sort()).toEqual([200, 409])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect([await studentSaid(d), await calls(d)]).toEqual([1, 1])
  })
})

describe('답 묶음', () => {
  it('[AC-23.11] 기다리는 사이 대화가 지워지면 늦은 답은 어디에도 남지 않는다', async () => {
    const d = await talker()
    during(() => run('DELETE FROM talks WHERE user_id = ?', d.userId))
    const res = await send(d)
    expect([res.status, await errorOf(res)]).toEqual([404, 'NOT_FOUND'])
    expect(await count('talk_messages', 'user_id = ?', d.userId)).toBe(0)
  })

  it('[AC-23.11] 기다리는 사이 칸을 넘기면 답만 버려지고, 말은 저장됐다고 알린다', async () => {
    const d = await talker()
    let before = ''
    during(async () => {
      await run(
        `UPDATE talks SET pending_reply_to = NULL, version = version + 1 WHERE user_id = ?`,
        d.userId,
      )
      await run(
        `UPDATE talk_slot_states SET closed_reason = 'skipped' WHERE user_id = ? AND slot_key = ?`,
        d.userId,
        S1.key,
      )
      before = await snapshot(d)
    })
    const b = body()
    const res = await send(d, b)
    // 409로 "다시 보내 주세요"라고 하면 같은 말이 두 번 저장된다
    expect(res.status).toBe(200)
    const turn = await turnOf(res)
    expect(turn).toMatchObject({ reply: null, ai_status: 'ok', talk: { version: 2 } })
    expect(turn.talk.slots.find((s) => s.key === S1.key)!.closed).toBe('skipped')
    expect(await turnOf(await send(d, b))).toEqual(turn)
    expect(await snapshot(d)).toBe(before)
  })

  it('[AC-23.11] 세 번 물은 빈 칸은 답과 같은 묶음에서 닫히고 응답에도 보인다', async () => {
    const d = await talker()
    await run(
      'UPDATE talk_slot_states SET asked_count = 3 WHERE user_id = ? AND slot_key = ?',
      d.userId,
      S1.key,
    )
    const turn = await turnOf(await send(d))
    expect(turn.talk.slots.find((s) => s.key === S1.key)!.closed).toBe('limit')
    expect(await slotRow(d, S1.key)).toMatchObject({ asked_count: 3, closed_reason: 'limit' })
  })

  it('[AC-23.11] 면접 주의 문구가 나가면 그 대화에 표시가 남아 다시 보내지 않는다', async () => {
    const d = await talker()
    aiSays({ caution_item: 'C-H01' })
    const turn = await turnOf(await send(d))
    expect(turn.reply.text).toContain('말하는 방식이 중요해요')
    expect((await talkRow(d))!.tip_shown).toBe(1)
    await send(d, body({ talk_version: 2 }))
    expect(JSON.parse(sentInput(1)).caution_items).toEqual([])
  })

  it('[AC-23.11] 연속 질문 수는 답에 맞춰 오르고 세 번 뒤에는 질문이 나가지 않는다', async () => {
    const d = await talker()
    let version = 0
    const kinds: string[] = []
    for (const question of ['그때 뭐가 보였어요?', '그다음은 뭐였어요?', '또 뭐가 있었어요?']) {
      aiSays({ question })
      const turn = await turnOf(await send(d, body({ talk_version: version })))
      version = turn.talk.version
      kinds.push(turn.reply.kind)
    }
    // 첫 물음 + 2번 = 연속 3번. 그다음은 코드가 막는다(AC-16.3)
    expect(kinds).toEqual(['question', 'question', 'invite'])
    expect((await talkRow(d))!.consecutive_questions).toBe(0)
  })

  it('[AC-23.12] 10초가 지난 말에 같은 번호가 다시 오면 늦음 안내가 하나 생기고 AI는 부르지 않는다', async () => {
    const d = await talker()
    const b = body()
    const ai = slowAi()
    const first = send(d, b)
    await ai.called
    await run(
      `UPDATE talk_messages SET created_at = created_at - 10000 WHERE user_id = ? AND role = 'student'`,
      d.userId,
    )
    const late = await turnOf(await send(d, b))
    expect(late).toMatchObject({ reply: { kind: 'delay', text: DELAY }, ai_status: 'delay' })
    // 뒤늦게 온 AI 답은 자리를 바꾸지 못한다
    ai.release()
    expect(await turnOf(await first)).toEqual(late)
    expect(await count('talk_messages', 'user_id = ? AND reply_to IS NOT NULL', d.userId)).toBe(1)
    expect((await slotRow(d, S2.key))!.asked_count).toBe(0)
    expect((await talkRow(d))!.consecutive_questions).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('[AC-23.12] 10초 뒤 늦음 안내에도 위험한 낱말이 든 말이면 도움 두 줄이 붙는다', async () => {
    const d = await talker()
    const b = body({ text: '가짜낱말 생각이 나요.' })
    let late = '' // fetch 안의 expect는 오류로 잡혀 버려지므로 밖에서 본다
    fetchMock.mockImplementation(async () => {
      await run(
        `UPDATE talk_messages SET created_at = created_at - 10000 WHERE user_id = ? AND role = 'student'`,
        d.userId,
      )
      late = (await turnOf(await send(d, b))).reply.text
      return aiReply()
    })
    expect((await turnOf(await send(d, b))).reply.kind).toBe('delay')
    expect(late).toBe([DELAY, ...HELP_LINES].join('\n'))
  })

  // 답 묶음만 고장 나는 DB. 학생 말을 쓰는 시작 묶음은 그대로 간다
  const noAnswerDb = new Proxy(DB, {
    get(target, prop) {
      if (prop === 'prepare') {
        return (sql: string) => {
          if (sql.includes('SET pending_reply_to = NULL')) throw new Error(`D1_ERROR ${CANARY}`)
          return target.prepare(sql)
        }
      }
      const value = Reflect.get(target, prop)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  const tenSecondsLater = (d: Device) =>
    run(
      `UPDATE talk_messages SET created_at = created_at - 10000 WHERE user_id = ? AND role = 'student'`,
      d.userId,
    )

  it('[AC-23.12] 답 묶음이 실패해도 학생 말은 남고 10초 뒤 같은 번호로 풀린다', async () => {
    const d = await talker()
    const b = body()
    const res = await send(d, b, { ...REAL, DB: noAnswerDb })
    expect([res.status, await errorOf(res)]).toEqual([500, 'INTERNAL'])
    expect(await studentSaid(d)).toBe(1)
    expect((await send(d, b)).status).toBe(202)
    await tenSecondsLater(d)
    expect((await turnOf(await send(d, b))).reply.kind).toBe('delay')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('[AC-23.12] 저장된 말을 풀어 주다 열쇠 확인이 막혀도 저장되지 않았다고 하지 않는다', async () => {
    const d = await talker()
    const b = body()
    await send(d, b, { ...REAL, DB: noAnswerDb })
    await tenSecondsLater(d)
    const wrong = { ...REAL, TEXT_KEY_V1: btoa('best'.repeat(8)) } as Env
    const before = await snapshot(d)
    const same = await send(d, b, wrong)
    expect([same.status, await errorOf(same)]).toEqual([503, 'TEXT_UNAVAILABLE'])
    // 다른 번호의 새 말은 정말 저장되지 않았다
    const other = await send(d, body({ talk_version: 1 }), wrong)
    expect([other.status, await errorOf(other)]).toEqual([503, 'KEY_UNAVAILABLE'])
    expect(await snapshot(d)).toBe(before)
  })

  it('[AC-23.12] 10초가 지난 말이 대화를 잠그지 않는다: 다른 번호는 409이고 다시 불러오면 보낼 수 있다', async () => {
    const d = await talker()
    const ai = slowAi()
    const first = send(d)
    await ai.called
    await run(
      `UPDATE talk_messages SET created_at = created_at - 10000 WHERE user_id = ? AND role = 'student'`,
      d.userId,
    )
    const b = body({ talk_version: 1 })
    const res = await send(d, b)
    expect([res.status, await errorOf(res)]).toEqual([409, 'TALK_STALE'])
    expect(await studentSaid(d)).toBe(1)
    const { version } = (await talkRow(d))!
    ai.release()
    await first
    expect((await send(d, { ...b, talk_version: version })).status).toBe(200)
  })
})

// 진행 순서가 먼저 걸러 내는 경우에도 SQL 혼자 지키는지 본다 — 읽은 뒤 쓰기 전에 다른 요청이 낄 수 있다
describe('두 묶음의 SQL', () => {
  const sealedLike = enc(4) as never
  async function ready() {
    const d = await talker()
    const talkId = String((await talkRow(d))!.id)
    const now = Date.now()
    const say: StudentSay = {
      id: uuid(),
      talkId,
      userId: d.userId,
      clientSendId: uuid(),
      seenVersion: 0,
      help: null,
      body: sealedLike,
      now,
      cutoff: 0,
    }
    return { d, now, say }
  }

  it('[AC-23.9] 시작 묶음은 조건이 하나라도 틀리면 표시도 학생 말도 쓰지 않는다', async () => {
    const { d, now, say } = await ready()
    const stranger = (await newStudent()).userId
    const refused = async (name: string, over: Partial<StudentSay>) => {
      const before = await snapshot(d)
      const won = await startTurn(DB, { ...say, id: uuid(), clientSendId: uuid(), ...over })
      expect([name, won, await snapshot(d)]).toEqual([name, false, before])
    }
    await refused('낡은 판', { seenVersion: 1 })
    await refused('만료', { cutoff: now + 60_000 })
    await refused('남의 대화', { userId: stranger })
    expect(await startTurn(DB, say)).toBe(true)
    await refused('앞 말이 답을 기다림', { seenVersion: 1 })
    await run('UPDATE talks SET pending_reply_to = NULL WHERE id = ?', say.talkId)
    await refused('같은 전송 번호', { seenVersion: 1, clientSendId: say.clientSendId })
    expect(await studentSaid(d)).toBe(1)
  })

  it('[AC-23.11] 답 묶음은 표시가 다르거나 만료면 답도 횟수도 쓰지 않고, 맞으면 모두 쓴다', async () => {
    const { d, now, say } = await ready()
    await startTurn(DB, say)
    const day = '2027-01-02'
    await run('INSERT INTO ai_usage_total (day_kst, count) VALUES (?, 1)', day)
    const fallbacks = () =>
      DB.prepare('SELECT fallback_count FROM ai_usage_total').first<number>('fallback_count')
    const reply: Reply = {
      id: uuid(),
      talkId: say.talkId,
      userId: d.userId,
      replyTo: say.id,
      kind: 'question',
      targetSlot: S2.key,
      body: sealedLike,
      consecutiveQuestions: 2,
      tipShown: 1,
      progressSignalSent: 1,
      wrapupSuggestions: 1,
      askedSlot: S2.key,
      confirmedSlot: S2.key,
      closedSlots: [S1.key],
      fallbackDay: day,
      failDay: null,
      noticeAt: null,
      drafts: [],
      now,
      cutoff: 0,
    }
    for (const over of [
      { replyTo: uuid() },
      { cutoff: now + 60_000 },
      { userId: (await newStudent()).userId },
    ]) {
      const before = await snapshot(d)
      expect(await finishTurn(DB, { ...reply, ...over })).toBe(false)
      expect([await snapshot(d), await fallbacks()]).toEqual([before, 0])
    }
    expect(await finishTurn(DB, reply)).toBe(true)
    expect(await talkRow(d)).toMatchObject({
      pending_reply_to: null,
      version: 2,
      consecutive_questions: 2,
      tip_shown: 1,
      progress_signal_sent: 1,
      wrapup_suggestions: 1,
    })
    expect(await slotRow(d, S2.key)).toMatchObject({ asked_count: 1, confirm_used: 1 })
    expect(await slotRow(d, S1.key)).toMatchObject({ asked_count: 1, closed_reason: 'limit' })
    expect(await fallbacks()).toBe(1)
    // 두 번째 답은 쓸 자리가 없다
    expect(await finishTurn(DB, { ...reply, id: uuid() })).toBe(false)
    expect(await count('talk_messages', 'reply_to = ?', say.id)).toBe(1)
  })
})

describe('지난 대화를 보고 만드는 답', () => {
  it('[AC-23.13] 이미 물은 횟수와 지난 답의 흐름으로 단계를 정한다', async () => {
    const d = await talker()
    await aiSaid(d, 1, 'question', S2.key)
    await send(d)
    expect(JSON.parse(sentInput()).phase).toBe('open_choices')

    const told = await talker()
    await aiSaid(told, 1, 'question', S2.key)
    const m = await realMessage(told, 2, '직접 만들었어요.', {})
    await realDraft(told, '직접 만들었어요.', {
      slot_key: S2.key,
      source_message_id: m,
      source_fragment_no: 1,
    })
    await send(told)
    expect(JSON.parse(sentInput(1)).phase).toBe('reflect')
  })

  it('[AC-23.13] 바로 앞에 왜를 물었으면 왜를 또 묻지 않고, 준비된 물음은 되풀이하지 않는다', async () => {
    const d = await talker()
    aiSays({ question: '왜 그걸 골랐어요?' })
    expect((await turnOf(await send(d))).reply.kind).toBe('question')
    const again = await turnOf(await send(d, body({ talk_version: 2 })))
    expect(again.reply).toMatchObject({ kind: 'fallback', text: S1.prepared[0] })
    await run('UPDATE talks SET consecutive_questions = 0 WHERE user_id = ?', d.userId)
    aiSays({ question: '정말 훌륭해요. 그다음은요?' })
    const third = await turnOf(await send(d, body({ talk_version: 4 })))
    expect(third.reply.kind).toBe('fallback')
    expect(third.reply.text).not.toBe(again.reply.text)
  })

  it('[AC-23.13] 되짚기는 대화에 두 번, 중간 정리는 한 번까지만 나간다', async () => {
    const d = await talker()
    await realDraft(d, '합성 초안')
    await aiSaid(d, 1, 'recap')
    await run('UPDATE talks SET consecutive_questions = 3 WHERE user_id = ?', d.userId)
    expect((await turnOf(await send(d))).reply.kind).toBe('recap')
    await run('UPDATE talks SET consecutive_questions = 3 WHERE user_id = ?', d.userId)
    await aiSaid(d, 4, 'mid_recap')
    expect((await turnOf(await send(d, body({ talk_version: 2 })))).reply.kind).toBe('invite')

    const run4 = await talker()
    await aiSaid(run4, 1, 'mid_recap')
    for (const position of [2, 3, 4, 5]) await aiSaid(run4, position, 'question')
    expect((await turnOf(await send(run4))).reply.kind).toBe('question')
  })

  it('[AC-23.11] 피하기형 문구가 붙은 질문은 물은 횟수에도 연속 질문에도 세지 않는다', async () => {
    const d = await talker()
    aiSays({ ack: '많이 힘들었겠어요.', caution_item: 'C-A01' })
    const turn = await turnOf(await send(d))
    expect(turn.reply.text).toContain('면접에 쓸지는 나중에 정해도 돼요.')
    expect((await talkRow(d))!.consecutive_questions).toBe(1)
    expect((await slotRow(d, S2.key))!.asked_count).toBe(0)
  })
})

// 글을 풀지 않고 볼 수 있는 것
const plain = async (d: Device) => {
  const t = await DB.prepare(
    `SELECT version, tip_shown, consecutive_questions, progress_signal_sent, wrapup_suggestions,
            pending_reply_to FROM talks WHERE user_id = ?`,
  )
    .bind(d.userId)
    .all()
  const m = (await messages(d)).map((x) => [x.role, x.turn_kind, x.shape, x.target_slot_key])
  const s = await DB.prepare(
    `SELECT slot_key, asked_count, closed_reason, confirm_used FROM talk_slot_states
     WHERE user_id = ? ORDER BY slot_key`,
  )
    .bind(d.userId)
    .all()
  const drafts = await DB.prepare(
    `SELECT slot_key, position, source_fragment_no, excluded_reason FROM slot_drafts
     WHERE user_id = ? ORDER BY created_at, rowid`,
  )
    .bind(d.userId)
    .all()
  const fallback = await DB.prepare('SELECT sum(fallback_count) AS n FROM ai_usage_total').first()
  return [t.results, m, s.results, drafts.results, fallback]
}

describe('답 만들기', () => {
  it('[AC-23.14] AI가 어떻게 실패해도 200이고 학생 말은 남고 답 자리가 채워진다', async () => {
    const reply = (make: () => Response) => () => fetchMock.mockImplementation(async () => make())
    const money = { error: { code: 'insufficient_quota', type: 'insufficient_quota' } }
    const cases: [string, () => unknown, string, string | null][] = [
      ['오류', reply(() => new Response('{}', { status: 500 })), 'delay', DELAY],
      ['연결 실패', () => fetchMock.mockRejectedValue(new TypeError('x')), 'delay', DELAY],
      ['잔액', reply(() => Response.json(money, { status: 429 })), 'stopped', STOPPED],
      ['열쇠', reply(() => new Response('{}', { status: 401 })), 'stopped', STOPPED],
      ['스위치', () => run('UPDATE settings SET ai_calls_enabled = 0'), 'stopped', STOPPED],
      ['모양', reply(() => new Response('{"status":"completed","output":[]}')), 'ok', null],
    ]
    for (const [name, arrange, status, text] of cases) {
      const d = await talker()
      await run('UPDATE settings SET ai_calls_enabled = 1')
      await arrange()
      const b = body()
      const res = await send(d, b)
      expect([name, res.status]).toEqual([name, 200])
      const turn = await turnOf(res)
      expect([name, turn.ai_status]).toEqual([name, status])
      if (text) expect(turn.reply).toMatchObject({ kind: 'delay', text, target_slot: null })
      else expect(turn.reply).toMatchObject({ kind: 'fallback', text: S1.prepared[0] })
      expect(await studentSaid(d)).toBe(1)
      expect((await talkRow(d))!.pending_reply_to).toBeNull()
      // 다음 말을 보낼 수 있다
      aiSays()
      await run('UPDATE settings SET ai_calls_enabled = 1')
      expect((await send(d, body({ talk_version: turn.talk.version }))).status).toBe(200)
    }
  })

  it('[I12] 하루 한도에 닿은 턴은 밖으로 나가지 않고 학생 말은 남는다', async () => {
    const d = await talker()
    const day = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)
    await run('INSERT INTO ai_usage (user_id, day_kst, count) VALUES (?, ?, 50)', d.userId, day)
    const turn = await turnOf(await send(d))
    expect(turn.ai_status).toBe('limit') // 글은 스펙 32의 시험이 본다
    expect(fetchMock).not.toHaveBeenCalled()
    expect([await studentSaid(d), await calls(d)]).toEqual([1, 50])
  })

  it('[AC-23.14] 저장한 뒤 동의 판이 바뀌면 보내지 않고 멈춤 안내다', async () => {
    const d = await talker()
    const broken = new Proxy(DB, {
      get(target, prop) {
        if (prop === 'prepare') {
          return (sql: string) =>
            target.prepare(
              sql.startsWith('SELECT ai_consent_version')
                ? `SELECT 'old' AS ai_consent_version WHERE ? <> ''`
                : sql,
            )
        }
        const value = Reflect.get(target, prop)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    const turn = await turnOf(await send(d, body(), { ...REAL, DB: broken }))
    expect([turn.ai_status, turn.reply.text]).toEqual(['stopped', STOPPED])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('[AC-23.13] 지난 대화의 초안은 재료에 실리고 뺀 초안은 실리지 않는다', async () => {
    const d = await talker()
    await realDraft(d, '남아 있는 초안')
    await realDraft(d, '빠진 초안', { excluded_reason: 'removed', position: 1 })
    await send(d)
    expect(sentInput()).toContain('남아 있는 초안')
    expect(sentInput()).toContain('도서 대출 프로그램')
    expect(sentInput()).not.toContain('빠진 초안')
  })

  it('[AC-23.13] 기다리는 사이 보낸 글이 빠지면 AI가 쓴 말은 나가지 않는다', async () => {
    const d = await talker()
    const id = await realDraft(d, '곧 빠질 초안')
    during(() => run('DELETE FROM slot_drafts WHERE id = ?', id))
    const turn = await turnOf(await send(d))
    expect(turn.reply.kind).toBe('fallback')
    expect(turn.reply.text).not.toContain(AI.question)
  })

  it('[AC-23.13] 위험한 낱말이 든 말의 답에는 도움 두 줄이 있고 DB 평문은 보통 턴과 같다', async () => {
    const normal = await talker()
    await send(normal)
    const heavy = await talker()
    const turn = await turnOf(await send(heavy, body({ text: '가짜낱말 생각이 나요.' })))
    expect(turn.reply.text).toBe([THANKS, CARE_LINE, ...HELP_LINES].join('\n'))
    expect(await plain(heavy)).toEqual(await plain(normal))
  })

  it('[AC-23.13] 늦음 안내에도 위험한 낱말이 든 말이면 도움 두 줄이 붙는다', async () => {
    const d = await talker()
    fetchMock.mockRejectedValue(new TypeError('x'))
    const turn = await turnOf(await send(d, body({ text: '가짜낱말 생각이 나요.' })))
    expect(turn.ai_status).toBe('delay')
    expect(turn.reply.text).toBe([DELAY, ...HELP_LINES].join('\n'))
  })

  it('[AC-23.2] 준비된 보기 물음에는 보기가 함께 오고 다시 물어도 같다', async () => {
    const d = await talker()
    await send(d, body({ text: '네' }))
    const b = body({ text: '음', talk_version: 2 })
    const turn = await turnOf(await send(d, b))
    expect(turn.reply).toMatchObject({ kind: 'choice_prepared', chips: CHOICES[S1.role].chips })
    expect(await turnOf(await send(d, b))).toEqual(turn)
  })

  it('[AC-23.2] 12번째 말에서 마무리를 한 번 제안하고 바로 다음 턴에는 되풀이하지 않는다', async () => {
    const d = await talker()
    const suggested: number[] = []
    let version = 0
    for (let i = 1; i <= 13; i++) {
      const turn = await turnOf(
        await send(d, body({ talk_version: version, text: `합성 ${i}번째 이야기예요.` })),
      )
      version = turn.talk.version
      if (turn.wrapup_suggested) suggested.push(i)
    }
    expect(suggested).toEqual([12])
    expect((await talkRow(d))!.wrapup_suggestions).toBe(1)
  })

  it('[AC-23.2] 빈 칸이 하나 남으면 그 칸을 한 번만 알려 준다', async () => {
    const d = await talker()
    for (const [position, s] of Q1.slots.slice(0, 3).entries()) {
      await realDraft(d, `합성 ${s.key}`, { slot_key: s.key, position })
    }
    const last = Q1.slots[3].key
    expect((await turnOf(await send(d))).progress_signal).toBe(last)
    expect((await talkRow(d))!.progress_signal_sent).toBe(1)
    expect((await turnOf(await send(d, body({ talk_version: 2 })))).progress_signal).toBeNull()
  })

  it('[AC-23.13] 위험한 낱말이 든 턴에는 진행 신호도 없고 버려진 답으로 세지도 않는다', async () => {
    const d = await talker()
    for (const [position, s] of Q1.slots.slice(0, 3).entries()) {
      await realDraft(d, `합성 ${s.key}`, { slot_key: s.key, position })
    }
    aiSays({ question: '정말 훌륭해요. 그다음은요?' })
    const turn = await turnOf(await send(d, body({ text: '가짜낱말 생각이 나요.' })))
    expect(turn.progress_signal).toBeNull()
    // 표시는 보통 턴처럼 남긴다 — 0으로 두면 DB에서 그 턴이 구별된다(DC-45)
    expect((await talkRow(d))!.progress_signal_sent).toBe(1)
    expect(await count('ai_usage_total', 'fallback_count > 0')).toBe(0)
  })

  it('[AC-23.13] 검사에서 버려진 답만 fallback_count에 센다', async () => {
    const fallbacks = () =>
      DB.prepare('SELECT sum(fallback_count) AS n FROM ai_usage_total').first<number>('n')
    const d = await talker()
    await send(d)
    expect(await fallbacks()).toBe(0)
    aiSays({ question: '정말 훌륭해요. 그다음은요?' })
    await send(d, body({ talk_version: 2 }))
    expect(await fallbacks()).toBe(1)
  })

  it('[I1] 학생 글과 AI 글은 DB 평문 칸에도 로그에도 오류 응답에도 없다', async () => {
    const logged: unknown[] = []
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...a) => void logged.push(...a))
    }
    const d = await talker()
    const b = body({ text: CANARY })
    aiSays({ slot_assignments: [{ part: '1.1', slot: S1.key }] })
    await send(d, b)
    expect(await count('slot_drafts', 'user_id = ?', d.userId)).toBe(1)
    const stale = await (await send(d, body({ text: CANARY }))).text()
    fetchMock.mockRejectedValue(new TypeError(CANARY))
    await send(d, body({ text: CANARY, talk_version: 2 }))
    expect(logged.length).toBeGreaterThan(0)
    for (const where of [JSON.stringify(logged), stale, await snapshot(d)]) {
      expect(where).not.toContain('카나리')
      expect(where).not.toContain(AI.question)
    }
  })
})

describe('칸에 담기', () => {
  const put = (part: string, slot: string) => ({ part, slot })
  const SAID = '  음 그니까 제가요  도서 대출을 만들엇어요. 그때 “왜 안 되지?”라고 했어요!\n끝  '
  const PIECES = [
    '음 그니까 제가요  도서 대출을 만들엇어요.',
    '그때 “왜 안 되지?”라고 했어요!',
    '끝',
  ]
  const draftRows = async (d: Device) =>
    (
      await DB.prepare('SELECT * FROM slot_drafts WHERE user_id = ? ORDER BY created_at, rowid')
        .bind(d.userId)
        .all<Record<string, string | number | null>>()
    ).results
  // DB를 다시 열어 [칸, 글]로 읽는다
  const drafts = async (d: Device) =>
    Promise.all(
      (await draftRows(d)).map(async (r) => [
        r.slot_key,
        await unseal('slot_drafts', d, r.id, r.body_enc),
      ]),
    )

  it('[I8] AI가 원문에 없는 글을 돌려줘도 칸에는 학생 원문만 담긴다', async () => {
    const d = await talker()
    aiSays({
      ack: '도서 대출 시스템을 주도적으로 개발하셨군요.',
      slot_assignments: [put('1.1', S1.key), put('1.2', S1.key)],
    })
    const turn = await turnOf(await send(d, body({ text: SAID })))
    expect(turn.reply.text).toContain('주도적으로')
    expect(await drafts(d)).toEqual([
      [S1.key, PIECES[0]],
      [S1.key, PIECES[1]],
    ])
    // AI가 본 글과 담긴 글이 같다
    expect(JSON.parse(sentInput()).recent.at(-1).parts).toEqual(
      PIECES.map((text, i) => ({ id: `1.${i + 1}`, text })),
    )
  })

  it('[I8] AI가 번호와 함께 바꿔 쓴 문장을 보내면 그 답은 모양 검사에서 버려지고 아무것도 담기지 않는다', async () => {
    const d = await talker()
    aiSays({ slot_assignments: [{ ...put('1.1', S1.key), text: '바꿔 쓴 문장' } as never] })
    const turn = await turnOf(await send(d))
    expect([turn.reply.kind, turn.placed]).toEqual(['fallback', []])
    expect(await drafts(d)).toEqual([])
  })

  it('[AC-31.5] 다른 대화의 조각 번호를 주면 버리고 칸은 그대로다', async () => {
    const d = await talker()
    await request(d, TALK, { start: 'fresh' }, env, Q2.code)
    for (const talk_version of [0, 2]) {
      await send(d, body({ text: '다른 대화의 말.', talk_version }), REAL, Q2.code)
    }
    // 3번 말은 다른 대화에만 있다. 0번은 AI 말, 1.9는 없는 조각이다
    aiSays({ slot_assignments: [put('3.1', S1.key), put('0.1', S1.key), put('1.9', S1.key)] })
    const turn = await turnOf(await send(d))
    expect(turn.reply.text).toBe(AI.question) // 틀린 배정만 버린다
    expect(turn.placed).toEqual([])
    expect(await drafts(d)).toEqual([])
  })

  it('[AC-31.5] 교수님 말이 버려져도 맞는 배정은 담긴다', async () => {
    const d = await talker()
    aiSays({
      question: '정말 훌륭해요. 그다음은요?',
      slot_assignments: [put('1.1', S1.key), put('1.2', '없는칸')],
    })
    const turn = await turnOf(await send(d, body({ text: SAID })))
    expect(turn.reply.kind).toBe('fallback')
    expect(await drafts(d)).toEqual([[S1.key, PIECES[0]]])
  })

  it('[AC-31.5] 위험한 낱말이 든 조각은 담기지 않고 다른 조각은 담긴다', async () => {
    const d = await talker()
    aiSays({ slot_assignments: [put('1.1', S1.key), put('1.2', S2.key)] })
    await send(d, body({ text: '가짜낱말 생각이 나요. 그래서 쉬었어요.' }))
    expect(await drafts(d)).toEqual([[S2.key, '그래서 쉬었어요.']])
  })

  it('[AC-22.15] 위험한 낱말이 든 말로 두 번째 칸이 차도 DB 평문은 보통 턴과 같고 글만 care 문장이다', async () => {
    const turnWith = async (first: string) => {
      const d = await talker()
      await realDraft(d, '전에 담긴 말')
      aiSays({ slot_assignments: [put('1.2', S2.key)] })
      const turn = await turnOf(await send(d, body({ text: `${first} 그래서 쉬었어요.` })))
      // 다음 턴에 중간 정리가 또 나오지 않는다
      aiSays()
      const next = await turnOf(await send(d, body({ text: '네, 그랬어요.', talk_version: 2 })))
      return { d, turn, next }
    }
    const normal = await turnWith('보통 생각이 나요.')
    const heavy = await turnWith('가짜낱말 생각이 나요.')
    expect(normal.turn.reply.kind).toBe('mid_recap')
    expect(normal.turn.reply.text).toContain('‘전에 담긴 말’')
    expect(heavy.turn.reply).toEqual({
      kind: 'mid_recap',
      text: [THANKS, CARE_LINE, ...HELP_LINES].join('\n'),
      target_slot: null,
      chips: [],
    })
    expect(heavy.turn.placed.map((p) => p.text)).toEqual(['그래서 쉬었어요.'])
    expect(heavy.next.reply.kind).not.toBe('mid_recap')
    expect(await plain(heavy.d)).toEqual(await plain(normal.d))
  })

  it('[AC-31.11] 응답의 placed는 담긴 초안이고 같은 번호로 다시 물어도, 대화를 다시 열어도 같다', async () => {
    const d = await talker()
    await realDraft(d, '전에 담긴 말')
    aiSays({ slot_assignments: [put('1.2', S1.key), put('1.3', S2.key)] })
    const b = body({ text: SAID })
    const first = await turnOf(await send(d, b))
    expect(first.placed.map((p) => [p.slot, p.text])).toEqual([
      [S1.key, PIECES[1]],
      [S2.key, PIECES[2]],
    ])
    expect(await turnOf(await send(d, b))).toEqual(first)
    const again = await app.request(
      TALK,
      { headers: { ...writeHeaders(d), 'x-question-code': Q1.code } },
      env,
    )
    const { talk: view } = (await again.json()) as {
      talk: { slots: { key: string; drafts: { id: string; text: string }[] }[] }
    }
    const shown = view.slots.flatMap((s) => s.drafts.map((x) => ({ slot: s.key, ...x })))
    expect(shown.map((x) => x.text)).toEqual(['전에 담긴 말', PIECES[1], PIECES[2]])
    for (const p of first.placed) expect(shown).toContainEqual(p)
  })

  it('[AC-31.9] 초안은 칸 맨 뒤에 말한 순서로 붙고 출처와 대화의 판을 이어받는다', async () => {
    const d = await talker()
    await run('UPDATE talks SET prompt_version = 7 WHERE user_id = ?', d.userId)
    await realDraft(d, '전에 담긴 말', { position: 4 })
    await realDraft(d, '다른 문항의 말', { question_code: Q2.code, position: 9 })
    await realDraft(d, '다른 칸의 말', { slot_key: S2.key, position: 7 })
    aiSays({ slot_assignments: [put('1.3', S1.key), put('1.1', S1.key)] })
    await send(d, body({ text: SAID }))
    const rows = (await draftRows(d)).filter(
      (r) => r.question_code === Q1.code && r.slot_key === S1.key,
    )
    const source = (await messages(d))[1].id
    expect(rows.slice(1).map((r) => [r.position, r.source_fragment_no])).toEqual([
      [5, 1],
      [6, 3],
    ])
    for (const r of rows.slice(1)) {
      expect(r).toMatchObject({
        source_message_id: source,
        question_version: Q1.version,
        prompt_version: 7,
        excluded_reason: null,
        scene_id: null,
      })
    }
  })

  it('[AC-31.8] 담긴 조각은 다시 담기지 않고, 앞 말에서 안 담긴 조각은 나중에 담길 수 있다', async () => {
    const d = await talker()
    aiSays({ slot_assignments: [put('1.2', S1.key)] })
    await send(d, body({ text: SAID }))
    aiSays({ slot_assignments: [put('1.2', S2.key), put('3.1', S2.key), put('1.3', S2.key)] })
    const second = await turnOf(await send(d, body({ text: '네 맞아요.', talk_version: 2 })))
    expect(second.placed.map((p) => p.text)).toEqual([PIECES[2], '네 맞아요.'])
    expect(await drafts(d)).toEqual([
      [S1.key, PIECES[1]],
      [S2.key, PIECES[2]],
      [S2.key, '네 맞아요.'],
    ])
  })

  it('[AC-31.7] 답이 버려지거나 안내로 바뀌거나 모양이 깨지면 아무것도 담지 않는다', async () => {
    const over = { slot_assignments: [put('1.1', S1.key)] }
    const cases: [string, (d: Device) => unknown][] = [
      [
        '넘김',
        (d) =>
          during(
            () => run('UPDATE talks SET pending_reply_to = NULL WHERE user_id = ?', d.userId),
            over,
          ),
      ],
      ['오류', () => fetchMock.mockRejectedValue(new TypeError('x'))],
      ['모양', () => aiSays({ ...over, question: '' })],
    ]
    for (const [name, arrange] of cases) {
      const d = await talker()
      arrange(d)
      const turn = await turnOf(await send(d))
      expect([name, turn.placed, await drafts(d), await studentSaid(d)]).toEqual([name, [], [], 1])
    }
  })

  it('[AC-31.10] 세 번째 물음의 답이 담기면 칸이 닫히지 않고, 안 담기면 닫힌다', async () => {
    for (const [slot, closed] of [
      [S1.key, null],
      [S2.key, 'limit'],
    ] as const) {
      const d = await talker()
      await run(
        'UPDATE talk_slot_states SET asked_count = 3 WHERE user_id = ? AND slot_key = ?',
        d.userId,
        S1.key,
      )
      aiSays({ slot_assignments: [put('1.1', slot)] })
      await send(d)
      expect((await slotRow(d, S1.key))!.closed_reason).toBe(closed)
    }
  })

  it('[AC-31.10] 이유 칸에 담긴 말의 뜻을 확인하면 그 칸의 확인을 쓴 것으로 남는다', async () => {
    const d = await talker()
    const why = Q1.slots.find((s) => s.role === 'thought')!.key
    aiSays({
      question: '직접 해 보고 싶었다는 뜻이에요?',
      target_slot: why,
      slot_assignments: [put('1.1', why)],
    })
    const turn = await turnOf(await send(d))
    expect(turn.reply.kind).toBe('confirm')
    expect(await slotRow(d, why)).toMatchObject({ confirm_used: 1, asked_count: 0 })
  })

  it('[AC-31.4] mock 교수님과 여러 번 이야기해도 칸의 모든 글이 학생이 한 말에 있다', async () => {
    const d = await talker()
    const said: string[] = []
    let version = 0
    for (let i = 1; i <= 6; i++) {
      said.push(`합성 ${i}번째 이야기예요. 그래서 ${i}번 더 해 봤어요!`)
      const turn = await turnOf(
        await send(d, body({ talk_version: version, text: said.at(-1) }), env),
      )
      version = turn.talk.version
    }
    const rows = await draftRows(d)
    expect(rows).toHaveLength(12)
    for (const r of rows) {
      const from = (await messages(d)).find((m) => m.id === r.source_message_id)!
      const original = await unseal('talk_messages', d, from.id, from.body_enc)
      expect(said).toContain(original)
      expect(original).toContain(await unseal('slot_drafts', d, r.id, r.body_enc))
    }
    expect(new Set(rows.map((r) => r.slot_key)).size).toBe(Q1.slots.length)
  })

  // 번호 검사가 먼저 거르는 경우에도 SQL 혼자 지키는지 본다
  it('[I8] AI 말·남의 말·다른 대화의 말·제외된 말·닫힌 칸이면 저장 SQL이 한 줄도 넣지 않는다', async () => {
    async function ready() {
      const d = await talker()
      const talkId = String((await talkRow(d))!.id)
      const mid = uuid()
      await startTurn(DB, {
        id: mid,
        talkId,
        userId: d.userId,
        clientSendId: uuid(),
        seenVersion: 0,
        help: null,
        body: enc(4) as never,
        now: Date.now(),
        cutoff: 0,
      })
      const finish = (messageId: string, times = 1) =>
        finishTurn(DB, {
          id: uuid(),
          talkId,
          userId: d.userId,
          replyTo: mid,
          kind: 'question',
          targetSlot: null,
          body: enc(4) as never,
          consecutiveQuestions: 1,
          tipShown: 0,
          progressSignalSent: 0,
          wrapupSuggestions: 0,
          askedSlot: null,
          confirmedSlot: null,
          closedSlots: [],
          fallbackDay: null,
          failDay: null,
          noticeAt: null,
          drafts: Array.from({ length: times }, () => ({
            id: uuid(),
            slot: S1.key,
            messageId,
            fragmentNo: 1,
            body: enc(4) as never,
          })),
          now: Date.now(),
          cutoff: 0,
        })
      return { d, talkId, mid, finish }
    }
    type Ready = Awaited<ReturnType<typeof ready>>
    const cases: [string, (r: Ready) => Promise<string>][] = [
      ['AI 말', async ({ d }) => String((await messages(d))[0].id)],
      ['남의 말', async () => (await ready()).mid],
      [
        '다른 대화의 내 말',
        async ({ d }) => message(await talk(d.userId, { question_code: Q2.code }), d.userId),
      ],
      [
        '제외된 말',
        async ({ mid }) => {
          await run(`UPDATE talk_messages SET excluded_reason = 'removed' WHERE id = ?`, mid)
          return mid
        },
      ],
      [
        '닫힌 칸',
        async ({ d, mid }) => {
          await run(
            `UPDATE talk_slot_states SET closed_reason = 'skipped' WHERE user_id = ? AND slot_key = ?`,
            d.userId,
            S1.key,
          )
          return mid
        },
      ],
    ]
    for (const [name, arrange] of cases) {
      const r = await ready()
      const saved = await r.finish(await arrange(r))
      // 막힌 것은 초안뿐이고 답은 그대로 저장된다
      expect([name, saved, await draftRows(r.d)]).toEqual([name, true, []])
    }
    // 맞는 말이면 들어가고, 같은 조각이 두 번 와도 하나다(AC-31.8)
    const ok = await ready()
    expect(await ok.finish(ok.mid, 2)).toBe(true)
    expect(await draftRows(ok.d)).toHaveLength(1)
    // 답 기다림 표시가 없으면 답도 초안도 없다(AC-31.7)
    const late = await ready()
    await run('UPDATE talks SET pending_reply_to = NULL WHERE id = ?', late.talkId)
    expect([await late.finish(late.mid), await draftRows(late.d)]).toEqual([false, []])
  })
})

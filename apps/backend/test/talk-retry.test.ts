// 늦음·멈춤·한도 안내와 [다시 보내기](스펙 32) — 진짜 로컬 D1 + 가짜 OpenAI(fetch만 바꿈).
// 학생 글은 합성만(D-048-4).
import { env } from 'cloudflare:workers'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { callAI } from '../src/aiGateway/gateway'
import { catalog } from '../src/catalog/catalog'
import { CONSENT_VERSION } from '../src/consent/consent'
import { makeCanary } from '../src/crypto/canary'
import { composeNotice } from '../src/guard/compose'
import { DELAY, HELP_LINES, STOPPED } from '../src/guard/phrases'
import app from '../src/index'
import { openAgainDay } from '../src/limits/reopen'
import { LIMITS, reserveAiCall } from '../src/limits/usage'
import { dayKst } from '../src/shared/clock'
import { finishTurn, startRetry, type Reply } from '../src/talk/turn.repo'
import { CARE_WORDS } from '../src/turnPolicy/careWords'
import { createStudent, loginAs, writeHeaders, type Device } from './helpers'
import { DB, count, enc, run, uuid } from './rows'

beforeAll(() => void (CARE_WORDS as string[]).push('가짜낱말'))

const [Q1, Q2] = catalog.listQuestions()
const [S1, S2] = Q1.slots
const PATH = '/api/v2/question/talk'
const REAL: Env = { ...env, AI_MODE: 'openai', OPENAI_API_KEY: 'test'.repeat(8) } as never
const QUESTION = '그때 제일 먼저 해 본 건 뭐였어요?'
const HELP = HELP_LINES.join('\n')

type Turn = {
  reply: { kind: string; text: string } | null
  ai_status: string
  retry_available?: true
  placed: { slot: string; text: string }[]
  talk: { version: number }
}
type Talk = {
  version: number
  messages: { role: string; kind: string | null; text: string }[]
  retry_available?: true
  retry_send_id?: string
}

// ───── 가짜 OpenAI ─────
const fetchMock = vi.fn<typeof fetch>()
const aiReply = (question = QUESTION, slot_assignments: { part: string; slot: string }[] = []) => {
  const out = {
    ack: '',
    question,
    target_slot: S2.key,
    slot_assignments,
    caution_item: null,
  }
  const content = [{ type: 'output_text', text: JSON.stringify(out) }]
  return Response.json({ status: 'completed', output: [{ type: 'message', content }] })
}
const aiSays = () => fetchMock.mockImplementation(async () => aiReply())
const aiFails = () => fetchMock.mockImplementation(async () => new Response('{}', { status: 500 }))
// 손으로 놓아줄 때까지 답하지 않는 AI. 다음 한 번의 호출에만 쓰인다
function slowOnce(make: () => Response) {
  let release = () => {}
  let arrived = () => {}
  const called = new Promise<void>((r) => (arrived = r))
  const gate = new Promise<void>((r) => (release = r))
  fetchMock.mockImplementationOnce(async () => {
    arrived()
    await gate
    return make()
  })
  return { called, release: () => release() }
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
afterEach(() => vi.unstubAllGlobals())

// ───── 재료 ─────
const post = (d: Device, path: string, body: unknown, e: Env) =>
  app.request(
    path,
    {
      method: 'POST',
      headers: { ...writeHeaders(d), 'x-question-code': Q1.code },
      body: JSON.stringify(body),
    },
    e,
  )
async function talker() {
  const d = await loginAs(await createStudent())
  await run('UPDATE users SET ai_consent_version = ? WHERE id = ?', CONSENT_VERSION, d.userId)
  await post(d, PATH, { start: 'fresh' }, env)
  return d
}
const send = (d: Device, id: string, version: number, text = '합성 이야기예요.', e = REAL) =>
  post(d, `${PATH}/turns`, { client_send_id: id, talk_version: version, text }, e)
const retry = (d: Device, id: string, version: number, e = REAL) =>
  post(d, `${PATH}/turns`, { client_send_id: id, talk_version: version, retry: true }, e)
const turnOf = async (res: Response | Promise<Response>) => {
  const r = await res
  expect(r.status).toBe(200)
  return (await r.json()) as Turn
}
const errorOf = async (res: Response) => [
  res.status,
  ((await res.json()) as { error: { code: string } }).error.code,
]
const getTalk = async (d: Device) => {
  const res = await app.request(
    PATH,
    { headers: { cookie: d.cookie, 'x-question-code': Q1.code } },
    env,
  )
  return ((await res.json()) as { talk: Talk }).talk
}
const talkRow = async (d: Device) =>
  (await DB.prepare('SELECT * FROM talks WHERE user_id = ?').bind(d.userId).first<{
    id: string
    version: number
    pending_reply_to: string | null
    last_student_message_at: number | null
  }>())!
const said = (d: Device) => count('talk_messages', `user_id = ? AND role = 'student'`, d.userId)
const replies = (d: Device) =>
  count('talk_messages', 'user_id = ? AND reply_to IS NOT NULL', d.userId)
const studentId = async (d: Device) =>
  (await DB.prepare(`SELECT id FROM talk_messages WHERE user_id = ? AND role = 'student'`)
    .bind(d.userId)
    .first<string>('id'))!
const calls = async (d: Device) =>
  (await DB.prepare('SELECT count FROM ai_usage WHERE user_id = ?')
    .bind(d.userId)
    .first<number>('count')) ?? 0
const fails = async () =>
  (await DB.prepare('SELECT sum(fail_count) AS n FROM ai_usage_total').first<number>('n')) ?? 0
// 이 대화의 모든 말을 10초 전 일로 만든다
const tenSecondsLater = (d: Device) =>
  run(
    `UPDATE talk_messages SET created_at = created_at - 10000
     WHERE user_id = ? AND (role = 'student' OR turn_kind = 'delay')`,
    d.userId,
  )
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
// 첫 시도가 오류로 끝난 대화
async function delayed(text?: string) {
  const d = await talker()
  const id = uuid()
  aiFails()
  const turn = await turnOf(send(d, id, 0, text))
  aiSays()
  fetchMock.mockClear()
  return { d, id, turn, version: turn.talk.version }
}

describe('안내 고르기', () => {
  it('[AC-32.1] AI가 4초를 넘기면 delay 턴이 생기고 학생 말은 남는다', async () => {
    const d = await talker()
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_ok, no) => init!.signal!.addEventListener('abort', () => no(new Error('x')))),
    )
    const turn = await turnOf(send(d, uuid(), 0))
    expect(turn).toMatchObject({
      reply: { kind: 'delay', text: DELAY },
      ai_status: 'delay',
      retry_available: true,
    })
    expect([await said(d), await replies(d), await calls(d), await fails()]).toEqual([1, 1, 1, 1])
    expect(fetchMock).toHaveBeenCalledTimes(1) // 자동 재시도 없음
  }, 10_000)

  it('[AC-32.2] 연달아 두 번 실패하면 ai_status가 stopped다', async () => {
    const again = await delayed()
    aiFails()
    const second = await turnOf(retry(again.d, again.id, again.version))
    expect(second).toMatchObject({
      reply: { kind: 'delay', text: STOPPED },
      ai_status: 'stopped',
      retry_available: true,
    })
    // 같은 번호로 다시 물어도 같은 안내다
    expect(await turnOf(send(again.d, again.id, 0))).toEqual(second)
    expect([await said(again.d), await replies(again.d)]).toEqual([1, 1])

    const next = await delayed()
    aiFails()
    const other = await turnOf(send(next.d, uuid(), next.version))
    expect([other.ai_status, other.reply!.text]).toEqual(['stopped', STOPPED])
  })

  it('[AC-32.2] 사이에 답을 한 번 받으면 연달아가 아니다', async () => {
    const { d, version } = await delayed()
    const ok = await turnOf(send(d, uuid(), version))
    expect([ok.ai_status, ok.retry_available]).toEqual(['ok', undefined])
    aiFails()
    expect((await turnOf(send(d, uuid(), ok.talk.version))).ai_status).toBe('delay')
  })

  it('[I12] 한도에 막힌 턴은 밖으로 나가지 않고 다시 쓸 수 있는 날짜를 알린다', async () => {
    const now = Date.now()
    const day = dayKst(now)
    const d = await talker()
    await run(
      'INSERT INTO ai_usage (user_id, day_kst, count) VALUES (?, ?, ?)',
      d.userId,
      day,
      LIMITS.studentDay,
    )
    const id = uuid()
    const turn = await turnOf(send(d, id, 0))
    const [, m, date] = openAgainDay('student_day', now).split('-').map(Number)
    expect(turn).toMatchObject({
      reply: {
        kind: 'delay',
        text: `MIRU를 더 쓸 수 없어요.\n${m}월 ${date}일부터 다시 쓸 수 있어요. 보낸 말은 그대로 있어요.`,
      },
      ai_status: 'limit',
      retry_available: true,
    })
    expect([await said(d), await calls(d), await fails()]).toEqual([1, LIMITS.studentDay, 0])
    expect(fetchMock).not.toHaveBeenCalled()

    // 한도가 풀리면 같은 말을 다시 보낼 수 있고, 그때의 첫 실패는 연달아가 아니다
    await run('DELETE FROM ai_usage WHERE user_id = ?', d.userId)
    aiFails()
    expect((await turnOf(retry(d, id, turn.talk.version))).ai_status).toBe('delay')

    await run('UPDATE ai_usage_total SET count = ?', LIMITS.totalMonth)
    await run(
      'UPDATE ai_usage_total SET day_kst = ?',
      `${day.slice(0, 7)}-${day.endsWith('01') ? '02' : '01'}`,
    )
    const monthly = await turnOf(send(await talker(), uuid(), 0))
    expect(monthly.ai_status).toBe('limit')
    expect(monthly.reply!.text).toContain('월 1일부터 다시 쓸 수 있어요.')
  })

  it('[AC-32.3] 다시 쓸 수 있는 날은 하루 한도면 한국의 다음 날, 월 한도면 다음 달 1일이다', () => {
    const at = (iso: string) => Date.parse(`${iso}+09:00`)
    for (const [hit, now, day] of [
      ['student_day', '2027-01-15T00:00:00', '2027-01-16'],
      ['total_day', '2027-01-31T23:59:59', '2027-02-01'],
      ['student_day', '2027-12-31T08:00:00', '2028-01-01'],
      ['total_month', '2027-01-15T12:00:00', '2027-02-01'],
      ['total_month', '2027-01-31T23:59:59', '2027-02-01'],
      ['total_month', '2027-12-01T00:00:00', '2028-01-01'],
    ] as const) {
      expect([hit, now, openAgainDay(hit, at(now))]).toEqual([hit, now, day])
    }
  })

  it('[AC-32.3] 한도가 대화가 끝난 뒤에 풀리면 말이 그대로 있다고 하지 않고 남는 날을 알린다', () => {
    const shown = (until: string, keptTo: string) =>
      composeNotice({ path: 'limit', until, keptTo }, Q1, false).body.split('\n')[1]
    expect(shown('2027-02-01', '2027-01-22')).toBe(
      '2월 1일부터 다시 쓸 수 있어요. 보낸 말은 1월 22일까지 남아 있어요.',
    )
    // 풀리는 날까지 남아 있으면 그날 이어 할 수 있다
    for (const keptTo of ['2027-02-01', '2027-02-03']) {
      expect(shown('2027-02-01', keptTo)).toBe(
        '2월 1일부터 다시 쓸 수 있어요. 보낸 말은 그대로 있어요.',
      )
    }
  })

  it('[AC-32.3] 남는 날은 마지막으로 직접 입력한 말부터 세고 도움 버튼·다시 보내기는 늘리지 않는다', async () => {
    const now = Date.now()
    const d = await talker()
    const old = now - 7 * 86_400_000 // 오늘 밤 12시에 끝나는 대화
    await run(
      'UPDATE talks SET created_at = ?, last_student_message_at = ? WHERE user_id = ?',
      old,
      old,
      d.userId,
    )
    await run(
      'INSERT INTO ai_usage (user_id, day_kst, count) VALUES (?, ?, ?)',
      d.userId,
      dayKst(now),
      LIMITS.studentDay,
    )
    const [, m, date] = dayKst(now).split('-').map(Number)
    const kept = `보낸 말은 ${m}월 ${date}일까지 남아 있어요.`
    const id = uuid()
    const help = { client_send_id: id, talk_version: 0, help: 'cant_remember' }
    const first = await turnOf(post(d, `${PATH}/turns`, help, REAL))
    expect(first.reply!.text).toContain(kept)
    const again = await turnOf(retry(d, id, first.talk.version))
    expect(again.reply!.text).toContain(kept)
    const typed = await turnOf(send(d, uuid(), again.talk.version))
    expect(typed.reply!.text).toContain('보낸 말은 그대로 있어요.')
  })

  it('[AC-32.3] 하루 전체와 월 한도에 함께 닿으면 다음 달 1일을 알린다', async () => {
    const d = await talker()
    const now = Date.parse('2027-01-15T12:00:00+09:00')
    await run(
      `INSERT INTO ai_usage_total (day_kst, count) VALUES ('2027-01-14', ?), ('2027-01-15', ?)`,
      LIMITS.totalMonth - LIMITS.totalDay,
      LIMITS.totalDay,
    )
    expect(await reserveAiCall(DB, d.userId, now)).toBe('total_month')
  })

  it('[AC-32.4] 위험한 낱말이 든 말이면 멈춤·한도 안내와 다시 보낸 답에도 도움 두 줄이 붙는다', async () => {
    const heavy = '가짜낱말 생각이 나요.'
    const { d, id, turn } = await delayed(heavy)
    expect(turn.reply!.text).toBe(`${DELAY}\n${HELP}`)
    aiFails()
    const stopped = await turnOf(retry(d, id, turn.talk.version))
    expect([stopped.ai_status, stopped.reply!.text]).toEqual(['stopped', `${STOPPED}\n${HELP}`])
    await run('UPDATE ai_usage SET count = ? WHERE user_id = ?', LIMITS.studentDay, d.userId)
    const limited = await turnOf(retry(d, id, stopped.talk.version))
    expect(limited.ai_status).toBe('limit')
    expect(limited.reply!.text.endsWith(HELP)).toBe(true)
    await run('UPDATE ai_usage SET count = 0 WHERE user_id = ?', d.userId)
    aiSays()
    const answered = await turnOf(retry(d, id, limited.talk.version))
    expect(answered.ai_status).toBe('ok')
    expect(answered.reply!.text.endsWith(HELP)).toBe(true)
  })

  it('[AC-32.5] fail_count는 부른 호출이 실패했을 때만 오른다', async () => {
    const status =
      (code: number, body = '{}') =>
      () =>
        fetchMock.mockImplementation(async () => new Response(body, { status: code }))
    const money = '{"error":{"code":"insufficient_quota","type":null}}'
    for (const [name, arrange, n] of [
      ['오류', status(500), 1],
      ['열쇠', status(401), 1],
      ['잔액', status(429, money), 1],
      ['모양', status(200, '{"status":"completed","output":[]}'), 0],
      ['스위치', () => run('UPDATE settings SET ai_calls_enabled = 0'), 0],
      ['통과', aiSays, 0],
    ] as const) {
      await run('UPDATE settings SET ai_calls_enabled = 1')
      await run('DELETE FROM ai_usage_total')
      // 세는 줄이 있어도 올리지 않는지 본다
      await run('INSERT INTO ai_usage_total (day_kst, count) VALUES (?, 1)', dayKst(Date.now()))
      await arrange()
      await send(await talker(), uuid(), 0)
      expect([name, await fails()]).toEqual([name, n])
    }
  })
})

describe('다시 보내기', () => {
  it('[AC-32.6] 다시 보내기는 새 학생 말을 만들지 않는다', async () => {
    const { d, id, version } = await delayed('도서 대출 프로그램을 만들었어요.')
    const clock = (await talkRow(d)).last_student_message_at
    const turn = await turnOf(retry(d, id, version))
    expect(turn).toMatchObject({ reply: { kind: 'question', text: QUESTION }, ai_status: 'ok' })
    expect('retry_available' in turn).toBe(false)
    expect([await said(d), await replies(d), await calls(d)]).toEqual([1, 1, 2])
    expect(await count('talk_messages', `user_id = ? AND turn_kind = 'delay'`, d.userId)).toBe(0)
    expect((await talkRow(d)).last_student_message_at).toBe(clock)
    // 보낸 것은 저장된 그 말이고 한 번만 실린다
    const sent = JSON.parse(String(fetchMock.mock.calls[0][1]!.body)) as { input: string }
    expect(sent.input.split('도서 대출 프로그램')).toHaveLength(2)
    expect(JSON.parse(sent.input).recent.at(-1)).toMatchObject({ no: 1, role: 'student' })
  })

  it('[AC-32.7] 다시 보낸 답이 오면 그 말의 조각도 같은 묶음에서 칸에 담기고 응답의 placed와 같다', async () => {
    const drafts = async (d: Device) =>
      (
        await DB.prepare(
          `SELECT slot_key, source_message_id, source_fragment_no FROM slot_drafts
           WHERE user_id = ? ORDER BY rowid`,
        )
          .bind(d.userId)
          .all()
      ).results
    const d = await talker()
    const first = await turnOf(send(d, uuid(), 0, '첫 이야기예요.'))
    const id = uuid()
    aiFails()
    const failed = await turnOf(
      send(d, id, first.talk.version, '목록이 비어 있었어요. 줄 번호부터 봤어요.'),
    )
    // 늦은 말은 아직 담지 않는다(BR-215)
    expect([failed.ai_status, failed.placed, await drafts(d)]).toEqual(['delay', [], []])

    // 조각 번호의 앞자리는 이 말의 대화 안 순서(3)다
    fetchMock.mockImplementation(async () =>
      aiReply(QUESTION, [
        { part: '3.1', slot: S1.key },
        { part: '3.2', slot: S2.key },
      ]),
    )
    const done = await turnOf(retry(d, id, failed.talk.version))
    expect(done.placed.map(({ slot, text }) => [slot, text])).toEqual([
      [S1.key, '목록이 비어 있었어요.'],
      [S2.key, '줄 번호부터 봤어요.'],
    ])
    const source = await DB.prepare('SELECT id FROM talk_messages WHERE client_send_id = ?')
      .bind(id)
      .first<string>('id')
    const saved = [
      { slot_key: S1.key, source_message_id: source, source_fragment_no: 1 },
      { slot_key: S2.key, source_message_id: source, source_fragment_no: 2 },
    ]
    expect(await drafts(d)).toEqual(saved)
    // 응답을 잃고 또 보내도 같은 답이고 더 담기지 않는다
    expect(await turnOf(retry(d, id, failed.talk.version))).toEqual(done)
    expect(await drafts(d)).toEqual(saved)
  })

  it('[AC-32.7] 다시 보내지 않고 새 말을 보내면 늦은 말의 조각도 그 턴에 한 번만 담긴다', async () => {
    const d = await talker()
    aiFails()
    const failed = await turnOf(send(d, uuid(), 0, '목록이 비어 있었어요.'))
    fetchMock.mockImplementation(async () => aiReply(QUESTION, [{ part: '1.1', slot: S1.key }]))
    const next = await turnOf(send(d, uuid(), failed.talk.version, '그다음 이야기예요.'))
    expect(next.placed.map(({ slot, text }) => [slot, text])).toEqual([
      [S1.key, '목록이 비어 있었어요.'],
    ])
    // AI가 같은 조각을 또 골라도 더 담기지 않는다
    const again = await turnOf(send(d, uuid(), next.talk.version, '또 이야기예요.'))
    expect(again.placed).toEqual([])
    expect(await count('slot_drafts', 'user_id = ?', d.userId)).toBe(1)
  })

  it('[AC-32.6] 도움 버튼만 누른 말도 그 버튼 그대로 다시 보낸다', async () => {
    const d = await talker()
    const id = uuid()
    aiFails()
    const body = { client_send_id: id, talk_version: 0, help: 'cant_remember' }
    const first = await turnOf(post(d, `${PATH}/turns`, body, REAL))
    aiSays()
    expect((await turnOf(retry(d, id, first.talk.version))).ai_status).toBe('ok')
    const sent = JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body)) as { input: string }
    expect(JSON.parse(sent.input).mode).toBe('memory_help')
  })

  it('[AC-32.6] retry는 글·도움 버튼과 함께 올 수 없고 true만 된다', async () => {
    const { d, id, version } = await delayed()
    const before = await snapshot(d)
    for (const over of [
      { text: '글', retry: true },
      { help: 'cant_remember', retry: true },
      { retry: false },
    ]) {
      const res = await post(
        d,
        `${PATH}/turns`,
        { client_send_id: id, talk_version: version, ...over },
        REAL,
      )
      expect(await errorOf(res)).toEqual([422, 'INVALID_INPUT'])
    }
    expect(await snapshot(d)).toBe(before)
  })

  it('[I5] 실패한 턴을 같은 client_send_id로 다시 보내면 AI를 다시 부르고 학생 말은 하나다', async () => {
    const { d, id, version } = await delayed()
    const done = await turnOf(retry(d, id, version))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const before = await snapshot(d)
    // 답이 생긴 뒤에는 어떻게 다시 보내도 그 답이다
    expect(await turnOf(retry(d, id, version))).toEqual(done)
    expect(await turnOf(retry(d, id, done.talk.version))).toEqual(done)
    expect(await turnOf(send(d, id, 0))).toEqual(done)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await snapshot(d)).toBe(before)
  })

  it('[I5] 다시 보내기를 두 탭에서 동시에 눌러도 학생 말은 하나이고 AI 답도 하나다', async () => {
    const { d, id, version } = await delayed()
    const all = await Promise.all(Array.from({ length: 6 }, () => retry(d, id, version)))
    for (const res of all) expect([200, 202]).toContain(res.status)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect([await said(d), await replies(d), await calls(d)]).toEqual([1, 1, 2])
  })

  it('[AC-32.9] 처리 중에는 202이고, 그 시도가 실패한 뒤 같은 요청이 또 와도 AI를 부르지 않는다', async () => {
    const { d, id, version } = await delayed()
    const ai = slowOnce(() => new Response('{}', { status: 500 }))
    const first = retry(d, id, version)
    await ai.called
    const before = await snapshot(d)
    expect((await retry(d, id, version)).status).toBe(202)
    expect((await send(d, id, 0)).status).toBe(202)
    expect(await errorOf(await send(d, uuid(), version + 1))).toEqual([409, 'PENDING_REPLY'])
    expect(await snapshot(d)).toBe(before)
    ai.release()
    const failed = await turnOf(first)
    expect(failed.ai_status).toBe('stopped')
    expect(await turnOf(retry(d, id, version))).toEqual(failed)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('[AC-32.8] 뒤에 다른 말이 있거나 없는 번호거나 넘긴 말이면 409이고 아무 줄도 안 바뀐다', async () => {
    const refused = async (d: Device, id: string, version: number) => {
      fetchMock.mockClear()
      const before = await snapshot(d)
      expect(await errorOf(await retry(d, id, version))).toEqual([409, 'RETRY_STALE'])
      expect(await snapshot(d)).toBe(before)
      expect(fetchMock).not.toHaveBeenCalled()
    }
    const a = await delayed()
    await refused(a.d, uuid(), a.version)
    const next = await turnOf(send(a.d, uuid(), a.version))
    await refused(a.d, a.id, next.talk.version)

    const b = await delayed()
    await run(
      `UPDATE talk_messages SET excluded_reason = 'skipped' WHERE user_id = ? AND role = 'student'`,
      b.d.userId,
    )
    await refused(b.d, b.id, b.version)
  })

  it('[AC-32.10] 다시 보낸 시도의 10초는 그 시도를 시작한 때부터 세고, 지나면 풀린다', async () => {
    const { d, id, version } = await delayed()
    await tenSecondsLater(d) // 첫 시도는 오래전 일이다
    const ai = slowOnce(aiReply)
    const first = retry(d, id, version)
    await ai.called
    expect((await retry(d, id, version)).status).toBe(202)
    await tenSecondsLater(d)
    const late = await turnOf(send(d, id, 0))
    expect([late.ai_status, late.reply!.text]).toEqual(['stopped', STOPPED]) // 연달아 두 번째
    expect(await fails()).toBe(2)
    ai.release()
    expect(await turnOf(first)).toEqual(late)
    expect(await replies(d)).toBe(1)
  })

  it('[AC-32.10] 앞 시도의 늦은 결과는 답이든 안내든 다음 시도의 자리에 쓰지 않는다', async () => {
    for (const late of [
      () => aiReply('늦게 온 물음이에요?', [{ part: '1.1', slot: S1.key }]),
      () => new Response('{}', { status: 500 }),
    ]) {
      const d = await talker()
      const id = uuid()
      const one = slowOnce(late)
      const first = send(d, id, 0)
      await one.called
      await tenSecondsLater(d)
      const two = slowOnce(aiReply)
      const second = retry(d, id, 1) // 10초가 지난 말은 안내를 거쳐 바로 다시 부른다
      await two.called
      one.release()
      await first
      expect((await talkRow(d)).pending_reply_to).not.toBeNull()
      two.release()
      expect((await turnOf(second)).reply).toMatchObject({ kind: 'question', text: QUESTION })
      expect([await said(d), await replies(d), await calls(d)]).toEqual([1, 1, 2])
      expect(await count('slot_drafts', 'user_id = ?', d.userId)).toBe(0) // 늦은 답의 배정도 버린다
    }
  })

  it('[AC-32.11] 동의·열쇠·지난 글이 막으면 아무 줄도 바꾸지 않고 저장되지 않았다고 하지 않는다', async () => {
    const { d, id, version } = await delayed()
    const before = await snapshot(d)
    const wrong = { ...REAL, TEXT_KEY_V1: btoa('best'.repeat(8)) } as Env
    expect(await errorOf(await retry(d, id, version, wrong))).toEqual([503, 'TEXT_UNAVAILABLE'])
    expect(await snapshot(d)).toBe(before)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('[AC-32.11] 다시 열기에서 누른 다시 보내기도 동의·열쇠·지난 글이 막으면 아무 줄도 바꾸지 않는다', async () => {
    const d = await talker()
    const id = uuid()
    const ai = slowOnce(aiReply)
    const first = send(d, id, 0)
    await ai.called
    await tenSecondsLater(d)
    fetchMock.mockClear()
    const blocked = async (code: [number, string], e = REAL) => {
      const before = [await snapshot(d), await fails()]
      expect(await errorOf(await retry(d, id, 1, e))).toEqual(code)
      expect([await snapshot(d), await fails()]).toEqual(before)
    }
    await blocked([503, 'TEXT_UNAVAILABLE'], {
      ...REAL,
      TEXT_KEY_V1: btoa('best'.repeat(8)),
    } as Env)
    const body = await DB.prepare(
      'SELECT body_enc FROM talk_messages WHERE user_id = ? AND position = 0',
    )
      .bind(d.userId)
      .first<string>('body_enc')
    const setFirst = (text: string) =>
      run(
        'UPDATE talk_messages SET body_enc = ? WHERE user_id = ? AND position = 0',
        text,
        d.userId,
      )
    await setFirst(enc(4))
    await blocked([503, 'TEXT_UNAVAILABLE'])
    await setFirst(body!)
    await run(`UPDATE users SET ai_consent_version = '2020-01-01' WHERE id = ?`, d.userId)
    await blocked([403, 'CONSENT_NEEDED'])
    expect(fetchMock).not.toHaveBeenCalled()
    // 동의한 뒤 같은 요청을 그대로 다시 보내면 AI를 부른다
    await run('UPDATE users SET ai_consent_version = ? WHERE id = ?', CONSENT_VERSION, d.userId)
    expect((await turnOf(retry(d, id, 1))).ai_status).toBe('ok')
    ai.release()
    await first
  })

  it('[I7] 동의서 판이 옛것이면 다시 보내기도 403이고 밖으로 나가지 않는다', async () => {
    const { d, id, version } = await delayed()
    await run(`UPDATE users SET ai_consent_version = '2020-01-01' WHERE id = ?`, d.userId)
    const before = await snapshot(d)
    expect(await errorOf(await retry(d, id, version))).toEqual([403, 'CONSENT_NEEDED'])
    expect(await snapshot(d)).toBe(before)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('[I6] 남의 말을 다시 보내면 없는 대화와 같은 404다', async () => {
    const { d, id, version } = await delayed()
    const before = await snapshot(d)
    const stranger = await loginAs(await createStudent())
    expect(await errorOf(await retry(stranger, id, version))).toEqual([404, 'NOT_FOUND'])
    expect(await snapshot(d)).toBe(before)
  })
})

// 진행 순서가 먼저 걸러 내는 경우에도 SQL 혼자 지키는지 본다
describe('다시 보내기의 SQL', () => {
  it('[AC-32.8] 시작 UPDATE는 조건이 하나라도 틀리면 아무것도 쓰지 않는다', async () => {
    const { d, version } = await delayed()
    const now = Date.now()
    const ask = {
      id: await studentId(d),
      talkId: (await talkRow(d)).id,
      userId: d.userId,
      seenVersion: version,
      now,
      cutoff: 0,
    }
    const refused = async (name: string, over: Partial<typeof ask> = {}) => {
      const before = await snapshot(d)
      const won = await startRetry(DB, { ...ask, ...over })
      expect([name, won, await snapshot(d)]).toEqual([name, false, before])
    }
    const during = async (name: string, set: string, undo: string) => {
      await run(set, d.userId)
      await refused(name)
      await run(undo, d.userId)
    }
    await refused('낡은 판', { seenVersion: version - 1 })
    await refused('만료', { cutoff: now + 60_000 })
    await refused('남의 대화', { userId: (await talker()).userId })
    await refused('없는 말', { id: uuid() })
    await during(
      '제외된 말',
      `UPDATE talk_messages SET excluded_reason = 'removed' WHERE user_id = ? AND role = 'student'`,
      `UPDATE talk_messages SET excluded_reason = NULL WHERE user_id = ?`,
    )
    await during(
      '진짜 답이 있음',
      `UPDATE talk_messages SET turn_kind = 'question' WHERE user_id = ? AND reply_to IS NOT NULL`,
      `UPDATE talk_messages SET turn_kind = 'delay' WHERE user_id = ? AND reply_to IS NOT NULL`,
    )
    await during(
      '뒤에 다른 말',
      `UPDATE talk_messages SET position = 9 WHERE user_id = ? AND position = 0`,
      `UPDATE talk_messages SET position = 0 WHERE user_id = ? AND position = 9`,
    )
    await during(
      '옛 동의',
      `UPDATE users SET ai_consent_version = 'old' WHERE id = ?`,
      `UPDATE users SET ai_consent_version = '${CONSENT_VERSION}' WHERE id = ?`,
    )
    expect(await startRetry(DB, ask)).toBe(true)
    await refused('답을 기다리는 중', { seenVersion: version + 1 })
  })

  it('[I2] 답을 쓸 때 지우는 것은 그 학생 말의 안내 줄 하나뿐이다', async () => {
    const mine = await delayed()
    const other = await delayed()
    const bystander = await snapshot(other.d)
    const now = Date.now()
    const id = await studentId(mine.d)
    const talkId = (await talkRow(mine.d)).id
    const base = { talkId, userId: mine.d.userId, now, cutoff: 0 }
    await startRetry(DB, { ...base, id, seenVersion: mine.version })
    const reply: Reply = {
      ...base,
      id: uuid(),
      replyTo: id,
      noticeAt: now,
      kind: 'question',
      targetSlot: S1.key,
      body: enc(4) as never,
      consecutiveQuestions: 1,
      tipShown: 0,
      progressSignalSent: 0,
      wrapupSuggestions: 0,
      askedSlot: null,
      confirmedSlot: null,
      closedSlots: [],
      drafts: [],
      fallbackDay: null,
      failDay: null,
    }
    const before = await snapshot(mine.d)
    // 앞 시도(안내 줄이 없던 때)의 결과
    expect(await finishTurn(DB, { ...reply, noticeAt: null })).toBe(false)
    expect(await snapshot(mine.d)).toBe(before)
    expect(await finishTurn(DB, reply)).toBe(true)
    const kinds = await DB.prepare(
      'SELECT role, turn_kind FROM talk_messages WHERE user_id = ? ORDER BY position',
    )
      .bind(mine.d.userId)
      .all()
    expect(kinds.results).toEqual([
      { role: 'ai', turn_kind: 'prepared' },
      { role: 'student', turn_kind: null },
      { role: 'ai', turn_kind: 'question' },
    ])
    expect(await snapshot(other.d)).toBe(bystander)
  })
})

describe('다시 열기', () => {
  it('[AC-32.13] 대화를 다시 열어도 DB 줄 수가 그대로다', async () => {
    const d = await talker()
    const id = uuid()
    const ai = slowOnce(aiReply)
    const first = send(d, id, 0, '가짜낱말 생각이 나요.')
    await ai.called
    // 10초가 안 됐으면 안내가 없다
    expect((await getTalk(d)).messages).toHaveLength(2)
    await tenSecondsLater(d)
    const before = [await snapshot(d), await fails()]
    const view = await getTalk(d)
    expect(view.messages.at(-1)).toEqual({ role: 'ai', kind: 'delay', text: `${DELAY}\n${HELP}` })
    expect(view).toMatchObject({ retry_available: true, retry_send_id: id, version: 1 })
    expect([await snapshot(d), await fails()]).toEqual(before)
    // 그 안내의 [다시 보내기]가 그대로 된다: 안내 줄 저장과 fail_count는 이 POST가 한다
    const turn = await turnOf(retry(d, view.retry_send_id!, view.version))
    expect(turn.ai_status).toBe('ok')
    expect([await said(d), await replies(d), await fails()]).toEqual([1, 1, 1])
    ai.release()
    expect(await turnOf(first)).toEqual(turn)
  })

  it('[AC-32.13] 다시 보낸 시도가 죽었으면 옛 안내 대신 멈춤 안내 하나만 보인다', async () => {
    const { d, id, version } = await delayed()
    const ai = slowOnce(aiReply)
    const first = retry(d, id, version)
    await ai.called
    await tenSecondsLater(d)
    const shown = (await getTalk(d)).messages.filter((m) => m.kind === 'delay')
    expect(shown).toEqual([{ role: 'ai', kind: 'delay', text: STOPPED }])
    expect((await turnOf(send(d, id, 0))).reply!.text).toBe(STOPPED) // POST가 쓰는 글과 같다
    ai.release()
    await first
  })

  it('[AC-32.14] 마지막 말이 안내 줄일 때만 retry_available과 전송 번호가 있다', async () => {
    const { d, id, version } = await delayed()
    const view = await getTalk(d)
    expect(view).toMatchObject({ retry_available: true, retry_send_id: id, version })
    await send(d, uuid(), version)
    const after = await getTalk(d)
    expect(after.messages.filter((m) => m.kind === 'delay')).toHaveLength(1) // 지난 안내는 남는다
    expect('retry_available' in after || 'retry_send_id' in after).toBe(false)
  })
})

describe('다시 보낸 답을 기다리는 동안', () => {
  it('[AC-32.14] 다시 열어 누르면 202로 기다렸다가 그 답을 받고 AI는 한 번이다', async () => {
    const { d, id, version } = await delayed()
    const ai = slowOnce(aiReply)
    const first = retry(d, id, version)
    await ai.called
    const view = await getTalk(d)
    expect(view).toMatchObject({ retry_available: true, retry_send_id: id })
    expect((await retry(d, id, view.version)).status).toBe(202)
    ai.release()
    const done = await turnOf(first)
    expect(await turnOf(retry(d, id, view.version))).toEqual(done)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('시험용 실패', () => {
  const ask = async (d: Device, over: Record<string, string>) => {
    const e = { ...env, AI_MODE: 'mock', ...over } as never
    return callAI(
      { env: e, userId: d.userId, now: Date.now() },
      { kind: 'turn', instructions: '', input: '{"recent":[]}', sources: [] },
    )
  }
  it('[AC-32.15] 개발·시험의 mock에서만 정한 이유로 실패하고 밖으로 나가지 않는다', async () => {
    const d = await talker()
    for (const reason of ['timeout', 'error', 'auth_error', 'provider_down', 'shape']) {
      expect(await ask(d, { AI_MOCK_FAIL: reason })).toEqual({ ok: false, reason })
      expect(await ask(d, { AI_MOCK_FAIL: reason, APP_ENV: 'development' })).toMatchObject({
        reason,
      })
      for (const APP_ENV of ['production', 'staging', '']) {
        expect(await ask(d, { AI_MOCK_FAIL: reason, APP_ENV })).toMatchObject({ ok: true })
      }
    }
    expect(await ask(d, { AI_MOCK_FAIL: '아무 말' })).toMatchObject({ ok: true })
    expect(fetchMock).not.toHaveBeenCalled()
    const real = { AI_MODE: 'openai', OPENAI_API_KEY: 'test'.repeat(8), AI_MOCK_FAIL: 'timeout' }
    await ask(d, real)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

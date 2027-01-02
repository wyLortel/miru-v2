// API-09 POST · API-10 GET /question/talk (스펙 20) — 진짜 로컬 D1에서(DC-22, I1·I2·I3·I6·I10).
// 학생 글은 합성만(D-048-4).
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildCatalog, catalog } from '../src/catalog/catalog'
import { questionsV1 } from '../src/catalog/questions.v1'
import { expiresAt } from '../src/cleanup/expiry'
import { makeCanary, sealKeyFor } from '../src/crypto/canary'
import { sealText } from '../src/crypto/textCrypto'
import app from '../src/index'
import { getTalk, openTalk } from '../src/talk/talk.service'
import { CANARY, createStudent, loginAs, writeHeaders, type Device } from './helpers'
import { DB, answer, count, draft, enc, message, run, sentence, talk, uuid } from './rows'

const DAY = 86_400_000
const [Q1, Q2] = catalog.listQuestions()
const PATH = '/api/v2/question/talk'

type Talk = {
  kind: string
  asking: string | null
  version: number
  messages: { role: string; kind: string | null; text: string }[]
  slots: {
    key: string
    label: string
    order: number
    closed: string | null
    drafts: { id: string; text: string }[]
  }[]
}

const newStudent = async () => loginAs(await createStudent())
const post = (d: Device, code?: string, body: unknown = { start: 'fresh' }) =>
  app.request(
    PATH,
    {
      method: 'POST',
      headers: { ...writeHeaders(d), ...(code && { 'x-question-code': code }) },
      body: JSON.stringify(body),
    },
    env,
  )
const get = (d: Device, code?: string, e: Env = env) =>
  app.request(PATH, { headers: { cookie: d.cookie, ...(code && { 'x-question-code': code }) } }, e)
const talkOf = async (res: Response) => ((await res.json()) as { talk: Talk }).talk
const errorOf = async (res: Response) =>
  ((await res.json()) as { error: { code: string; message: string; fields?: unknown } }).error

const sealed = async <T extends 'slot_drafts' | 'talk_messages'>(
  owner: string,
  table: T,
  rowId: string,
  text: string,
) => sealText(await sealKeyFor(env, DB), { owner, table, rowId, column: 'body_enc' }, text)

// 진짜로 잠근 초안·말
async function realDraft(userId: string, text: string, over: Record<string, unknown> = {}) {
  const id = uuid()
  const body_enc = await sealed(userId, 'slot_drafts', id, text)
  return draft(userId, { id, body_enc, question_code: Q1.code, slot_key: Q1.slots[0].key, ...over })
}
async function realMessage(t: string, userId: string, text: string, over = {}) {
  const id = uuid()
  const body_enc = await sealed(userId, 'talk_messages', id, text)
  return message(t, userId, { id, body_enc, created_at: Date.now(), ...over })
}
const talkAt = (userId: string, code: string, last: number, over: Record<string, unknown> = {}) =>
  talk(userId, { question_code: code, created_at: last, last_student_message_at: last, ...over })

// 이 학생의 대화 쪽 줄을 통째로 — "아무것도 안 바뀌었다"를 줄 수가 아니라 값으로 본다
async function snapshot(userId: string) {
  const out: unknown[] = []
  for (const table of ['talks', 'talk_messages', 'talk_slot_states', 'slot_drafts']) {
    const { results } = await DB.prepare(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY rowid`)
      .bind(userId)
      .all()
    out.push(results)
  }
  return JSON.stringify(out)
}

beforeEach(async () => {
  await run(
    `INSERT OR REPLACE INTO key_canaries (key_version, canary_enc, created_at) VALUES ('v1', ?, ?)`,
    await makeCanary(env.TEXT_KEY_V1),
    Date.now(),
  )
})

describe('POST /api/v2/question/talk — 새로 열기', () => {
  it('[AC-20.2] 처음 여는 대화는 201이고 첫 말은 문항 파일의 첫 물음 하나다', async () => {
    const d = await newStudent()
    const res = await post(d, Q1.code)
    expect(res.status).toBe(201)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({
      talk: {
        kind: 'explore',
        asking: Q1.slots[0].key,
        version: 0,
        messages: [{ role: 'ai', kind: 'prepared', text: Q1.first }],
        slots: Q1.slots.map((s, i) => ({
          key: s.key,
          label: s.label,
          order: i + 1,
          closed: null,
          drafts: [],
        })),
      },
    })
  })

  it('[AC-20.15] 칸 상태 줄이 칸마다 생기고 첫 물음은 첫 칸을 한 번 물은 것으로 센다', async () => {
    const d = await newStudent()
    await post(d, Q1.code)
    const { results } = await DB.prepare(
      `SELECT slot_key, asked_count, closed_reason FROM talk_slot_states WHERE user_id = ?`,
    )
      .bind(d.userId)
      .all<{ slot_key: string; asked_count: number; closed_reason: null }>()
    expect(Object.fromEntries(results.map((r) => [r.slot_key, r.asked_count]))).toEqual(
      Object.fromEntries(Q1.slots.map((s, i) => [s.key, i === 0 ? 1 : 0])),
    )
    const row = await DB.prepare(
      `SELECT consecutive_questions, last_student_message_at, question_version FROM talks WHERE user_id = ?`,
    )
      .bind(d.userId)
      .first()
    expect(row).toEqual({
      consecutive_questions: 1,
      last_student_message_at: null,
      question_version: Q1.version,
    })
  })

  it('[I3] 같은 문항 대화를 두 탭에서 시작해도 대화는 하나다', async () => {
    const d = await newStudent()
    const all = await Promise.all(Array.from({ length: 6 }, () => post(d, Q1.code)))
    expect(all.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 201])
    const views = await Promise.all(all.map(talkOf))
    for (const v of views) expect(v).toEqual(views[0])
    expect(await count('talks', 'user_id = ?', d.userId)).toBe(1)
    // 진 쪽이 첫 물음이나 칸 상태를 하나 더 남기지 않는다
    expect(await count('talk_messages', 'user_id = ?', d.userId)).toBe(1)
    expect(await count('talk_slot_states', 'user_id = ?', d.userId)).toBe(Q1.slots.length)
  })

  it('[I3] 끝난 대화를 두 탭에서 동시에 다시 열어도 새 대화는 하나이고 지워지지 않는다', async () => {
    const d = await newStudent()
    const old = await talkAt(d.userId, Q1.code, Date.now() - 9 * DAY)
    const all = await Promise.all(Array.from({ length: 6 }, () => post(d, Q1.code)))
    expect(all.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 201])
    expect(await count('talks', 'id = ?', old)).toBe(0)
    expect(await count('talks', 'user_id = ?', d.userId)).toBe(1)
    expect(await count('talk_messages', 'user_id = ?', d.userId)).toBe(1)
  })

  it('[AC-20.9] 은퇴 문항은 새 대화가 422이고 쉬는 대화는 그대로 열린다', async () => {
    const retired = buildCatalog([
      {
        ...questionsV1,
        questions: questionsV1.questions.map((q) =>
          q.code === Q1.code ? { ...q, retired: true } : q,
        ),
      },
    ])
    const userId = await createStudent()
    const now = Date.now()
    for (const start of ['fresh', 'resume'] as const) {
      expect(await openTalk(env, userId, Q1.code, start, now, retired)).toEqual({
        error: 'retired_question',
      })
    }
    expect(await count('talks', 'user_id = ?', userId)).toBe(0)
    await talkAt(userId, Q1.code, now)
    expect(await openTalk(env, userId, Q1.code, 'fresh', now, retired)).toMatchObject({
      created: false,
      talk: { kind: 'explore' },
    })
  })

  it('[AC-20.9] 은퇴 문항의 새 대화는 422이고 규칙 이름은 retired_question이다', async () => {
    const d = await newStudent()
    const spy = vi.spyOn(catalog, 'getQuestion').mockReturnValue({ ...Q1, retired: true })
    try {
      const res = await post(d, Q1.code)
      expect(res.status).toBe(422)
      expect(await errorOf(res)).toMatchObject({
        code: 'INVALID_INPUT',
        fields: [{ field: 'question', rule: 'retired_question' }],
      })
    } finally {
      spy.mockRestore()
    }
    expect(await count('talks', 'user_id = ?', d.userId)).toBe(0)
  })

  it('[AC-20.14] 로그인·위조 방지 값·본문 모양을 차례로 본다', async () => {
    const d = await newStudent()
    const bare = (headers: Record<string, string>) =>
      app.request(PATH, { method: 'POST', headers, body: '{"start":"fresh"}' }, env)
    const code = { 'x-question-code': Q1.code }
    const anonymous = await bare({ ...writeHeaders(), ...code })
    expect([anonymous.status, (await errorOf(anonymous)).code]).toEqual([401, 'UNAUTHORIZED'])
    const { 'x-csrf-token': _, ...noCsrf } = writeHeaders(d)
    const forged = await bare({ ...noCsrf, ...code })
    expect([forged.status, (await errorOf(forged)).code]).toEqual([403, 'FORBIDDEN'])
    for (const body of [
      {},
      { start: 'probe' },
      { start: 'scene' },
      { start: 'fresh', user_id: uuid() },
    ]) {
      const res = await post(d, Q1.code, body)
      expect(res.status, JSON.stringify(body)).toBe(422)
      expect(await errorOf(res)).toMatchObject({ code: 'INVALID_INPUT' })
    }
    expect((await app.request(PATH, { headers: code }, env)).status).toBe(401)
    expect(await count('talks', 'user_id = ?', d.userId)).toBe(0)
  })
})

describe('쉬는 대화 다시 열기', () => {
  it('[AC-20.1] 쉬는 대화는 POST도 GET도 지난 말과 칸을 그대로 돌려주고 아무것도 쓰지 않는다', async () => {
    const d = await newStudent()
    const t = await talkAt(d.userId, Q1.code, Date.now() - 2 * DAY, { version: 4 })
    await realMessage(t, d.userId, '뒤에 한 말', { position: 1 })
    await realMessage(t, d.userId, '먼저 한 말', { position: 0, excluded_reason: 'skipped' })
    const [k1, k2] = Q1.slots.map((s) => s.key)
    await run(
      `INSERT INTO talk_slot_states (talk_id, slot_key, user_id, closed_reason) VALUES (?, ?, ?, 'skipped')`,
      t,
      k2,
      d.userId,
    )
    const late = await realDraft(d.userId, '둘째 문장', { position: 1 })
    const first = await realDraft(d.userId, '첫 문장', { position: 0 })
    const before = await snapshot(d.userId)

    const opened = await post(d, Q1.code, { start: 'resume' })
    const read = await get(d, Q1.code)
    expect([opened.status, read.status]).toEqual([200, 200])
    const view = await talkOf(opened)
    expect(await talkOf(read)).toEqual(view)
    expect(view.version).toBe(4)
    // 7일 안에 돌아오면 첫마디를 새로 만들지 않는다(DC-29). 넘긴 말도 학생 화면에는 보인다
    expect(view.messages).toEqual([
      { role: 'student', kind: null, text: '먼저 한 말' },
      { role: 'student', kind: null, text: '뒤에 한 말' },
    ])
    expect(view.slots.find((s) => s.key === k1)!.drafts).toEqual([
      { id: first, text: '첫 문장' },
      { id: late, text: '둘째 문장' },
    ])
    expect(view.slots.find((s) => s.key === k2)!.closed).toBe('skipped')
    expect(await snapshot(d.userId)).toBe(before)
  })

  it('[AC-37.19] asking은 교수님이 마지막으로 물은 칸이고 늦음 안내는 건너뛴다', async () => {
    const d = await newStudent()
    const t = await talkAt(d.userId, Q1.code, Date.now())
    const ai = { role: 'ai', ai_kind: 'notice', client_send_id: null }
    const [, k2, k3] = Q1.slots.map((s) => s.key)
    await realMessage(t, d.userId, '앞 물음', {
      ...ai,
      position: 0,
      turn_kind: 'question',
      target_slot_key: k3,
    })
    await realMessage(t, d.userId, '물음', {
      ...ai,
      position: 1,
      turn_kind: 'question',
      target_slot_key: k2,
    })
    const mine = await realMessage(t, d.userId, '대답', { position: 2 })
    await realMessage(t, d.userId, '답이 늦어요.', {
      ...ai,
      position: 3,
      turn_kind: 'delay',
      ai_kind: 'reply',
      reply_to: mine,
    })
    expect((await talkOf(await get(d, Q1.code))).asking).toBe(k2)

    // 물음이 없는 말(중간 정리)이 마지막이면 묻는 칸이 없다
    await realMessage(t, d.userId, '모아 볼게요', { ...ai, position: 4, turn_kind: 'mid_recap' })
    expect((await talkOf(await get(d, Q1.code))).asking).toBeNull()
  })

  it('[AC-20.3] 새 판이 나와도 쉬는 대화의 칸 이름과 순서는 시작한 판 그대로다', async () => {
    const userId = await createStudent()
    const now = Date.now()
    await openTalk(env, userId, Q1.code, 'fresh', now)
    const both = buildCatalog([
      questionsV1,
      {
        ...questionsV1,
        version: 2,
        questions: questionsV1.questions.map((q) => ({
          ...q,
          labels: ['새 이름1', '새 이름2', '새 이름3', '새 이름4'] as const,
        })),
      },
    ])
    const labels = async (code: string) => {
      const opened = await openTalk(env, userId, code, 'fresh', now, both)
      return 'talk' in opened ? opened.talk.slots.map((s) => s.label) : opened
    }
    expect(await labels(Q1.code)).toEqual(Q1.slots.map((s) => s.label))
    // 지금 여는 대화는 새 판이다 — 두 판이 정말 다르다는 확인
    expect(await labels(Q2.code)).toEqual(['새 이름1', '새 이름2', '새 이름3', '새 이름4'])
  })

  it('[I2] 다른 문항으로 이동해도 대화는 지워지지 않는다', async () => {
    const d = await newStudent()
    await post(d, Q1.code)
    const before = await snapshot(d.userId)
    await post(d, Q2.code)
    await get(d, Q2.code)
    const back = await get(d, Q1.code)
    expect((await talkOf(back)).messages[0].text).toBe(Q1.first)
    await run('DELETE FROM talks WHERE user_id = ? AND question_code = ?', d.userId, Q2.code)
    expect(await snapshot(d.userId)).toBe(before)
  })

  it('[AC-20.8] 면접 연습이 쉬고 있으면 409이고 그 대화는 그대로다', async () => {
    const d = await newStudent()
    const s = await sentence(await answer(d.userId, Q1.code), d.userId)
    await talkAt(d.userId, Q1.code, Date.now(), { kind: 'probe', target_sentence_id: s })
    const before = await snapshot(d.userId)
    const res = await post(d, Q1.code)
    expect(res.status).toBe(409)
    expect((await errorOf(res)).code).toBe('TALK_EXISTS')
    expect(await snapshot(d.userId)).toBe(before)
    expect((await talkOf(await get(d, Q1.code))).kind).toBe('probe')
  })
})

describe('7일 만료', () => {
  it('[I10] 7일째 밤 12시(KST)가 지난 대화는 청소 전에도 열리지 않는다', async () => {
    const userId = await createStudent()
    const last = Date.now() - 3 * DAY
    const t = await talkAt(userId, Q1.code, last, { created_at: last - DAY })
    await realMessage(t, userId, '지난 말')
    const end = expiresAt(last)

    expect((await getTalk(env, userId, Q1.code, end - 1))?.messages[0].text).toBe('지난 말')
    expect(await openTalk(env, userId, Q1.code, 'fresh', end - 1)).toMatchObject({ created: false })

    expect(await getTalk(env, userId, Q1.code, end)).toBeNull()
    expect(await count('talks', 'id = ?', t)).toBe(1) // 조회는 지우지 않는다
    const opened = await openTalk(env, userId, Q1.code, 'fresh', end)
    expect(opened).toMatchObject({ created: true, talk: { messages: [{ text: Q1.first }] } })
    expect(await count('talks', 'id = ?', t)).toBe(0)
    expect(await count('talk_messages', 'talk_id = ?', t)).toBe(0)
  })

  it('[AC-20.5] 학생이 아직 말하지 않은 대화는 만든 시각부터 7일을 센다', async () => {
    const userId = await createStudent()
    const made = Date.now()
    await openTalk(env, userId, Q1.code, 'fresh', made)
    // 사이에 다시 열어도 시계가 늘지 않는다
    await openTalk(env, userId, Q1.code, 'fresh', made + 5 * DAY)
    expect(await getTalk(env, userId, Q1.code, expiresAt(made) - 1)).not.toBeNull()
    expect(await getTalk(env, userId, Q1.code, expiresAt(made))).toBeNull()
  })

  it('[I2] 끝난 대화를 새로 열 때 지우는 것은 그 학생의 그 문항 대화뿐이고 초안 글은 남는다', async () => {
    const [a, b] = [await createStudent(), await createStudent()]
    const old = Date.now() - 9 * DAY
    const mine = await talkAt(a, Q1.code, old)
    const otherQuestion = await talkAt(a, Q2.code, old)
    const otherStudent = await talkAt(b, Q1.code, old)
    const m = await realMessage(mine, a, '지워질 말', { created_at: old })
    const id = await realDraft(a, '남는 글', { source_message_id: m, source_fragment_no: 2 })
    const bodyOf = () => DB.prepare('SELECT * FROM slot_drafts WHERE id = ?').bind(id).first()
    const before = await bodyOf()

    await openTalk(env, a, Q1.code, 'fresh', Date.now())

    expect(await count('talks', 'id = ?', mine)).toBe(0)
    expect(await count('talks', 'id IN (?, ?)', otherQuestion, otherStudent)).toBe(2)
    // 출처와 조각 번호는 둘 다 비고 나머지는 그대로(DC-34)
    expect(await bodyOf()).toEqual({ ...before, source_message_id: null, source_fragment_no: null })
  })
})

describe('이어 하기 (resume)', () => {
  it('[AC-20.11] 대화가 지워진 문항은 코드 첫마디와 빈 칸의 준비된 물음으로 시작한다', async () => {
    const d = await newStudent()
    await realDraft(d.userId, CANARY)
    const res = await post(d, Q1.code, { start: 'resume' })
    expect(res.status).toBe(201)
    expect((await talkOf(res)).messages).toEqual([
      {
        role: 'ai',
        kind: 'resume',
        text: `지난번에는 ${Q1.slots[0].label}까지 이야기했어요. 마지막에 '${CANARY}'라고 했어요.`,
      },
      { role: 'ai', kind: 'prepared', text: Q1.slots[1].prepared[0] },
    ])
    const { results } = await DB.prepare(
      'SELECT slot_key FROM talk_slot_states WHERE user_id = ? AND asked_count = 1',
    )
      .bind(d.userId)
      .all()
    expect(results).toEqual([{ slot_key: Q1.slots[1].key }])
  })

  it('[AC-20.11] 학생이 넘긴 칸은 첫 물음으로 다시 묻지 않는다', async () => {
    const d = await newStudent()
    const [s1, s2, s3] = Q1.slots
    await realDraft(d.userId, '넘긴 말', { slot_key: s1.key, excluded_reason: 'skipped' })
    await realDraft(d.userId, '남은 말', { slot_key: s2.key })
    const { messages } = await talkOf(await post(d, Q1.code, { start: 'resume' }))
    expect(messages[0].text).not.toContain('넘긴 말')
    expect(messages[1].text).toBe(s3.prepared[0])
  })

  it('[AC-20.11] 넘긴 초안만 있으면 첫마디 없이 넘기지 않은 칸을 묻는다', async () => {
    const d = await newStudent()
    await realDraft(d.userId, '넘긴 말', { excluded_reason: 'skipped' })
    const { messages } = await talkOf(await post(d, Q1.code, { start: 'resume' }))
    expect(messages).toEqual([{ role: 'ai', kind: 'prepared', text: Q1.slots[1].prepared[0] }])
  })

  it('[AC-20.11] 한 번에 여러 칸에 담긴 말은 나중에 담긴 것을 인용한다', async () => {
    const d = await newStudent()
    const at = Date.now()
    const [s1, s2] = Q1.slots
    await realDraft(d.userId, '먼저 담긴 말', { slot_key: s1.key, position: 3, created_at: at })
    await realDraft(d.userId, '나중에 담긴 말', { slot_key: s2.key, position: 0, created_at: at })
    const { messages } = await talkOf(await post(d, Q1.code, { start: 'resume' }))
    expect(messages[0].text).toContain("마지막에 '나중에 담긴 말'라고")
  })

  it('[AC-20.11] 칸이 모두 찼으면 마지막 칸을 묻고 물은 횟수는 세지 않는다', async () => {
    const d = await newStudent()
    for (const s of Q1.slots) await realDraft(d.userId, `${s.label} 말`, { slot_key: s.key })
    const { messages } = await talkOf(await post(d, Q1.code, { start: 'resume' }))
    expect(messages[1].text).toBe(Q1.slots.at(-1)!.prepared[0])
    expect(await count('talk_slot_states', 'user_id = ? AND asked_count > 0', d.userId)).toBe(0)
  })

  it('[AC-20.3] 첫마디는 messages에만 있고 새로 열 때도 다시 열 때도 응답의 칸은 talk 하나다', async () => {
    const d = await newStudent()
    await realDraft(d.userId, CANARY)
    for (const res of [
      await post(d, Q1.code, { start: 'resume' }),
      await post(d, Q1.code, { start: 'resume' }),
      await get(d, Q1.code),
    ]) {
      const body = await res.text()
      expect(Object.keys(JSON.parse(body))).toEqual(['talk'])
      expect(body.split('지난번에는')).toHaveLength(2) // 같은 글은 한 번만
    }
  })

  it('[AC-20.11] 초안이 없으면 지난번 문장 없이 첫 물음만 보여 준다', async () => {
    const d = await newStudent()
    const { messages } = await talkOf(await post(d, Q1.code, { start: 'resume' }))
    expect(messages).toEqual([{ role: 'ai', kind: 'prepared', text: Q1.first }])
  })
})

describe('정리만 하려고 열기 (wrapup_only, 스펙 43)', () => {
  const only = { start: 'wrapup_only' }

  it('[AC-43.3] 대화가 지워진 문항에 초안이 있으면 resume과 같은 첫 말로 열려 정리 확인까지 읽힌다', async () => {
    const [a, b] = [await newStudent(), await newStudent()]
    for (const d of [a, b]) {
      await talkAt(d.userId, Q1.code, Date.now() - 9 * DAY)
      await realDraft(d.userId, CANARY)
    }
    const res = await post(a, Q1.code, only)
    expect(res.status).toBe(201)
    const { messages } = await talkOf(res)
    expect(messages).toEqual((await talkOf(await post(b, Q1.code, { start: 'resume' }))).messages)
    const wrapup = await app.request(
      '/api/v2/question/wrapup',
      { headers: { cookie: a.cookie, 'x-question-code': Q1.code } },
      env,
    )
    expect(wrapup.status).toBe(200)
    expect(await wrapup.text()).toContain(CANARY)
  })

  it('[AC-43.3] 쉬는 대화가 있으면 200이고 아무것도 쓰지 않는다', async () => {
    const d = await newStudent()
    await realMessage(await talkAt(d.userId, Q1.code, Date.now()), d.userId, '한 말')
    const before = await snapshot(d.userId)
    const res = await post(d, Q1.code, only)
    expect(res.status).toBe(200)
    expect((await talkOf(res)).messages[0].text).toBe('한 말')
    expect(await snapshot(d.userId)).toBe(before)
  })

  it('[AC-43.3] 초안이 없으면 404이고 대화를 만들지도 끝난 대화를 지우지도 않는다', async () => {
    const [d, other] = [await newStudent(), await newStudent()]
    await talkAt(d.userId, Q1.code, Date.now() - 9 * DAY)
    // 다른 문항과 다른 학생의 초안은 세지 않는다(I6)
    await realDraft(d.userId, '다른 문항 글', { question_code: Q2.code })
    await realDraft(other.userId, '다른 학생 글')
    const before = await snapshot(d.userId)
    const res = await post(d, Q1.code, only)
    expect([res.status, (await errorOf(res)).code]).toEqual([404, 'NOT_FOUND'])
    expect(await snapshot(d.userId)).toBe(before)
  })

  it('[AC-43.3] 면접 연습이 쉬고 있으면 409이고 그 대화는 그대로다', async () => {
    const d = await newStudent()
    await realDraft(d.userId, '남은 글')
    const s = await sentence(await answer(d.userId, Q1.code), d.userId)
    await talkAt(d.userId, Q1.code, Date.now(), { kind: 'probe', target_sentence_id: s })
    const before = await snapshot(d.userId)
    const res = await post(d, Q1.code, only)
    expect([res.status, (await errorOf(res)).code]).toEqual([409, 'TALK_EXISTS'])
    expect(await snapshot(d.userId)).toBe(before)
  })

  it('[AC-43.4] 은퇴 문항도 남은 초안은 정리하려고 열어 저장까지 되고, 새 이야기는 그대로 422다', async () => {
    const d = await newStudent()
    const left = await realDraft(d.userId, '남은 글')
    const spy = vi.spyOn(catalog, 'getQuestion').mockReturnValue({ ...Q1, retired: true })
    try {
      for (const start of ['fresh', 'resume']) {
        const res = await post(d, Q1.code, { start })
        expect(res.status, start).toBe(422)
        expect((await errorOf(res)).fields).toEqual([
          { field: 'question', rule: 'retired_question' },
        ])
      }
      expect(await count('talks', 'user_id = ?', d.userId)).toBe(0)
      expect((await post(d, Q1.code, only)).status).toBe(201)
      expect(await count('talks', 'user_id = ?', d.userId)).toBe(1)
      const read = await app.request(
        '/api/v2/question/wrapup',
        { headers: { cookie: d.cookie, 'x-question-code': Q1.code } },
        env,
      )
      const { talk_version, answer_version } = (await read.json()) as Record<string, number | null>
      const saved = await app.request(
        '/api/v2/question/wrapup/save',
        {
          method: 'POST',
          headers: { ...writeHeaders(d), 'x-question-code': Q1.code },
          body: JSON.stringify({
            talk_version,
            answer_version,
            selected_draft_ids: [left],
            shown_draft_ids: [left],
          }),
        },
        env,
      )
      expect([read.status, saved.status]).toEqual([200, 200])
    } finally {
      spy.mockRestore()
    }
    expect(await count('slot_drafts', 'user_id = ?', d.userId)).toBe(0)
  })
})

describe('남의 것·잠금', () => {
  it('[I6] 남의 대화를 열면 없는 대화와 같은 404다', async () => {
    const [a, b] = [await newStudent(), await newStudent()]
    await post(a, Q1.code)
    const seen = async (code?: string) => {
      const res = await get(b, code)
      const error = { ...(await errorOf(res)), request_id: '' }
      const headers = Object.fromEntries(res.headers)
      delete headers['x-request-id']
      return { status: res.status, error, headers }
    }
    const theirs = await seen(Q1.code)
    expect(theirs).toMatchObject({ status: 404, error: { code: 'NOT_FOUND' } })
    // 아무도 안 연 문항·없는 코드·숨은 문항·빠진 헤더
    for (const code of [Q2.code, 'zz_no_such', 'graph_scene', undefined]) {
      expect(await seen(code), String(code)).toEqual(theirs)
    }
  })

  it('[I6] 남의 대화와 초안이 있어도 내 새 대화에는 내 것만 있다', async () => {
    const [a, b] = [await newStudent(), await newStudent()]
    await realDraft(a.userId, CANARY)
    await post(a, Q1.code, { start: 'resume' })
    const before = await snapshot(a.userId)
    const res = await post(b, Q1.code, { start: 'resume' })
    expect(res.status).toBe(201)
    expect(await res.text()).not.toContain('카나리')
    expect(await snapshot(a.userId)).toBe(before)
  })

  it('[AC-20.10] 없는 문항 코드로는 대화가 생기지 않고 404다', async () => {
    const d = await newStudent()
    for (const code of ['zz_no_such', 'graph_scene', undefined]) {
      const res = await post(d, code)
      expect(res.status).toBe(404)
      expect(JSON.stringify(await res.json())).not.toContain('zz_no_such')
    }
    expect(await count('talks', 'user_id = ?', d.userId)).toBe(0)
  })

  it('[I1] 첫마디에 든 학생 원문은 DB에 평문으로 남지 않는다', async () => {
    const d = await newStudent()
    await realDraft(d.userId, CANARY)
    await post(d, Q1.code, { start: 'resume' })
    expect(await count('talk_messages', 'user_id = ?', d.userId)).toBe(2)
    const rows = await snapshot(d.userId)
    expect(rows).not.toContain('카나리')
    expect(rows).not.toContain('지난번에는')
  })

  it('[I1] 열쇠 확인값이 안 풀리면 503이고 끝난 대화도 지우지 않는다', async () => {
    const d = await newStudent()
    await talkAt(d.userId, Q1.code, Date.now() - 9 * DAY)
    const before = await snapshot(d.userId)
    // 처음 보는 열쇠 — 확인값은 옛 열쇠로 잠겨 있다
    const other = {
      ...env,
      TEXT_KEY_V1: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),
    }
    const res = await app.request(
      PATH,
      {
        method: 'POST',
        headers: { ...writeHeaders(d), 'x-question-code': Q1.code },
        body: '{"start":"fresh"}',
      },
      other,
    )
    expect(res.status).toBe(503)
    expect((await errorOf(res)).code).toBe('KEY_UNAVAILABLE')
    expect(await snapshot(d.userId)).toBe(before)
  })

  it('[AC-20.13] 저장된 글이 안 풀리면 잠시 열 수 없다고 말하고 글은 그대로 둔다', async () => {
    const d = await newStudent()
    const t = await talkAt(d.userId, Q1.code, Date.now())
    await message(t, d.userId, { body_enc: enc(4), created_at: Date.now() })
    const before = await snapshot(d.userId)
    for (const res of [
      await get(d, Q1.code),
      await get(d, Q1.code, { ...env, TEXT_KEY_V1: '' }),
      await post(d, Q1.code),
    ]) {
      expect(res.status).toBe(503)
      const error = await errorOf(res)
      expect(error.code).toBe('TEXT_UNAVAILABLE')
      expect(error.message).toContain('잠시 열 수 없어요')
      expect(error.message).not.toContain('저장되지')
    }
    expect(await snapshot(d.userId)).toBe(before)
  })
  it('[AC-20.13] 초안이 안 풀리면 fresh도 resume도 아무 줄을 바꾸지 않는다', async () => {
    const d = await newStudent()
    await talkAt(d.userId, Q1.code, Date.now() - 9 * DAY)
    await draft(d.userId, { question_code: Q1.code, slot_key: Q1.slots[0].key })
    const before = await snapshot(d.userId)
    for (const start of ['fresh', 'resume']) {
      const res = await post(d, Q1.code, { start })
      expect([res.status, (await errorOf(res)).code]).toEqual([503, 'TEXT_UNAVAILABLE'])
      expect(await snapshot(d.userId), start).toBe(before)
    }
  })
})

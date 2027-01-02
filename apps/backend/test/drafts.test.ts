// API-16 POST /question/drafts/move · API-17 POST /question/drafts/remove (스펙 40)
// 진짜 로컬 D1 + 가짜 OpenAI(fetch만 바꿈). 학생 글은 합성만(D-048-4).
import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildCatalog, catalog } from '../src/catalog/catalog'
import { questionsV1 } from '../src/catalog/questions.v1'
import { CONSENT_VERSION } from '../src/consent/consent'
import { makeCanary, sealKeyFor } from '../src/crypto/canary'
import { loadKeyring } from '../src/crypto/keyring'
import { sealText, type SealKey } from '../src/crypto/textCrypto'
import app from '../src/index'
import { moveToSlot } from '../src/talk/drafts'
import { finishTurn } from '../src/talk/turn.repo'
import { createStudent, loginAs, writeHeaders, type Device } from './helpers'
import { DB, count, draft, enc, message, run, talk, uuid } from './rows'

const [Q1, Q2] = catalog.listQuestions()
const [S1, S2, S3, S4] = Q1.slots
const TALK = '/api/v2/question/talk'
const MOVE = '/api/v2/question/drafts/move'
const REMOVE = '/api/v2/question/drafts/remove'
const DAY = 86_400_000
const REAL: Env = { ...env, AI_MODE: 'openai', OPENAI_API_KEY: 'test'.repeat(8) } as never

const fetchMock = vi.fn<typeof fetch>()
type Placing = { part: string; slot: string }[]
const aiReply = (slot_assignments: Placing = []) =>
  Response.json({
    status: 'completed',
    output: [
      {
        type: 'message',
        content: [
          {
            type: 'output_text',
            text: JSON.stringify({
              ack: '',
              question: '그때 제일 먼저 해 본 건 뭐였어요?',
              target_slot: S2.key,
              slot_assignments,
              caution_item: null,
            }),
          },
        ],
      },
    ],
  })

beforeEach(async () => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => aiReply())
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
async function newStudent() {
  const d = await loginAs(await createStudent())
  await run('UPDATE users SET ai_consent_version = ? WHERE id = ?', CONSENT_VERSION, d.userId)
  return d
}
const post = (d: Device | undefined, path: string, body: unknown, code: string | null = Q1.code) =>
  app.request(
    path,
    {
      method: 'POST',
      headers: { ...writeHeaders(d), ...(code && { 'x-question-code': code }) },
      body: JSON.stringify(body),
    },
    REAL,
  )
const move = (d: Device | undefined, id: string, slot: string, code?: string | null) =>
  post(d, MOVE, { draft_id: id, slot_key: slot }, code)
const remove = (d: Device | undefined, ids: string[], code?: string | null) =>
  post(d, REMOVE, { draft_ids: ids }, code)

const seal = async (d: Device, table: 'talk_messages' | 'slot_drafts', id: string, text: string) =>
  sealText(
    await sealKeyFor(env, DB),
    { owner: d.userId, table, rowId: id, column: 'body_enc' },
    text,
  )
async function realDraft(d: Device, text: string, over: Record<string, unknown> = {}) {
  const id = uuid()
  const body_enc = await seal(d, 'slot_drafts', id, text)
  const at = { question_code: Q1.code, slot_key: S1.key }
  return draft(d.userId, { id, body_enc, ...at, ...over })
}
async function realMessage(d: Device, talkId: string, position: number, text: string, over = {}) {
  const id = uuid()
  const body_enc = await seal(d, 'talk_messages', id, text)
  return message(talkId, d.userId, { id, position, body_enc, created_at: Date.now(), ...over })
}

const PART1 = '아버지가 입원하셨어요.'
const PART2 = '그래서 매일 병원에 갔어요.'
const OTHER = '도서 대출 프로그램을 만들었어요.'

// 쉬는 대화 하나: 첫 물음 → 두 조각짜리 말(m1) → 물음 → 다른 말(m2). 세 조각이 모두 칸에 담겨 있다
async function resting(last = Date.now()) {
  const d = await newStudent()
  const t = await talk(d.userId, {
    question_code: Q1.code,
    created_at: last,
    last_student_message_at: last,
  })
  for (const s of Q1.slots) {
    await run(
      'INSERT INTO talk_slot_states (talk_id, slot_key, user_id) VALUES (?, ?, ?)',
      t,
      s.key,
      d.userId,
    )
  }
  const ai = { role: 'ai', client_send_id: null, ai_kind: 'notice', turn_kind: 'prepared' }
  await realMessage(d, t, 0, '합성 물음 하나', { ...ai, target_slot_key: S1.key })
  const m1 = await realMessage(d, t, 1, `${PART1} ${PART2}`)
  await realMessage(d, t, 2, '합성 물음 둘', { ...ai, target_slot_key: S3.key })
  const m2 = await realMessage(d, t, 3, OTHER)
  const from = (source_message_id: string, source_fragment_no: number) => ({
    source_message_id,
    source_fragment_no,
  })
  const d1 = await realDraft(d, PART1, { slot_key: S1.key, ...from(m1, 1) })
  const d2 = await realDraft(d, PART2, { slot_key: S2.key, ...from(m1, 2) })
  const d3 = await realDraft(d, OTHER, { slot_key: S2.key, position: 1, ...from(m2, 1) })
  return { d, t, m1, m2, d1, d2, d3 }
}

type Row = Record<string, string | number | null>
const row = (table: string, id: string) =>
  DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first<Row>()
const versionOf = async (t: string) => (await row('talks', t))!.version
async function snapshot(d: Device) {
  const out: unknown[] = []
  for (const table of ['talks', 'talk_messages', 'talk_slot_states', 'slot_drafts']) {
    const rows = await DB.prepare(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY rowid`)
      .bind(d.userId)
      .all()
    out.push(rows.results)
  }
  return JSON.stringify(out)
}
const errorOf = async (res: Response) =>
  ((await res.json()) as { error: { code: string; fields?: unknown } }).error
// 막힌 요청: 상태와 이유가 맞고 줄도 그대로
async function expectBlocked(res: Response, d: Device, before: string, want: [number, string]) {
  const error = await errorOf(res)
  expect([res.status, error.code]).toEqual(want)
  expect(await snapshot(d)).toBe(before)
  return error
}

type View = {
  version: number
  messages: { role: string; kind: string | null; text: string }[]
  slots: { key: string; closed: string | null; drafts: { id: string; text: string }[] }[]
}
const viewOf = async (d: Device) => {
  const headers = { cookie: d.cookie, 'x-question-code': Q1.code }
  return ((await (await app.request(TALK, { headers }, env)).json()) as { talk: View }).talk
}
const say = async (d: Device, talk_version: unknown, text = '그다음에는 친구에게 물어봤어요.') => {
  const res = await post(d, `${TALK}/turns`, { client_send_id: uuid(), talk_version, text })
  expect(res.status).toBe(200)
  return (await res.json()) as { placed: { text: string }[]; ai_status: string }
}
const sentInput = () =>
  (JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body)) as { input: string }).input

describe('함께 지키는 것', () => {
  it('[AC-40.1] 옮기기 요청에 글자 칸이 있으면 422다', async () => {
    const { d, d1 } = await resting()
    const before = await snapshot(d)
    const res = await post(d, MOVE, { draft_id: d1, slot_key: S3.key, text: '고친 글' })
    const error = await expectBlocked(res, d, before, [422, 'INVALID_INPUT'])
    expect(error.fields).toEqual([{ field: 'text', rule: 'unrecognized_keys' }])
  })

  it.each([
    ['빼기에 글자 칸', REMOVE, { draft_ids: [uuid()], text: '글' }],
    ['고른 것이 없음', REMOVE, { draft_ids: [] }],
    ['100개를 넘음', REMOVE, { draft_ids: Array.from({ length: 101 }, uuid) }],
    ['번호 꼴이 아님', REMOVE, { draft_ids: ['아무 글'] }],
    ['옮길 칸이 없음', MOVE, { draft_id: uuid() }],
  ])('[AC-40.1] 모양이 틀리면 422다: %s', async (_, path, body) => {
    const d = await newStudent()
    const res = await post(d, path, body)
    expect([res.status, (await errorOf(res)).code]).toEqual([422, 'INVALID_INPUT'])
  })

  it('[I6] 남의 초안은 없는 초안과 똑같은 404이고 아무것도 안 바뀐다', async () => {
    const mine = await resting()
    const other = await resting()
    const before = [await snapshot(mine.d), await snapshot(other.d)]
    const shape = async (res: Response) => {
      const { error } = (await res.json()) as { error: Record<string, unknown> }
      const headers = [...res.headers.keys()].filter((h) => h !== 'x-request-id')
      return [res.status, { ...error, request_id: '' }, headers]
    }
    for (const call of [
      (id: string) => move(mine.d, id, S3.key),
      (id: string) => remove(mine.d, [id]),
    ]) {
      expect(await shape(await call(other.d1))).toEqual(await shape(await call(uuid())))
    }
    expect((await move(mine.d, other.d1, S3.key)).status).toBe(404)
    expect([await snapshot(mine.d), await snapshot(other.d)]).toEqual(before)
  })

  it('[AC-40.2] 다른 문항·장면의 초안, 없는 문항, 빠진 헤더도 404다', async () => {
    const { d, d1 } = await resting()
    const scene = uuid()
    await run(
      `INSERT INTO graph_scenes (id, user_id, point_enc, client_send_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      ...[scene, d.userId, enc(4), uuid(), Date.now(), Date.now()],
    )
    const inScene = await realDraft(d, OTHER, { question_code: 'graph_scene', scene_id: scene })
    const before = await snapshot(d)
    for (const [id, code] of [
      [d1, Q2.code],
      [d1, 'no_such_question'],
      [d1, null],
      [inScene, Q1.code],
      [inScene, 'graph_scene'],
    ] as const) {
      await expectBlocked(await move(d, id, S3.key, code), d, before, [404, 'NOT_FOUND'])
      await expectBlocked(await remove(d, [id], code), d, before, [404, 'NOT_FOUND'])
    }
  })

  it('[AC-40.3] 로그인하지 않으면 401, 위조 방지 값이 없으면 403이다', async () => {
    const { d, d1 } = await resting()
    const before = await snapshot(d)
    const noCsrf = { ...d, csrf: '' }
    await expectBlocked(await move(undefined, d1, S3.key), d, before, [401, 'UNAUTHORIZED'])
    await expectBlocked(await remove(undefined, [d1]), d, before, [401, 'UNAUTHORIZED'])
    await expectBlocked(await move(noCsrf, d1, S3.key), d, before, [403, 'FORBIDDEN'])
    await expectBlocked(await remove(noCsrf, [d1]), d, before, [403, 'FORBIDDEN'])
  })

  it('[AC-40.4] 바뀌면 대화 version이 1 오르고, 옛 version으로 보낸 말은 409다', async () => {
    const { d, t, d1, d3 } = await resting()
    expect(await (await move(d, d1, S3.key)).json()).toEqual({ talk_version: 1 })
    expect(await (await remove(d, [d3])).json()).toEqual({ drafts_left: 2, talk_version: 2 })
    expect(await versionOf(t)).toBe(2)
    const stale = await post(d, `${TALK}/turns`, {
      client_send_id: uuid(),
      talk_version: 1,
      text: OTHER,
    })
    expect([stale.status, (await errorOf(stale)).code]).toEqual([409, 'TALK_STALE'])
  })

  it('[AC-40.4] 대화가 없어도 옮기고 뺄 수 있고 talk_version은 없다', async () => {
    const d = await newStudent()
    const id = await realDraft(d, OTHER)
    const moved = await move(d, id, S2.key)
    expect([moved.status, await moved.json()]).toEqual([200, {}])
    const removed = await remove(d, [id])
    expect([removed.status, await removed.json()]).toEqual([200, { drafts_left: 0 }])
  })

  it('[I10] 7일이 지난 대화는 청소 전에도 바꾸지 않는다', async () => {
    const { d, t, m1, d1, d2 } = await resting(Date.now() - 9 * DAY)
    const before = [await row('talks', t), await row('talk_messages', m1)]
    expect(await (await move(d, d2, S3.key)).json()).toEqual({})
    expect(await (await remove(d, [d1])).json()).toEqual({ drafts_left: 2 })
    expect([await row('talks', t), await row('talk_messages', m1)]).toEqual(before)
    expect((await row('slot_drafts', d2))!.excluded_reason).toBe('removed')
  })
})

describe('옮기기', () => {
  it('[I8] 칸을 옮겨도 학생 문장은 한 글자도 바뀌지 않는다', async () => {
    const { d, d1 } = await resting()
    const before = (await row('slot_drafts', d1))!
    expect((await move(d, d1, S2.key)).status).toBe(200)
    const after = (await row('slot_drafts', d1))!
    expect(after).toMatchObject({ slot_key: S2.key, body_enc: before.body_enc })
    const slots = (await viewOf(d)).slots
    expect(slots[0].drafts).toEqual([])
    // 맨 뒤에 놓인다
    expect(slots[1].drafts.map((x) => x.text)).toEqual([PART2, OTHER, PART1])
  })

  it('[AC-40.6] 이 문항에 없는 칸이면 422다', async () => {
    const { d, d1 } = await resting()
    const before = await snapshot(d)
    for (const slot of ['now_doing', 'no_such_slot']) {
      const error = await expectBlocked(await move(d, d1, slot), d, before, [422, 'INVALID_INPUT'])
      expect(error.fields).toEqual([{ field: 'slot_key', rule: 'slot_key' }])
    }
  })

  it('[AC-40.6] 옛 판으로 시작한 대화에서는 새 판에만 있는 칸으로 옮길 수 없다', async () => {
    const both = buildCatalog([
      questionsV1,
      {
        ...questionsV1,
        version: 2,
        questions: questionsV1.questions.map((q) =>
          q.code === Q1.code ? { ...q, type: 'future_hope' as const, prepared: undefined } : q,
        ),
      },
    ])
    const { d, t, d1 } = await resting()
    const to = (slot: string) =>
      moveToSlot(env, d.userId, Q1.code, { draftId: d1, slot }, Date.now(), both)
    expect(await to('now_doing')).toEqual({ error: 'unknown_slot' })
    expect(await to(S3.key)).toEqual({ talk_version: 1 })
    await run('DELETE FROM talks WHERE id = ?', t)
    expect(await to(S2.key)).toEqual({ error: 'unknown_slot' })
    expect(await to('now_doing')).toEqual({})
  })

  it('[AC-40.17] 닫힌 칸으로 옮기면 그 한마디는 AI 재료에 없고 칸에는 그대로 보인다', async () => {
    const { d, d1 } = await resting()
    await run(
      `UPDATE talk_slot_states SET closed_reason = 'limit' WHERE user_id = ? AND slot_key = ?`,
      d.userId,
      S4.key,
    )
    expect((await move(d, d1, S4.key)).status).toBe(200)
    expect((await viewOf(d)).slots[3].drafts).toEqual([{ id: d1, text: PART1 }])
    await say(d, 1)
    expect(sentInput()).toContain(OTHER)
    expect(sentInput()).not.toContain(PART1)
    expect(sentInput()).not.toContain(PART2)
  })

  it('[AC-40.18] 답을 저장하기 직전에 옮겨 채운 칸은 limit으로 닫히지 않는다', async () => {
    const { d, t, m2, d1 } = await resting()
    await move(d, d1, S3.key)
    await run('UPDATE talks SET pending_reply_to = ? WHERE id = ?', m2, t)
    const id = uuid()
    const wrote = await finishTurn(DB, {
      id,
      talkId: t,
      userId: d.userId,
      replyTo: m2,
      noticeAt: null,
      kind: 'question',
      targetSlot: null,
      body: await sealText(
        await sealKeyFor(env, DB),
        { owner: d.userId, table: 'talk_messages', rowId: id, column: 'body_enc' } as const,
        '합성 답',
      ),
      consecutiveQuestions: 1,
      tipShown: 0,
      progressSignalSent: 0,
      wrapupSuggestions: 0,
      askedSlot: null,
      confirmedSlot: null,
      closedSlots: [S3.key, S4.key], // 옮기기 전에 둘 다 비었다고 읽었다
      drafts: [],
      fallbackDay: null,
      failDay: null,
      now: Date.now(),
      cutoff: 0,
    })
    expect(wrote).toBe(true)
    expect((await viewOf(d)).slots.map((s) => s.closed)).toEqual([null, null, null, 'limit'])
  })

  it('[AC-40.7] 같은 요청을 두 번 보내도 한 번 옮긴 것과 같다', async () => {
    const { d, d1 } = await resting()
    await move(d, d1, S2.key)
    const once = await snapshot(d)
    const again = await move(d, d1, S2.key)
    expect([again.status, await again.json()]).toEqual([200, { talk_version: 1 }])
    expect(await snapshot(d)).toBe(once)
  })
})

describe('옮긴 흔적(BR-416)', () => {
  // 장면을 물은 답이 첫 칸에만 담겨 있다
  async function onlyFirst() {
    const r = await resting()
    await run('DELETE FROM slot_drafts WHERE id IN (?, ?)', r.d2, r.d3)
    return r
  }
  const phase = () => (JSON.parse(sentInput()) as { phase: string }).phase

  it('[AC-40.8] 칸을 옮겨 채워도 실제 행동을 말하기 전에는 다음 단계로 가지 않는다', async () => {
    const { d, d1 } = await onlyFirst()
    await move(d, d1, S2.key)
    await say(d, 1)
    expect(phase()).toBe('process')
  })

  it('[AC-40.8] 교수님이 담은 칸으로 되돌리면 옮기지 않은 문장과 같다', async () => {
    const { d, d1 } = await onlyFirst()
    await run('UPDATE slot_drafts SET slot_key = ? WHERE id = ?', S2.key, d1)
    await move(d, d1, S3.key)
    await move(d, d1, S1.key)
    expect((await row('slot_drafts', d1))!.first_slot_key).toBe(S2.key) // 처음 칸만 남는다
    await move(d, d1, S2.key)
    await say(d, 3)
    expect(phase()).toBe('reflect')
  })

  it('[AC-40.8] 옮긴 적 없으면 비어 있고, DB는 칸 키 꼴이 아닌 글을 거절한다', async () => {
    const { d1 } = await onlyFirst()
    expect((await row('slot_drafts', d1))!.first_slot_key).toBeNull()
    await expect(
      run('UPDATE slot_drafts SET first_slot_key = ? WHERE id = ?', PART1, d1),
    ).rejects.toThrow(/CHECK/)
  })
})

describe('빼기', () => {
  it('[AC-40.11] 뺀 초안의 원래 한마디는 다음 AI 재료에 없다', async () => {
    const { d, m1, d1 } = await resting()
    const res = await remove(d, [d1])
    expect(await row('slot_drafts', d1)).toBeNull()
    expect((await row('talk_messages', m1))!.excluded_reason).toBe('removed')
    // 대화에는 그대로 보인다
    expect((await viewOf(d)).messages[1].text).toBe(`${PART1} ${PART2}`)

    const { talk_version } = (await res.json()) as { talk_version: number }
    expect((await say(d, talk_version)).ai_status).toBe('ok')
    expect(sentInput()).toContain(OTHER)
    expect(sentInput()).not.toContain(PART1)
    expect(sentInput()).not.toContain(PART2) // 옆 조각도
  })

  it('[AC-40.10] 남의 초안 번호 하나를 섞어 빼면 대화 버전도 말 표시도 바뀌지 않는다', async () => {
    const { d, d1 } = await resting()
    const other = await resting()
    await resumeTalk(d) // 첫마디가 d3을 인용한다
    const before = [await snapshot(d), await snapshot(other.d)]
    const all = await DB.prepare('SELECT id FROM slot_drafts WHERE user_id = ?')
      .bind(d.userId)
      .all<{ id: string }>()
    const ids = all.results.map((r) => r.id)
    expect(ids).toContain(d1)
    const res = await remove(d, [...ids, other.d1])
    expect(res.status).toBe(404)
    expect([await snapshot(d), await snapshot(other.d)]).toEqual(before)
  })

  it('[AC-40.10] 대화가 살아 있을 때 남의 번호를 섞어도 원래 한마디와 옆 조각은 그대로다', async () => {
    const { d, d1 } = await resting()
    const other = await resting()
    const before = [await snapshot(d), await snapshot(other.d)]
    expect((await remove(d, [d1, other.d1])).status).toBe(404)
    expect([await snapshot(d), await snapshot(other.d)]).toEqual(before)
  })

  it('[AC-40.9] 여러 개를 한 번에 빼고, 같은 번호를 두 번 적어도 된다', async () => {
    const { d, d1, d2, d3 } = await resting()
    const res = await remove(d, [d1, d2, d1])
    expect(await res.json()).toEqual({ drafts_left: 1, talk_version: 1 })
    expect(await count('slot_drafts', 'user_id = ?', d.userId)).toBe(1)
    expect((await row('slot_drafts', d3))!.excluded_reason).toBeNull()
  })

  it('[AC-40.10] 이미 뺀 초안을 다시 빼면 404이고 더 바뀌는 것은 없다', async () => {
    const { d, d1 } = await resting()
    await remove(d, [d1])
    await expectBlocked(await remove(d, [d1]), d, await snapshot(d), [404, 'NOT_FOUND'])
  })

  it('[AC-40.12] 대화가 지워진 뒤 새 대화에서도 옆 조각은 첫마디와 AI 재료에 없다', async () => {
    const { d, t, d1, d3 } = await resting()
    await remove(d, [d1, d3])
    await run('DELETE FROM talks WHERE id = ?', t)
    const res = await post(d, TALK, { start: 'resume' })
    const { talk: opened } = (await res.json()) as { talk: View }
    expect(opened.messages.map((m) => m.kind)).toEqual(['prepared']) // 쓸 초안이 없다
    await say(d, opened.version)
    expect(sentInput()).not.toContain(PART2)
  })

  it('[AC-40.13] 옆 조각은 칸에 그대로 보이고 그 칸은 찬 칸이다', async () => {
    const { d, d1, d2, d3 } = await resting()
    const res = await remove(d, [d1, d3])
    expect((await viewOf(d)).slots[1].drafts).toEqual([{ id: d2, text: PART2 }])
    await say(d, ((await res.json()) as { talk_version: number }).talk_version)
    const { question } = JSON.parse(sentInput()) as {
      question: { slots: { key: string; state: string }[] }
    }
    expect(question.slots.slice(0, 2)).toMatchObject([
      { key: S1.key, state: 'open_empty' },
      { key: S2.key, state: 'open_filled' },
    ])
  })

  it('[AC-40.13] 옆 조각만 있는 칸도 새 대화에서 찬 칸이라 물은 횟수를 세지 않는다', async () => {
    const d = await newStudent()
    for (const s of Q1.slots) {
      await realDraft(d, OTHER, { slot_key: s.key, excluded_reason: 'removed' })
    }
    expect((await post(d, TALK, { start: 'resume' })).status).toBe(201)
    expect(await count('talk_slot_states', 'user_id = ? AND asked_count > 0', d.userId)).toBe(0)
  })

  it('[AC-40.13] 행동 칸에 옆 조각만 남으면 비추기 근거로 세지 않는다', async () => {
    const { d, d1, d3 } = await resting()
    await remove(d, [d1, d3])
    await say(d, 1)
    expect((JSON.parse(sentInput()) as { phase: string }).phase).toBe('process')
  })

  it('[AC-40.21] 넘긴 칸의 초안을 옮긴 뒤 이어 열어도 넘긴 칸을 다시 묻지 않는다', async () => {
    const { d, t, d1, d3 } = await resting()
    await remove(d, [d3])
    // 둘째 칸을 넘겼다
    await run(
      `UPDATE slot_drafts SET excluded_reason = 'skipped' WHERE user_id = ? AND id <> ?`,
      d.userId,
      d1,
    )
    const skipped = await DB.prepare(
      `SELECT id FROM slot_drafts WHERE user_id = ? AND excluded_reason = 'skipped'`,
    )
      .bind(d.userId)
      .first<string>('id')
    await move(d, skipped!, S3.key)
    await run('DELETE FROM talks WHERE id = ?', t)
    const res = await post(d, TALK, { start: 'resume' })
    const { messages } = ((await res.json()) as { talk: View }).talk
    expect(messages.at(-1)!.text).toBe(S4.prepared[0])
    expect(messages.map((m) => m.text).join()).not.toContain(PART2)
  })

  it('[AC-40.13] 넘긴 칸의 옆 조각은 skipped로 남는다', async () => {
    const { d, d1, d2 } = await resting()
    await run(`UPDATE slot_drafts SET excluded_reason = 'skipped' WHERE id = ?`, d2)
    await remove(d, [d1])
    expect((await row('slot_drafts', d2))!.excluded_reason).toBe('skipped')
  })

  // 지난 대화가 지워지고 이어 열기로 만든 대화. 첫마디는 가장 늦게 담긴 초안(OTHER)을 인용한다
  async function resumeTalk(d: Device) {
    await run('DELETE FROM talks WHERE user_id = ?', d.userId)
    const res = await post(d, TALK, { start: 'resume' })
    expect(res.status).toBe(201)
    return ((await res.json()) as { talk: View }).talk
  }
  const WHERE = `지난번에는 ${S1.label}, ${S2.label}까지 이야기했어요.`

  it('[AC-40.14] 빼기를 하면 첫마디에 인용된 같은 문장도 정리된다', async () => {
    const { d, d3 } = await resting()
    const before = await resumeTalk(d)
    expect(before.messages[0].text).toBe(`${WHERE} 마지막에 '${OTHER}'라고 했어요.`)
    expect((await remove(d, [d3])).status).toBe(200)
    const after = await viewOf(d)
    expect(after.messages[0]).toEqual({ role: 'ai', kind: 'resume', text: WHERE })
    expect(after.messages.slice(1)).toEqual(before.messages.slice(1))
  })

  it('[AC-40.14] 인용되지 않은 문장을 빼면 첫마디는 그대로다', async () => {
    const { d, d1 } = await resting()
    const before = await resumeTalk(d)
    await remove(d, [d1])
    expect((await viewOf(d)).messages).toEqual(before.messages)
  })

  it('[AC-40.16] 첫마디를 풀 수 없으면 503이고 하나도 안 바뀐다', async () => {
    const { d, d3 } = await resting()
    await resumeTalk(d)
    await run(
      `UPDATE talk_messages SET body_enc = ? WHERE user_id = ? AND turn_kind = 'resume'`,
      enc(4),
      d.userId,
    )
    const before = await snapshot(d)
    await expectBlocked(await remove(d, [d3]), d, before, [503, 'TEXT_UNAVAILABLE'])
  })

  it('[AC-40.16] 열쇠 확인값이 안 풀리면 503이고 하나도 안 바뀐다', async () => {
    // 글은 이 열쇠로 풀리지만 확인값은 다른 열쇠로 만든 것이다
    const other = { TEXT_KEY_V1: btoa('keys'.repeat(8)) }
    const key = { version: 'v1', key: (await loadKeyring(other)).keys.get('v1')! } as SealKey
    const { d, d3 } = await resting()
    await resumeTalk(d)
    const relock = async (table: 'talk_messages' | 'slot_drafts', id: string, text: string) =>
      run(
        `UPDATE ${table} SET body_enc = ? WHERE id = ?`,
        await sealText(key, { owner: d.userId, table, rowId: id, column: 'body_enc' }, text),
        id,
      )
    const line = await DB.prepare(
      `SELECT id FROM talk_messages WHERE user_id = ? AND turn_kind = 'resume'`,
    )
      .bind(d.userId)
      .first<string>('id')
    await relock('slot_drafts', d3, OTHER)
    await relock('talk_messages', line!, `${WHERE} 마지막에 '${OTHER}'라고 했어요.`)
    const before = await snapshot(d)
    const res = await app.request(
      REMOVE,
      {
        method: 'POST',
        headers: { ...writeHeaders(d), 'x-question-code': Q1.code },
        body: JSON.stringify({ draft_ids: [d3] }),
      },
      { ...env, ...other },
    )
    await expectBlocked(res, d, before, [503, 'KEY_UNAVAILABLE'])
  })

  it('[AC-40.15] 답을 기다리는 사이에 빼면 늦게 온 답이 그 한마디의 조각을 담지 못한다', async () => {
    const { d, d1, d2 } = await resting()
    await run('DELETE FROM slot_drafts WHERE id = ?', d2) // 둘째 조각은 아직 안 담겼다
    fetchMock.mockImplementation(async () => {
      expect((await remove(d, [d1])).status).toBe(200)
      return aiReply([
        { part: '1.2', slot: S2.key },
        { part: '4.1', slot: S3.key },
      ])
    })
    const said = '친구에게 물어봤어요.'
    const turn = await say(d, 0, said)
    expect(turn.ai_status).toBe('ok')
    expect(turn.placed.map((p) => p.text)).toEqual([said])
  })

  it('[I2] 빼도 대화의 말은 한 줄도 지워지지 않고 다른 말의 표시도 그대로다', async () => {
    const { d, m2, d1 } = await resting()
    await remove(d, [d1])
    expect(await count('talk_messages', 'user_id = ?', d.userId)).toBe(4)
    expect((await row('talk_messages', m2))!.excluded_reason).toBeNull()
  })
})

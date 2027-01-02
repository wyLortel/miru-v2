// API-27 GET /graph · API-28 POST /graph/scenes (스펙 25) — 진짜 로컬 D1에서(DC-22, I1·I3·I6·I10).
// 학생 글은 합성만(D-048-4).
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeCanary, sealKeyFor } from '../src/crypto/canary'
import { loadKeyring } from '../src/crypto/keyring'
import { openText, sealText } from '../src/crypto/textCrypto'
import { insertScene } from '../src/graph/graph.repo'
import { recallFirst } from '../src/graph/periods.v1'
import app from '../src/index'
import { CANARY, createStudent, loginAs, writeHeaders, type Device } from './helpers'
import { DB, T0, count, draft, enc, message, run, talk, uuid } from './rows'

const DAY = 86_400_000
const GRAPH = '/api/v2/graph'
const SCENES = '/api/v2/graph/scenes'
const TABLES = ['graph_scenes', 'talks', 'talk_messages', 'talk_slot_states', 'slot_drafts']

type Graph = {
  points: {
    scene_id: string
    period_code: string
    height: number | null
    filled_slots: number
    name?: string | null
  }[]
  segments: { from: string; to: string; dir: string }[]
  counts: { points: number; up: number; down: number }
  resting_scene_talks: { scene_id: string; expires_on: string }[]
  reflections_saved: Record<string, boolean>
}
type Scene = {
  scene_id: string
  version: number
  talk: { kind: string; version: number; messages: unknown[]; slots: { label: string }[] }
}

const newStudent = async () => loginAs(await createStudent())
const get = (d: Device, query = '', e: Env = env) =>
  app.request(GRAPH + query, { headers: { cookie: d.cookie } }, e)
const graphOf = async (d: Device, query = '') => {
  const res = await get(d, query)
  expect(res.status).toBe(200)
  return (await res.json()) as Graph
}
const post = (d: Device, body: unknown, e: Env = env) =>
  app.request(SCENES, { method: 'POST', headers: writeHeaders(d), body: JSON.stringify(body) }, e)
const start = (period_code = 'high_2', client_send_id: string = uuid()) => ({
  client_send_id,
  period_code,
})
const errorOf = async (res: Response) =>
  ((await res.json()) as { error: { code: string; fields?: unknown } }).error

type SceneColumn = 'point_enc' | 'line_enc' | 'name_enc' | 'memo_enc'
type SceneText = {
  p?: string
  h?: number | null
  line?: string | null
  name?: string
  memo?: string
  at?: number
}
// 진짜로 잠근 장면. 한 줄을 주지 않으면 점이 되는 장면, null이면 밑그림
async function scene(userId: string, s: SceneText = {}) {
  const id = uuid()
  const key = await sealKeyFor(env, DB)
  const seal = (column: SceneColumn, text: string | null | undefined) =>
    text == null
      ? null
      : sealText(key, { owner: userId, table: 'graph_scenes', rowId: id, column }, text)
  const at = s.at ?? T0
  await run(
    `INSERT INTO graph_scenes (id, user_id, point_enc, line_enc, name_enc, memo_enc,
                               client_send_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    userId,
    await seal('point_enc', JSON.stringify({ p: s.p ?? 'high_1', h: s.h ?? null })),
    await seal('line_enc', s.line === undefined ? '합성 한 줄' : s.line),
    await seal('name_enc', s.name),
    await seal('memo_enc', s.memo),
    uuid(),
    at,
    at,
  )
  return id
}
const sceneTalk = (userId: string, sceneId: string, last: number) =>
  talk(userId, {
    question_code: 'graph_scene',
    kind: 'scene',
    scene_id: sceneId,
    created_at: last,
    last_student_message_at: last,
  })
const sceneDraft = (userId: string, scene_id: string, slot_key: string, position = 0) =>
  draft(userId, { question_code: 'graph_scene', scene_id, slot_key, position })

const rowsOf = async (userId: string) =>
  Object.fromEntries(
    await Promise.all(TABLES.map(async (t) => [t, await count(t, 'user_id = ?', userId)])),
  )
const NOTHING = Object.fromEntries(TABLES.map((t) => [t, 0]))
async function dump(userId: string) {
  const all = await Promise.all(
    TABLES.map((t) =>
      DB.prepare(`SELECT * FROM ${t} WHERE user_id = ? ORDER BY rowid`).bind(userId).all(),
    ),
  )
  return JSON.stringify(all.map((r) => r.results))
}

beforeEach(async () => {
  await run(
    `INSERT OR REPLACE INTO key_canaries (key_version, canary_enc, created_at) VALUES ('v1', ?, ?)`,
    await makeCanary(env.TEXT_KEY_V1),
    Date.now(),
  )
})

describe('GET /api/v2/graph', () => {
  it('[AC-25.2] 그래프 첫 응답은 학생 글 0자다', async () => {
    const d = await newStudent()
    const text = (at: string) => `${CANARY} ${at}`
    const id = await scene(d.userId, {
      p: 'high_2',
      h: 1,
      line: text('한 줄'),
      name: text('이름'),
      memo: text('메모'),
    })
    await sceneDraft(d.userId, id, 'feeling')
    const res = await get(d)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = await res.text()
    expect(body).not.toContain('카나리')
    // 모양 전체를 고정한다 — 글 칸이 새 이름으로 더해져도 여기서 걸린다
    expect(JSON.parse(body)).toEqual({
      points: [{ scene_id: id, period_code: 'high_2', height: 1, filled_slots: 2 }],
      segments: [],
      counts: { points: 1, up: 0, down: 0 },
      resting_scene_talks: [],
      reflections_saved: { rise: false, fall: false, values: false, criteria: false },
    })
  })

  it('[AC-25.2] 이름 글이 깨져 있어도 첫 응답은 열린다 — 이름을 읽지 않는다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, { h: 2 })
    await run(`UPDATE graph_scenes SET name_enc = ? WHERE id = ?`, enc(4), id)
    expect((await get(d)).status).toBe(200)
    const named = await get(d, '?names=1')
    expect([named.status, (await errorOf(named)).code]).toEqual([503, 'TEXT_UNAVAILABLE'])
  })

  it('[AC-25.3] names=1이면 이름만 더하고 이름이 없으면 null이다', async () => {
    const d = await newStudent()
    const a = await scene(d.userId, { p: 'middle', name: '합성 이름', line: CANARY, memo: CANARY })
    const b = await scene(d.userId, { p: 'high_1', line: CANARY })
    const res = await get(d, '?names=1')
    const body = await res.text()
    expect(body).not.toContain('카나리')
    expect((JSON.parse(body) as Graph).points.map((p) => [p.scene_id, p.name])).toEqual([
      [a, '합성 이름'],
      [b, null],
    ])
    for (const q of ['?names=0', '?names=', '?names=true']) {
      expect(
        (await graphOf(d, q)).points.every((p) => !('name' in p)),
        q,
      ).toBe(true)
    }
  })

  it('[AC-25.4] 한 줄 없는 장면은 점 목록에 없다', async () => {
    const d = await newStudent()
    const sketch = await scene(d.userId, { p: 'high_2', h: 5, line: null })
    const a = await scene(d.userId, { p: 'high_1', h: 2 })
    const b = await scene(d.userId, { p: 'high_3', h: 2 })
    await sceneTalk(d.userId, sketch, Date.now())
    const g = await graphOf(d)
    expect(g.points.map((p) => p.scene_id)).toEqual([a, b])
    expect(g.segments).toEqual([{ from: a, to: b, dir: 'same' }])
    expect(g.counts).toEqual({ points: 2, up: 0, down: 0 })
    expect(g.resting_scene_talks.map((t) => t.scene_id)).toEqual([sketch])
  })

  it('[AC-25.7] 점은 시기 순으로 오고 높이 없는 점은 목록에 있지만 세지 않는다', async () => {
    const d = await newStudent()
    const now = await scene(d.userId, { p: 'now', h: 1, at: T0 })
    const late = await scene(d.userId, { p: 'high_1', h: 4, at: T0 + 2 })
    const early = await scene(d.userId, { p: 'high_1', h: 2, at: T0 + 1 })
    const unsure = await scene(d.userId, { p: 'high_2', h: null })
    const g = await graphOf(d)
    expect(g.points.map((p) => [p.scene_id, p.height])).toEqual([
      [early, 2],
      [late, 4],
      [unsure, null],
      [now, 1],
    ])
    expect(g.segments).toEqual([
      { from: early, to: late, dir: 'up' },
      { from: late, to: now, dir: 'down' },
    ])
    expect(g.counts).toEqual({ points: 3, up: 1, down: 1 })
  })

  it('[AC-25.8] 칸 채움 수는 한 줄과 글이 있는 칸의 수다', async () => {
    const d = await newStudent()
    const one = await scene(d.userId, { p: 'middle' })
    const four = await scene(d.userId, { p: 'high_1' })
    await sceneDraft(d.userId, four, 'feeling')
    await sceneDraft(d.userId, four, 'feeling', 1)
    await sceneDraft(d.userId, four, 'why_felt')
    await sceneDraft(d.userId, four, 'support')
    expect((await graphOf(d)).points.map((p) => [p.scene_id, p.filled_slots])).toEqual([
      [one, 1],
      [four, 4],
    ])
  })

  it('[AC-25.8] what 초안이 있어도 무슨 일 칸은 한 번만 센다', async () => {
    const d = await newStudent()
    await sceneDraft(d.userId, await scene(d.userId), 'what')
    expect((await graphOf(d)).points[0].filled_slots).toBe(1)
  })

  it('[AC-25.9] 쉬는 장면 대화는 번호와 지워지는 한국 날짜만 온다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId)
    const last = Date.now() - 2 * DAY
    await sceneTalk(d.userId, id, last)
    // 문항 대화는 그래프의 것이 아니다
    await talk(d.userId, { created_at: last, last_student_message_at: last })
    const kst = new Date(last + 9 * 3_600_000 + 7 * DAY).toISOString().slice(0, 10)
    expect((await graphOf(d)).resting_scene_talks).toEqual([{ scene_id: id, expires_on: kst }])
  })

  it('[I10] 7일이 지난 장면 대화는 청소 전에도 쉬는 목록에 없고 지워지지도 않는다', async () => {
    const d = await newStudent()
    await sceneTalk(d.userId, await scene(d.userId, { line: null }), Date.now() - 9 * DAY)
    const before = await dump(d.userId)
    expect((await graphOf(d)).resting_scene_talks).toEqual([])
    expect(await dump(d.userId)).toBe(before)
  })

  it('[AC-25.10] 저장한 공통점은 종류만 참으로 온다', async () => {
    const d = await newStudent()
    await run(
      `INSERT INTO graph_reflections (id, user_id, kind, body_enc, created_at, updated_at)
       VALUES (?, ?, 'values', ?, ?, ?)`,
      uuid(),
      d.userId,
      enc(4),
      T0,
      T0,
    )
    expect((await graphOf(d)).reflections_saved).toEqual({
      rise: false,
      fall: false,
      values: true,
      criteria: false,
    })
  })

  it('[I6] 남의 장면·대화·공통점은 점에도 개수에도 나타나지 않는다', async () => {
    const [a, b] = [await newStudent(), await newStudent()]
    const empty = await graphOf(b)
    for (const p of ['high_1', 'high_2']) {
      const id = await scene(a.userId, { p, h: 3, name: CANARY })
      await sceneDraft(a.userId, id, 'feeling')
      await sceneTalk(a.userId, id, Date.now())
    }
    await run(
      `INSERT INTO graph_reflections (id, user_id, kind, body_enc, created_at, updated_at)
       VALUES (?, ?, 'rise', ?, ?, ?)`,
      uuid(),
      a.userId,
      enc(4),
      T0,
      T0,
    )
    expect(await graphOf(b)).toEqual(empty)
    expect(await graphOf(b, '?names=1')).toEqual(empty)
    expect(empty.points).toEqual([])
    expect((await graphOf(a)).points).toHaveLength(2)
  })

  it('[AC-25.17] 로그인하지 않으면 그래프는 401이다', async () => {
    const res = await app.request(GRAPH, {}, env)
    expect([res.status, (await errorOf(res)).code]).toEqual([401, 'UNAUTHORIZED'])
  })
})

describe('POST /api/v2/graph/scenes', () => {
  it('[AC-25.12] 장면 시작은 201이고 장면·대화·첫 물음이 한 번에 생긴다', async () => {
    const d = await newStudent()
    const res = await post(d, start('high_2'))
    expect(res.status).toBe(201)
    const body = (await res.json()) as Scene
    expect(body).toEqual({
      scene_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      version: 0,
      talk: {
        kind: 'scene',
        version: 0,
        messages: [{ role: 'ai', kind: 'prepared', text: recallFirst('high_2') }],
        slots: [
          ['feeling', '그때 기분'],
          ['why_felt', '왜 그렇게 느꼈나'],
          ['support', '무엇이 힘이 됐나 · 어떻게 지나왔나'],
        ].map(([key, label], i) => ({ key, label, order: i + 1, closed: null, drafts: [] })),
      },
    })
    expect(await rowsOf(d.userId)).toEqual({
      graph_scenes: 1,
      talks: 1,
      talk_messages: 1,
      talk_slot_states: 4,
      slot_drafts: 0,
    })
    const row = await DB.prepare(
      `SELECT t.scene_id, t.question_code, t.consecutive_questions, t.last_student_message_at,
              m.target_slot_key, m.ai_kind, s.line_enc, s.name_enc, s.memo_enc
       FROM talks t JOIN talk_messages m ON m.talk_id = t.id JOIN graph_scenes s ON s.id = t.scene_id
       WHERE t.user_id = ?`,
    )
      .bind(d.userId)
      .first()
    expect(row).toEqual({
      scene_id: body.scene_id,
      question_code: 'graph_scene',
      consecutive_questions: 1,
      last_student_message_at: null,
      target_slot_key: 'what',
      ai_kind: 'notice',
      line_enc: null,
      name_enc: null,
      memo_enc: null,
    })
    const { results } = await DB.prepare(
      `SELECT slot_key, asked_count FROM talk_slot_states WHERE user_id = ?`,
    )
      .bind(d.userId)
      .all<{ slot_key: string; asked_count: number }>()
    expect(Object.fromEntries(results.map((r) => [r.slot_key, r.asked_count]))).toEqual({
      what: 1,
      feeling: 0,
      why_felt: 0,
      support: 0,
    })
  })

  it('[AC-25.12] 첫 물음을 넣다 실패하면 장면도 대화도 0줄이다', async () => {
    const userId = await createStudent()
    const scene = (body: string) =>
      ({
        id: uuid(),
        talkId: uuid(),
        userId,
        clientSendId: uuid(),
        point: enc(4),
        questionVersion: 1,
        promptVersion: 1,
        first: { id: uuid(), body },
        now: T0,
      }) as unknown as Parameters<typeof insertScene>[1]
    // 마지막 문장만 DB CHECK(암호문 꼴)에 걸린다. 나눠 쓰면 대화 없는 장면이 남고,
    // 매시 청소(#129)는 대화가 없는 한 줄 없는 장면을 지운다(D-071)
    await expect(insertScene(DB, scene('잠그지 않은 글'))).rejects.toThrow(/CHECK/)
    expect(await rowsOf(userId)).toEqual(NOTHING)
    expect(await insertScene(DB, scene(enc(4)))).toBe(true)
  })

  it('[AC-25.4] 방금 시작한 장면은 점이 아니라 쉬는 대화로만 보인다', async () => {
    const d = await newStudent()
    const { scene_id } = (await (await post(d, start())).json()) as Scene
    const g = await graphOf(d)
    expect([g.points, g.counts.points]).toEqual([[], 0])
    expect(g.resting_scene_talks.map((t) => t.scene_id)).toEqual([scene_id])
  })

  it('[AC-25.13] 첫 물음은 고른 시기의 묶음 물음이다', async () => {
    const d = await newStudent()
    const outside = vi.spyOn(globalThis, 'fetch')
    for (const p of ['univ_1_1', 'high_1', 'middle', 'work'] as const) {
      const body = (await (await post(d, start(p))).json()) as Scene
      expect(body.talk.messages, p).toMatchObject([{ text: recallFirst(p) }])
    }
    expect(outside).not.toHaveBeenCalled()
    outside.mockRestore()
    expect(await count('ai_usage', 'user_id = ?', d.userId)).toBe(0)
  })

  it('[I1] 시기와 높이는 잠긴 채로만 저장되고 높이는 null이다', async () => {
    const d = await newStudent()
    const { scene_id } = (await (await post(d, start('service_leave'))).json()) as Scene
    const raw = await dump(d.userId)
    expect(raw).not.toContain('service_leave')
    expect(raw).not.toContain(recallFirst('service_leave'))
    const row = await DB.prepare(`SELECT point_enc FROM graph_scenes WHERE id = ?`)
      .bind(scene_id)
      .first<{ point_enc: string }>()
    const point = await openText(
      await loadKeyring(env),
      { owner: d.userId, table: 'graph_scenes', rowId: scene_id, column: 'point_enc' },
      row!.point_enc,
    )
    expect(JSON.parse(point)).toEqual({ p: 'service_leave', h: null })
  })

  it('[AC-25.14] 같은 번호로 다시 보내면 200이고 처음 장면과 대화가 그대로 온다', async () => {
    const d = await newStudent()
    const body = start('high_2')
    const first = await (await post(d, body)).json()
    const before = await dump(d.userId)
    const again = await post(d, body)
    expect(again.status).toBe(200)
    expect(await again.json()).toEqual(first)
    // 시기를 바꿔 같은 번호를 보내도 처음 것이 남는다
    const other = await post(d, { ...body, period_code: 'now' })
    expect([other.status, await other.json()]).toEqual([200, first])
    expect(await dump(d.userId)).toBe(before)
  })

  it('[AC-25.14] 그사이 나눈 말과 칸 글도 다시 온다', async () => {
    const d = await newStudent()
    const body = start()
    const { scene_id } = (await (await post(d, body)).json()) as Scene
    const t = await DB.prepare(`SELECT id FROM talks WHERE user_id = ?`)
      .bind(d.userId)
      .first<{ id: string }>()
    const key = await sealKeyFor(env, DB)
    const [m, f] = [uuid(), uuid()]
    const owner = d.userId
    await message(t!.id, owner, {
      id: m,
      position: 1,
      body_enc: await sealText(
        key,
        { owner, table: 'talk_messages', rowId: m, column: 'body_enc' },
        '합성 말',
      ),
    })
    await draft(owner, {
      id: f,
      question_code: 'graph_scene',
      scene_id,
      slot_key: 'feeling',
      body_enc: await sealText(
        key,
        { owner, table: 'slot_drafts', rowId: f, column: 'body_enc' },
        '합성 기분',
      ),
    })
    await run(
      `UPDATE talk_slot_states SET closed_reason = 'skipped' WHERE user_id = ? AND slot_key = 'support'`,
      owner,
    )
    await run(
      `UPDATE graph_scenes SET point_enc = ? WHERE id = ?`,
      await sealText(
        key,
        { owner, table: 'graph_scenes', rowId: scene_id, column: 'point_enc' },
        '{"p":"high_2","h":2}',
      ),
      scene_id,
    )
    const again = (await (await post(d, body)).json()) as Scene
    expect(again.talk.messages).toEqual([
      { role: 'ai', kind: 'prepared', text: recallFirst('high_2') },
      { role: 'student', kind: null, text: '합성 말' },
    ])
    expect(again.talk.slots).toMatchObject([
      { key: 'feeling', closed: null, drafts: [{ id: f, text: '합성 기분' }] },
      { key: 'why_felt', drafts: [] },
      // 낮은 점의 마지막 칸은 "어떻게 지나왔나"(BR-418)
      { key: 'support', label: '어떻게 지나왔나', closed: 'skipped' },
    ])
  })

  it('[I3] 같은 번호를 동시에 여러 번 보내도 장면과 대화는 하나다', async () => {
    const d = await newStudent()
    const body = start()
    const all = await Promise.all(Array.from({ length: 6 }, () => post(d, body)))
    expect(all.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 201])
    const views = await Promise.all(all.map((r) => r.json()))
    for (const v of views) expect(v).toEqual(views[0])
    expect(await rowsOf(d.userId)).toEqual({
      graph_scenes: 1,
      talks: 1,
      talk_messages: 1,
      talk_slot_states: 4,
      slot_drafts: 0,
    })
  })

  it('[I6] 남이 쓴 번호와 같은 번호를 보내도 내 장면이 새로 생긴다', async () => {
    const [a, b] = [await newStudent(), await newStudent()]
    const body = start('high_2')
    const mine = (await (await post(a, body)).json()) as Scene
    const before = await dump(a.userId)
    const res = await post(b, { ...body, period_code: 'now' })
    expect(res.status).toBe(201)
    const theirs = (await res.json()) as Scene
    expect(theirs.scene_id).not.toBe(mine.scene_id)
    expect(theirs.talk.messages).toMatchObject([{ text: recallFirst('now') }])
    expect(await dump(a.userId)).toBe(before)
  })

  it('[I10] 대화가 끝난 장면의 번호를 다시 보내면 404이고 아무것도 바뀌지 않는다', async () => {
    const d = await newStudent()
    const body = start()
    await post(d, body)
    await run(`UPDATE talks SET created_at = ? WHERE user_id = ?`, Date.now() - 9 * DAY, d.userId)
    const before = await dump(d.userId)
    const res = await post(d, body)
    expect([res.status, (await errorOf(res)).code]).toEqual([404, 'NOT_FOUND'])
    expect(await dump(d.userId)).toBe(before)
  })

  it('[AC-25.14] 장면까지 지워진 뒤 같은 번호를 보내면 새 장면이 201로 생긴다', async () => {
    const d = await newStudent()
    const body = start()
    const old = (await (await post(d, body)).json()) as Scene
    await run(`DELETE FROM graph_scenes WHERE id = ?`, old.scene_id)
    const res = await post(d, body)
    expect(res.status).toBe(201)
    expect(((await res.json()) as Scene).scene_id).not.toBe(old.scene_id)
  })

  it('[AC-25.16] 모르는 시기·번호 꼴·모르는 칸은 422이고 아무 줄도 생기지 않는다', async () => {
    const d = await newStudent()
    const cases: [unknown, string][] = [
      [start('univ_4_1'), 'period_code'],
      [start('초등학교'), 'period_code'],
      [start('now', 'abc'), 'client_send_id'],
      [start('now', uuid().toUpperCase()), 'client_send_id'],
      [start('now', '00000000-0000-1000-8000-000000000000'), 'client_send_id'],
      [{ period_code: 'now' }, 'client_send_id'],
      [{ ...start(), line: CANARY }, 'line'],
      [{ ...start(), height: 5 }, 'height'],
      [{ ...start(), user_id: uuid() }, 'user_id'],
    ]
    for (const [body, field] of cases) {
      const res = await post(d, body)
      expect(res.status, JSON.stringify(body)).toBe(422)
      expect(await errorOf(res)).toMatchObject({ code: 'INVALID_INPUT', fields: [{ field }] })
    }
    expect(await rowsOf(d.userId)).toEqual(NOTHING)
  })

  it('[AC-25.17] 장면 시작은 로그인하지 않으면 401, 위조 방지 값이 없으면 403이다', async () => {
    const d = await newStudent()
    const send = (headers: Record<string, string>) =>
      app.request(SCENES, { method: 'POST', headers, body: JSON.stringify(start()) }, env)
    const anonymous = await send(writeHeaders())
    expect([anonymous.status, (await errorOf(anonymous)).code]).toEqual([401, 'UNAUTHORIZED'])
    const { 'x-csrf-token': _, ...noCsrf } = writeHeaders(d)
    const forged = await send(noCsrf)
    expect([forged.status, (await errorOf(forged)).code]).toEqual([403, 'FORBIDDEN'])
    expect(await rowsOf(d.userId)).toEqual(NOTHING)
  })

  it('[AC-25.18] 열쇠를 확인하지 못하면 503이고 아무 줄도 생기지 않는다', async () => {
    const d = await newStudent()
    // 이 열쇠는 확인값 줄을 풀지 못한다
    const wrong = { ...env, TEXT_KEY_V1: btoa('fake'.repeat(8)) } as Env
    const res = await post(d, start(), wrong)
    expect([res.status, (await errorOf(res)).code]).toEqual([503, 'KEY_UNAVAILABLE'])
    expect(await rowsOf(d.userId)).toEqual(NOTHING)
  })

  it('[AC-25.18] 저장된 점을 풀지 못하면 그래프는 503 TEXT_UNAVAILABLE이다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId)
    await run(`UPDATE graph_scenes SET point_enc = ? WHERE id = ?`, enc(4), id)
    const res = await get(d)
    expect([res.status, (await errorOf(res)).code]).toEqual([503, 'TEXT_UNAVAILABLE'])
  })
})

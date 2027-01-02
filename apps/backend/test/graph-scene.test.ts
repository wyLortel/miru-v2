// API-29 GET · API-30 PATCH · API-31 DELETE /graph/scene (스펙 33) — 진짜 로컬 D1에서(DC-22, I1·I2·I6·I8·I10).
// 학생 글은 합성만(D-048-4).
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HELP_LINES } from '../src/guard/phrases'
import { loadScene, updateScene, type SceneChange } from '../src/graph/scene.repo'
import { editScene } from '../src/graph/scene.service'
import app from '../src/index'
import { dump, putCanary, rowsOf, scene, sceneDraft, sceneTalk } from './graph-rows'
import { CANARY, createStudent, loginAs, writeHeaders, type Device } from './helpers'
import { DB, answer, count, draft, enc, message, run, sentence, talk, uuid } from './rows'
import { CARE_WORD } from './turn-rows'

const DAY = 86_400_000
const SCENE = '/api/v2/graph/scene'
// 확인값 줄을 풀지 못하는 열쇠
const WRONG_KEY = { ...env, TEXT_KEY_V1: btoa('fake'.repeat(8)) } as Env

const newStudent = async () => loginAs(await createStudent())
const get = (d: Device, sceneId: string | null, query = '') =>
  app.request(
    SCENE + query,
    { headers: { cookie: d.cookie, ...(sceneId !== null && { 'X-Scene-Id': sceneId }) } },
    env,
  )
const write =
  (method: 'PATCH' | 'DELETE') =>
  (d: Device, body: unknown, e: Env = env) =>
    app.request(SCENE, { method, headers: writeHeaders(d), body: JSON.stringify(body) }, e)
const patch = write('PATCH')
const remove = write('DELETE')

type View = {
  version: number
  period_code: string
  height: number | null
  name: string | null
  line: string | null
  memo: string | null
  slots: { key: string; label: string; drafts: unknown[] }[]
}
const viewOf = async (d: Device, id: string) => {
  const res = await get(d, id, '?texts=1')
  expect(res.status).toBe(200)
  return (await res.json()) as View
}
const failure = async (res: Response) => {
  const { error } = (await res.json()) as {
    error: { code: string; fields?: { field: string; rule: string }[] }
  }
  return { status: res.status, code: error.code, ...(error.fields && { fields: error.fields }) }
}
const NOT_FOUND = { status: 404, code: 'NOT_FOUND' }
const STALE = { status: 409, code: 'SCENE_STALE' }
const FULL = { p: 'high_2', h: 4, line: '합성 한 줄', name: '합성 이름', memo: '합성 메모' }

beforeEach(putCanary)

describe('GET /api/v2/graph/scene', () => {
  it('[AC-33.1] 기본으로 펼친 장면은 학생 글 0자다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, {
      p: 'high_2',
      h: 2,
      line: CANARY,
      name: CANARY,
      memo: CANARY,
    })
    await sceneDraft(d.userId, id, 'feeling', 0, CANARY)
    for (const q of ['', '?texts=0', '?texts=', '?texts=true']) {
      const res = await get(d, id, q)
      expect([res.status, res.headers.get('cache-control')]).toEqual([200, 'no-store'])
      const body = await res.text()
      expect(body).not.toContain('카나리')
      // 모양 전체를 고정한다 — 글 칸이 새 이름으로 더해져도 여기서 걸린다
      expect(JSON.parse(body), q).toEqual({
        scene_id: id,
        version: 0,
        period_code: 'high_2',
        height: 2,
        filled_slots: 2,
        talk_resting: null,
      })
    }
  })

  it('[AC-33.1] 글이 모두 깨져 있어도 기본 펼치기는 열린다 — 글을 읽지 않는다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId)
    await sceneDraft(d.userId, id, 'feeling')
    await run(
      `UPDATE graph_scenes SET line_enc = ?1, name_enc = ?1, memo_enc = ?1 WHERE id = ?2`,
      enc(4),
      id,
    )
    expect((await get(d, id)).status).toBe(200)
    expect(await failure(await get(d, id, '?texts=1'))).toEqual({
      status: 503,
      code: 'TEXT_UNAVAILABLE',
    })
  })

  it('[AC-33.1] 접힌 장면은 암호문도 DB에서 꺼내지 않는다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    await sceneDraft(d.userId, id, 'feeling')
    const { scene: row, drafts } = await loadScene(DB, d.userId, id, 0, false)
    expect(row).toMatchObject({ has_line: 1, line_enc: null, name_enc: null, memo_enc: null })
    expect(drafts).toMatchObject([{ slot_key: 'feeling', body_enc: null }])
  })

  it('[AC-33.2] texts=1이면 이름·한 줄·메모와 칸 글이 담긴 순서로 온다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    const second = await sceneDraft(d.userId, id, 'feeling', 1, '합성 기분 둘')
    const first = await sceneDraft(d.userId, id, 'feeling', 0, '합성 기분 하나')
    const support = await sceneDraft(d.userId, id, 'support', 2, '합성 힘')
    // 다른 장면의 글은 섞이지 않는다
    await sceneDraft(d.userId, await scene(d.userId), 'feeling', 0, CANARY)
    expect(await viewOf(d, id)).toEqual({
      scene_id: id,
      version: 0,
      period_code: 'high_2',
      height: 4,
      filled_slots: 3,
      talk_resting: null,
      name: '합성 이름',
      line: '합성 한 줄',
      memo: '합성 메모',
      slots: [
        {
          key: 'feeling',
          label: '그때 기분',
          drafts: [
            { draft_id: first, text: '합성 기분 하나' },
            { draft_id: second, text: '합성 기분 둘' },
          ],
        },
        { key: 'why_felt', label: '왜 그렇게 느꼈나', drafts: [] },
        {
          key: 'support',
          label: '무엇이 힘이 됐나',
          drafts: [{ draft_id: support, text: '합성 힘' }],
        },
      ],
    })
  })

  it('[AC-33.3] 밑그림 장면도 열리고 한 줄은 null, 채움 수는 0이다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, { line: null })
    const view = await viewOf(d, id)
    expect(view).toMatchObject({ filled_slots: 0, height: null, line: null, name: null })
    expect(view.slots[2].label).toBe('무엇이 힘이 됐나 · 어떻게 지나왔나')
  })

  it('[AC-33.4] 쉬는 대화가 있으면 지워지는 한국 날짜가 온다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId)
    const last = Date.now() - 2 * DAY
    await sceneTalk(d.userId, id, last)
    const kst = new Date(last + 9 * 3_600_000 + 7 * DAY).toISOString().slice(0, 10)
    expect(await (await get(d, id)).json()).toMatchObject({ talk_resting: { expires_on: kst } })
    // 대화는 장면마다 하나다 — 옆 장면의 대화를 내 것으로 보이지 않는다
    const other = await scene(d.userId)
    expect(await (await get(d, other)).json()).toMatchObject({ talk_resting: null })
  })

  it('[I10] 7일이 지난 장면 대화는 청소 전에도 쉬는 대화로 알리지 않는다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId)
    await sceneTalk(d.userId, id, Date.now() - 9 * DAY)
    expect(await (await get(d, id)).json()).toMatchObject({ talk_resting: null })
  })

  it('[I6] 남의 장면·없는 장면·번호 없는 요청은 똑같은 404다', async () => {
    const [a, b] = [await newStudent(), await newStudent()]
    const theirs = await scene(a.userId, FULL)
    await sceneDraft(a.userId, theirs, 'feeling', 0, CANARY)
    const shape = async (res: Response) => {
      const body = (await res.json()) as { error: { request_id: string } }
      body.error.request_id = ''
      const headers = Object.fromEntries(res.headers)
      delete headers['x-request-id']
      return { status: res.status, body, headers }
    }
    for (const q of ['', '?texts=1']) {
      const missing = await shape(await get(b, uuid(), q))
      expect(missing).toMatchObject({ status: 404, body: { error: { code: 'NOT_FOUND' } } })
      expect(await shape(await get(b, theirs, q))).toEqual(missing)
      expect(await shape(await get(b, null, q))).toEqual(missing)
    }
  })
})

describe('PATCH /api/v2/graph/scene', () => {
  it('[AC-33.6] 보낸 칸만 바뀌고 판이 1 오른다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    const edits = [
      { name: '새 이름' },
      { height: 1 },
      { period_code: 'now' },
      { memo: '새 메모' },
      { line: '새 한 줄' },
    ]
    let expected: Record<string, unknown> = {
      period_code: 'high_2',
      height: 4,
      name: '합성 이름',
      line: '합성 한 줄',
      memo: '합성 메모',
    }
    for (const [version, edit] of edits.entries()) {
      const res = await patch(d, { scene_id: id, version, ...edit })
      expect([res.status, await res.json()]).toEqual([200, { version: version + 1 }])
      expected = { ...expected, ...edit, version: version + 1 }
      expect(await viewOf(d, id)).toMatchObject(expected)
    }
    // 낮은 점이 되면 넷째 칸 이름도 따라 바뀐다(BR-418)
    expect((await viewOf(d, id)).slots[2].label).toBe('어떻게 지나왔나')
  })

  it('[AC-33.6] 한 번에 여러 칸을 고쳐도 판은 1만 오르고 다른 장면과 대화는 그대로다', async () => {
    const d = await newStudent()
    const other = await scene(d.userId, FULL)
    const id = await scene(d.userId, FULL)
    await message(await sceneTalk(d.userId, id, Date.now()), d.userId)
    const rest = async () => [
      await DB.prepare(`SELECT * FROM graph_scenes WHERE id = ?`).bind(other).first(),
      (await DB.prepare(`SELECT * FROM talk_messages WHERE user_id = ?`).bind(d.userId).all())
        .results,
    ]
    const before = await rest()
    const outside = vi.spyOn(globalThis, 'fetch')
    const body = {
      scene_id: id,
      version: 0,
      name: '가',
      height: 5,
      period_code: 'work',
      line: '나',
    }
    expect(await (await patch(d, body)).json()).toEqual({ version: 1 })
    expect(outside).not.toHaveBeenCalled()
    outside.mockRestore()
    expect(await viewOf(d, id)).toMatchObject({
      version: 1,
      name: '가',
      height: 5,
      period_code: 'work',
      line: '나',
      memo: '합성 메모',
    })
    expect(await rest()).toEqual(before)
  })

  it('[AC-33.7] 높이는 1~5 밖이면 422다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    const before = await dump(d.userId)
    for (const height of [0, 6, -1, 2.5, '3', true, [], {}]) {
      expect(await failure(await patch(d, { scene_id: id, version: 0, height }))).toMatchObject({
        status: 422,
        code: 'INVALID_INPUT',
        fields: [{ field: 'height' }],
      })
    }
    expect(await dump(d.userId)).toBe(before)
    for (const [version, height] of [1, 5].entries()) {
      expect((await patch(d, { scene_id: id, version, height })).status).toBe(200)
      expect((await viewOf(d, id)).height).toBe(height)
    }
  })

  it('[AC-33.7] 높이를 고르지 않은 장면은 null로 남고 선에서 빠진다', async () => {
    const d = await newStudent()
    const a = await scene(d.userId, { p: 'high_1', h: 2 })
    const unsure = await scene(d.userId, { p: 'high_2', h: null })
    const undone = await scene(d.userId, { p: 'high_3', h: 1 })
    const b = await scene(d.userId, { p: 'now', h: 4 })
    // 높이를 보내지 않고 고친 장면과, 골랐다가 "아직 모르겠어요"로 되돌린 장면
    expect((await patch(d, { scene_id: unsure, version: 0, period_code: 'univ_1_1' })).status).toBe(
      200,
    )
    expect((await patch(d, { scene_id: undone, version: 0, height: null })).status).toBe(200)
    const res = await app.request('/api/v2/graph', { headers: { cookie: d.cookie } }, env)
    expect(await res.json()).toMatchObject({
      points: [
        { scene_id: a, height: 2 },
        { scene_id: undone, height: null },
        { scene_id: unsure, height: null, period_code: 'univ_1_1' },
        { scene_id: b, height: 4 },
      ],
      segments: [{ from: a, to: b, dir: 'up' }],
    })
  })

  it('[AC-33.8] 길이를 넘는 글·모르는 시기·빈 한 줄·고칠 것 없는 본문은 422다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    const before = await dump(d.userId)
    const cases: [Record<string, unknown>, string][] = [
      [{ name: '가'.repeat(21) }, 'name'],
      [{ memo: '가'.repeat(41) }, 'memo'],
      [{ line: '가'.repeat(201) }, 'line'],
      [{ line: '' }, 'line'],
      [{ line: ' \n ' }, 'line'],
      [{ line: null }, 'line'],
      [{ period_code: 'univ_4_1' }, 'period_code'],
      [{}, '(body)'],
      [{ name: '가', version: -1 }, 'version'],
      [{ name: '가', scene_id: 'abc' }, 'scene_id'],
      [{ name: '가', user_id: uuid() }, 'user_id'],
    ]
    for (const [edit, field] of cases) {
      const res = await patch(d, { scene_id: id, version: 0, ...edit })
      expect(await failure(res), field).toMatchObject({
        status: 422,
        code: 'INVALID_INPUT',
        fields: [{ field }],
      })
    }
    expect(await dump(d.userId)).toBe(before)
    const longest = { name: '가'.repeat(20), memo: '나'.repeat(40), line: '다'.repeat(200) }
    expect((await patch(d, { scene_id: id, version: 0, ...longest })).status).toBe(200)
    expect(await viewOf(d, id)).toMatchObject(longest)
  })

  it('[AC-33.9] 이름과 메모는 빈 글이면 지워지고 그 밖에는 쓴 그대로 남는다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    await patch(d, { scene_id: id, version: 0, name: '', memo: ' \n ' })
    expect(await viewOf(d, id)).toMatchObject({ name: null, memo: null, line: '합성 한 줄' })
    expect(
      await count('graph_scenes', 'id = ? AND name_enc IS NULL AND memo_enc IS NULL', id),
    ).toBe(1)
    await patch(d, { scene_id: id, version: 1, name: ' 앞뒤 빈칸 ' })
    expect((await viewOf(d, id)).name).toBe(' 앞뒤 빈칸 ')
  })

  it('[AC-33.10] 한 줄이 없는 장면에는 이름과 메모를 저장하지 않는다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, { p: 'high_2', line: null })
    const before = await dump(d.userId)
    for (const field of ['name', 'memo', 'line']) {
      const res = await patch(d, {
        scene_id: id,
        version: 0,
        height: 3,
        [field]: CANARY.slice(0, 9),
      })
      expect(await failure(res)).toEqual({
        status: 422,
        code: 'INVALID_INPUT',
        fields: [{ field, rule: 'line_required' }],
      })
    }
    expect(await dump(d.userId)).toBe(before)
    // 글이 아닌 시기와 높이는 고를 수 있다
    expect(
      (await patch(d, { scene_id: id, version: 0, height: 3, period_code: 'now' })).status,
    ).toBe(200)
    expect(await viewOf(d, id)).toMatchObject({ height: 3, period_code: 'now', line: null })
  })

  it('[AC-33.10] 앞선 검사를 지나쳐도 SQL이 한 줄 없는 장면의 글을 막는다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, { line: null })
    const before = await dump(d.userId)
    const at = { userId: d.userId, sceneId: id, version: 0, now: Date.now() }
    for (const column of ['name_enc', 'memo_enc', 'line_enc']) {
      expect(await updateScene(DB, at, { [column]: enc(4) } as SceneChange), column).toBe(false)
    }
    expect(await dump(d.userId)).toBe(before)
  })

  it('[AC-33.11] 옛 판으로 고치면 409이고 아무것도 바뀌지 않는다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    await patch(d, { scene_id: id, version: 0, name: '다른 창이 고침' })
    const before = await dump(d.userId)
    expect(await failure(await patch(d, { scene_id: id, version: 0, name: '옛 창' }))).toEqual(
      STALE,
    )
    expect(await failure(await patch(d, { scene_id: id, version: 2, name: '앞선 판' }))).toEqual(
      STALE,
    )
    expect(await dump(d.userId)).toBe(before)
  })

  it('[AC-33.11] 같은 요청이 다시 오면 409이고 먼저 저장된 글은 그대로다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    const body = { scene_id: id, version: 0, name: '새 이름', memo: '', height: null }
    await patch(d, body)
    const before = await dump(d.userId)
    expect(await failure(await patch(d, body))).toEqual(STALE)
    expect(await dump(d.userId)).toBe(before)
    expect(await viewOf(d, id)).toMatchObject({ name: '새 이름', memo: null, height: null })
  })

  it('[AC-33.11] 다른 창이 새 한 줄을 저장했으면 같은 높이만 보낸 옛 창은 새 판을 받지 못한다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    await patch(d, { scene_id: id, version: 0, height: 5, line: '다른 창의 한 줄' })
    // 여기서 200과 새 판을 주면, 옛 창의 다음 저장이 다른 창의 한 줄을 경고 없이 덮는다
    const old = await patch(d, { scene_id: id, version: 0, height: 5 })
    const text = await old.clone().text()
    expect(await failure(old)).toEqual(STALE)
    expect(text).not.toContain('version')
    expect((await viewOf(d, id)).line).toBe('다른 창의 한 줄')
  })

  it('[AC-33.11] 두 창이 동시에 다른 이름을 저장하면 하나만 남고 하나는 409다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    const names = ['가', '나', '다', '라']
    const all = await Promise.all(names.map((name) => patch(d, { scene_id: id, version: 0, name })))
    expect(all.map((r) => r.status).sort()).toEqual([200, 409, 409, 409])
    const winner = names[all.findIndex((r) => r.status === 200)]
    expect(await viewOf(d, id)).toMatchObject({ version: 1, name: winner })
  })

  it('[AC-33.12] 위험한 낱말이 있으면 저장하고 도움 두 줄을 함께 준다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    const edit = (version: number, fields: Parameters<typeof editScene>[2]['fields']) =>
      editScene(env, d.userId, { sceneId: id, version, fields }, Date.now(), [CARE_WORD])
    const help_line = HELP_LINES.join('\n')
    for (const [version, field] of (['name', 'memo', 'line'] as const).entries()) {
      const text = `합성 ${CARE_WORD}`
      expect(await edit(version, { [field]: text })).toEqual({ version: version + 1, help_line })
      expect((await viewOf(d, id))[field]).toBe(text)
    }
    expect(await edit(3, { name: '평범한 이름' })).toEqual({ version: 4 })
  })

  it('[I1] 고친 글은 잠긴 채로만 저장된다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    const edit = {
      name: '카나리 이름',
      memo: '카나리 메모',
      line: CANARY,
      period_code: 'service_leave',
    }
    expect((await patch(d, { scene_id: id, version: 0, ...edit })).status).toBe(200)
    const raw = await dump(d.userId)
    expect(raw).not.toContain('카나리')
    expect(raw).not.toContain('service_leave')
    expect(await viewOf(d, id)).toMatchObject(edit)
  })

  it('[AC-33.13] 열쇠를 확인하지 못하면 503이고 아무것도 바뀌지 않는다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    const before = await dump(d.userId)
    for (const edit of [{ name: '가' }, { height: 1 }, { name: '' }]) {
      const res = await patch(d, { scene_id: id, version: 0, ...edit }, WRONG_KEY)
      expect(await failure(res)).toEqual({ status: 503, code: 'KEY_UNAVAILABLE' })
    }
    expect(await dump(d.userId)).toBe(before)
  })

  it('[I6] 남의 장면을 고치면 없는 장면과 같은 404이고 남의 줄은 그대로다', async () => {
    const [a, b] = [await newStudent(), await newStudent()]
    const full = await scene(a.userId, FULL)
    const sketch = await scene(a.userId, { line: null })
    const before = await dump(a.userId)
    for (const scene_id of [full, sketch, uuid()]) {
      // 밑그림·옛 판이어도 422·409로 장면이 있다는 것을 알리지 않는다
      for (const version of [0, 7]) {
        expect(await failure(await patch(b, { scene_id, version, name: '가' }))).toEqual(NOT_FOUND)
      }
    }
    expect(await dump(a.userId)).toBe(before)
  })
})

describe('DELETE /api/v2/graph/scene', () => {
  // 말·칸 상태·칸 글까지 다 있는 장면
  async function fullScene(userId: string) {
    const id = await scene(userId, FULL)
    const t = await sceneTalk(userId, id, Date.now())
    const m = await message(t, userId)
    await run(
      `INSERT INTO talk_slot_states (talk_id, slot_key, user_id) VALUES (?, 'feeling', ?)`,
      t,
      userId,
    )
    await draft(userId, {
      question_code: 'graph_scene',
      scene_id: id,
      slot_key: 'feeling',
      source_message_id: m,
      source_fragment_no: 0,
    })
    return { id, m }
  }
  const ONE = {
    graph_scenes: 1,
    talks: 1,
    talk_messages: 1,
    talk_slot_states: 1,
    slot_drafts: 1,
  }

  it('[AC-33.14] 장면을 지우면 그 장면 대화와 칸 글이 0줄이다', async () => {
    const d = await newStudent()
    const { id } = await fullScene(d.userId)
    expect(await rowsOf(d.userId)).toEqual(ONE)
    const res = await remove(d, { scene_id: id })
    expect([res.status, await res.json()]).toEqual([200, { points: 0 }])
    expect(await rowsOf(d.userId)).toEqual({
      graph_scenes: 0,
      talks: 0,
      talk_messages: 0,
      talk_slot_states: 0,
      slot_drafts: 0,
    })
  })

  it('[AC-33.14] 남은 점의 수에는 밑그림 장면과 남의 점이 들어가지 않는다', async () => {
    const [d, other] = [await newStudent(), await newStudent()]
    const id = await scene(d.userId)
    await scene(d.userId, { h: 3 })
    await scene(d.userId, { h: null })
    await scene(d.userId, { line: null })
    await scene(other.userId)
    expect(await (await remove(d, { scene_id: id })).json()).toEqual({ points: 2 })
  })

  it('[I2] 장면을 지워도 다른 장면·문항 대화·보낸 글·내 답변·공통점은 그대로다', async () => {
    const d = await newStudent()
    const kept = await fullScene(d.userId)
    const gone = await fullScene(d.userId)
    const question = { question_code: 'job_hunting_axis' }
    const asked = await message(await talk(d.userId, question), d.userId)
    const sent = await draft(d.userId, { ...question, slot_key: 'episode' })
    await sentence(await answer(d.userId), d.userId)
    await run(
      `INSERT INTO graph_reflections (id, user_id, kind, body_enc, created_at, updated_at)
       VALUES (?, ?, 'rise', ?, ?, ?)`,
      uuid(),
      d.userId,
      enc(4),
      Date.now(),
      Date.now(),
    )
    expect((await remove(d, { scene_id: gone.id })).status).toBe(200)
    expect(await rowsOf(d.userId)).toEqual({ ...ONE, talks: 2, talk_messages: 2, slot_drafts: 2 })
    expect(await count('talk_messages', 'id IN (?, ?)', asked, kept.m)).toBe(2)
    expect(await count('slot_drafts', 'id = ?', sent)).toBe(1)
    expect(await count('graph_scenes', 'id = ?', kept.id)).toBe(1)
    expect(
      await count('slot_drafts', 'source_message_id = ? AND source_fragment_no = 0', kept.m),
    ).toBe(1)
    for (const t of ['answers', 'answer_sentences', 'graph_reflections']) {
      expect(await count(t, 'user_id = ?', d.userId), t).toBe(1)
    }
  })

  it('[AC-33.15] 지운 장면의 말에서 온 문항 칸 글은 남고 출처와 조각 번호만 비워진다', async () => {
    const d = await newStudent()
    const gone = await fullScene(d.userId)
    const sent = await draft(d.userId, {
      question_code: 'job_hunting_axis',
      source_message_id: gone.m,
      source_fragment_no: 1,
    })
    const read = () =>
      DB.prepare(
        `SELECT body_enc, source_message_id, source_fragment_no FROM slot_drafts WHERE id = ?`,
      )
        .bind(sent)
        .first()
    const before = await read()
    await remove(d, { scene_id: gone.id })
    expect(await read()).toEqual({ ...before, source_message_id: null, source_fragment_no: null })
  })

  it('[AC-33.16] 이미 지운 장면은 404이고, 열쇠가 고장 나도 지울 수 있다', async () => {
    const d = await newStudent()
    const id = await scene(d.userId, FULL)
    expect((await remove(d, { scene_id: id }, WRONG_KEY)).status).toBe(200)
    expect(await failure(await remove(d, { scene_id: id }))).toEqual(NOT_FOUND)
  })

  it('[I6] 남의 장면을 지우면 없는 장면과 같은 404이고 남의 글은 그대로다', async () => {
    const [a, b] = [await newStudent(), await newStudent()]
    const { id } = await fullScene(a.userId)
    const before = await dump(a.userId)
    expect(await failure(await remove(b, { scene_id: id }))).toEqual(NOT_FOUND)
    expect(await failure(await remove(b, { scene_id: uuid() }))).toEqual(NOT_FOUND)
    expect(await failure(await remove(b, { scene_id: id, user_id: a.userId }))).toMatchObject({
      status: 422,
    })
    expect(await dump(a.userId)).toBe(before)
  })
})

it('[AC-33.18] 로그인하지 않으면 401, 위조 방지 값이 없는 쓰기는 403이다', async () => {
  const d = await newStudent()
  const id = await scene(d.userId, FULL)
  const before = await dump(d.userId)
  const send = (method: string, headers: Record<string, string>) =>
    app.request(
      SCENE,
      {
        method,
        headers,
        ...(method !== 'GET' && {
          body: JSON.stringify({
            scene_id: id,
            ...(method === 'PATCH' && { version: 0, height: 1 }),
          }),
        }),
      },
      env,
    )
  const { 'x-csrf-token': _, ...noCsrf } = writeHeaders(d)
  expect(await failure(await send('GET', { 'X-Scene-Id': id }))).toEqual({
    status: 401,
    code: 'UNAUTHORIZED',
  })
  for (const method of ['PATCH', 'DELETE']) {
    expect(await failure(await send(method, writeHeaders()))).toEqual({
      status: 401,
      code: 'UNAUTHORIZED',
    })
    expect(await failure(await send(method, noCsrf))).toEqual({ status: 403, code: 'FORBIDDEN' })
  }
  expect(await dump(d.userId)).toBe(before)
})

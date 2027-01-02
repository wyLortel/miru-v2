// API-18 GET /question/wrapup · API-20 POST /question/wrapup/save (스펙 41) — 진짜 로컬 D1에서(DC-22).
// 학생 글은 합성만(D-048-4).
import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildCatalog, catalog } from '../src/catalog/catalog'
import { questionsV1 } from '../src/catalog/questions.v1'
import { cutoffFor, expiresAt } from '../src/cleanup/expiry'
import { sealKeyFor } from '../src/crypto/canary'
import { loadKeyring } from '../src/crypto/keyring'
import { openText, sealText } from '../src/crypto/textCrypto'
import app from '../src/index'
import { finishWrapup } from '../src/wrapup/finishBatch'
import { getWrapup, saveWrapup } from '../src/wrapup/wrapup.service'
import { putCanary, scene, sceneDraft } from './graph-rows'
import { createStudent, loginAs, writeHeaders, type Device } from './helpers'
import { DB, aiReply, answer, count, draft, message, run, sentence, talk, uuid } from './rows'

const DAY = 86_400_000
const QUESTIONS = catalog.listQuestions()
const Q = QUESTIONS.find((q) => q.type === 'single_experience')!
const Q2 = QUESTIONS.find((q) => q.type === 'single_experience' && q.code !== Q.code)!
const FUTURE = QUESTIONS.find((q) => q.type === 'future_hope')!
const [S1, S2, S3, S4] = Q.slots.map((s) => s.key)
const PATH = '/api/v2/question/wrapup'
// 합성 v2: 칸 이름을 바꾸고 순서를 뒤집고 마지막 칸(S4)을 없앤 판
const TWO = buildCatalog([
  questionsV1,
  {
    ...questionsV1,
    version: 2,
    baseSlots: {
      ...questionsV1.baseSlots,
      single_experience: questionsV1.baseSlots.single_experience
        .slice(0, 3)
        .map((slot) => ({ ...slot, label: `새 ${slot.label}` }))
        .reverse(),
    },
  },
])
const TABLES = [
  'talks',
  'talk_messages',
  'talk_slot_states',
  'slot_drafts',
  'answers',
  'answer_sentences',
] as const

type Draft = { id: string; text: string; new: true; skipped?: true }
type Wrapup = {
  talk_version: number
  answer_version: number | null
  slots: {
    key: string
    label: string
    guide: string
    existing: { id: string; text: string }[]
    drafts: Draft[]
  }[]
  observation_possible: boolean
}
type SaveBody = {
  talk_version: number
  answer_version: number | null
  selected_draft_ids: string[]
  shown_draft_ids: string[]
  observation_rewrites?: { text: string; slot_key: string }[]
}

const newStudent = async () => loginAs(await createStudent())
const get = (d: Device, code: string | undefined = Q.code, e: Env = env) =>
  app.request(PATH, { headers: { cookie: d.cookie, ...(code && { 'x-question-code': code }) } }, e)
const post = (d: Device, body: unknown, code = Q.code, e: Env = env) =>
  app.request(
    `${PATH}/save`,
    {
      method: 'POST',
      headers: { ...writeHeaders(d), 'x-question-code': code },
      body: JSON.stringify(body),
    },
    e,
  )
const wrapupOf = async (d: Device, code = Q.code) => (await get(d, code)).json<Wrapup>()
// 요청 번호는 늘 다르다. 나머지가 같은지만 본다
const errorOf = async (res: Response) => {
  const { error } = await res.json<{ error: Record<string, unknown> }>()
  return { status: res.status, ...error, request_id: undefined }
}

// 글을 진짜로 잠근다
async function sealed(
  table: 'slot_drafts' | 'talk_messages' | 'answer_sentences',
  owner: string,
  text: string,
) {
  const id = uuid()
  const key = await sealKeyFor(env, DB)
  return {
    id,
    body_enc: await sealText(key, { owner, table, rowId: id, column: 'body_enc' }, text),
  }
}
const realDraft = async (userId: string, text: string, over: Record<string, unknown> = {}) =>
  draft(userId, {
    ...(await sealed('slot_drafts', userId, text)),
    question_code: Q.code,
    slot_key: S1,
    ...over,
  })
async function realSentence(
  answerId: string,
  userId: string,
  text: string,
  slotKey: string = S1,
  position = 0,
) {
  const s = await sealed('answer_sentences', userId, text)
  const id = await sentence(answerId, userId, slotKey)
  await run(
    `UPDATE answer_sentences SET id = ?, body_enc = ?, position = ? WHERE id = ?`,
    s.id,
    s.body_enc,
    position,
    id,
  )
  return s.id
}
const restingTalk = (userId: string, over: Record<string, unknown> = {}) => {
  const now = Date.now()
  return talk(userId, {
    question_code: Q.code,
    version: 3,
    created_at: now - 1000,
    last_student_message_at: now,
    ...over,
  })
}
// 저장된 답변 문장을 다시 열어 본다
async function savedOf(userId: string, code = Q.code) {
  const ring = await loadKeyring(env)
  const { results } = await DB.prepare(
    `SELECT s.* FROM answer_sentences s JOIN answers a ON a.id = s.answer_id
     WHERE a.user_id = ? AND a.question_code = ? ORDER BY s.slot_key, s.position`,
  )
    .bind(userId, code)
    .all<{
      id: string
      body_enc: string
      slot_key: string
      position: number
      from_observation: number
    }>()
  return Promise.all(
    results.map(async (r) => ({
      ...r,
      text: await openText(
        ring,
        { owner: userId, table: 'answer_sentences', rowId: r.id, column: 'body_enc' },
        r.body_enc,
      ),
    })),
  )
}
const dump = async (userId: string) =>
  JSON.stringify(
    await Promise.all(
      TABLES.map(async (t) => {
        const q = DB.prepare(`SELECT * FROM ${t} WHERE user_id = ? ORDER BY rowid`)
        return (await q.bind(userId).all()).results
      }),
    ),
  )
const mine = (table: string, userId: string) => count(table, 'user_id = ?', userId)

// 말 하나와 초안 셋(칸 둘)이 있는 쉬는 대화
async function ready() {
  const d = await newStudent()
  const talkId = await restingTalk(d.userId)
  const said = await message(
    talkId,
    d.userId,
    await sealed('talk_messages', d.userId, '합성 한마디'),
  )
  const a = await realDraft(d.userId, '첫 번째 합성 문장이에요.', {
    source_message_id: said,
    source_fragment_no: 1,
  })
  const b = await realDraft(d.userId, '  두 번째, 그대로… "따옴표"도 😀', { position: 1 })
  const c = await realDraft(d.userId, '다른 칸의 합성 문장', { slot_key: S2 })
  const body = (over: Partial<SaveBody> = {}): SaveBody => ({
    talk_version: 3,
    answer_version: null,
    selected_draft_ids: [a, c],
    shown_draft_ids: [a, b, c],
    ...over,
  })
  return { d, u: d.userId, talkId, said, a, b, c, body }
}

// 저장이 읽기를 끝내고 묶음을 보내기 직전에 다른 창의 일을 끼운다. 읽기와 쓰기가 batch 하나씩이다
function between(work: () => Promise<unknown>): Env {
  let batches = 0
  const db = new Proxy(DB, {
    get(target, key) {
      if (key === 'batch')
        return async (statements: D1PreparedStatement[]) => {
          if (++batches === 2) await work()
          return target.batch(statements)
        }
      const value = Reflect.get(target, key) as unknown
      return typeof value === 'function' ? (value.bind(target) as unknown) : value
    },
  })
  return { ...env, DB: db }
}
const save = (
  e: Env,
  userId: string,
  body: SaveBody,
  {
    rewrites = [],
    cat = catalog,
  }: { rewrites?: { text: string; slotKey: string }[]; cat?: typeof catalog } = {},
) =>
  saveWrapup(
    e,
    userId,
    Q.code,
    {
      talkVersion: body.talk_version,
      answerVersion: body.answer_version,
      draftIds: body.selected_draft_ids,
      shownDraftIds: body.shown_draft_ids,
      rewrites,
    },
    Date.now(),
    cat,
  )

beforeEach(putCanary)
afterEach(async () => {
  await run('DROP TRIGGER IF EXISTS boom')
})

describe('GET /api/v2/question/wrapup', () => {
  it('[AC-41.1] 칸 순서대로 초안 원문과 기존 답변 문장을 준다', async () => {
    const { d, u, a, b, c } = await ready()
    const answerId = await answer(u, Q.code)
    const old2 = await realSentence(answerId, u, '예전 문장 둘', S1, 1)
    const old1 = await realSentence(answerId, u, '예전 문장 하나', S1, 0)
    const res = await get(d)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const [s1, s2, s3, s4] = Q.slots
    expect(await res.json()).toEqual({
      talk_version: 3,
      answer_version: 0,
      slots: [
        {
          key: s1.key,
          label: s1.label,
          guide: '이럴 때',
          existing: [
            { id: old1, text: '예전 문장 하나' },
            { id: old2, text: '예전 문장 둘' },
          ],
          drafts: [
            { id: a, text: '첫 번째 합성 문장이에요.', new: true },
            { id: b, text: '  두 번째, 그대로… "따옴표"도 😀', new: true },
          ],
        },
        {
          key: s2.key,
          label: s2.label,
          guide: '이렇게 했고',
          existing: [],
          drafts: [{ id: c, text: '다른 칸의 합성 문장', new: true }],
        },
        { key: s3.key, label: s3.label, guide: '그때 생각은', existing: [], drafts: [] },
        { key: s4.key, label: s4.label, guide: '', existing: [], drafts: [] },
      ],
      observation_possible: true,
    })
  })

  it('[AC-41.1] 답변이 없으면 answer_version은 null이다', async () => {
    const { d } = await ready()
    expect((await wrapupOf(d)).answer_version).toBeNull()
  })

  it('[AC-41.6] 정리 확인을 열어도 DB는 그대로다', async () => {
    const { d, u } = await ready()
    const before = await dump(u)
    expect((await get(d)).status).toBe(200)
    expect(await dump(u)).toBe(before)
  })

  it('[AC-41.2] 문항 판이 올라가도 칸은 대화가 시작한 판의 순서와 이름이다', async () => {
    const { u, body } = await ready()
    const view = await getWrapup(env, u, Q.code, Date.now(), TWO)
    expect(view!.slots.map((s) => [s.key, s.label])).toEqual(Q.slots.map((s) => [s.key, s.label]))
    // 새 판에서 없어진 칸에도 고쳐 쓴 글을 넣을 수 있다
    const rewrites = [{ text: '마지막 칸의 줄', slotKey: S4 }]
    expect(await save(env, u, body(), { rewrites, cat: TWO })).toMatchObject({ savedSentences: 3 })
  })

  it('[AC-41.3] 사라진 칸은 그 글의 판의 칸 이름으로 맨 뒤에 보인다', async () => {
    const d = await newStudent()
    await restingTalk(d.userId, { question_version: 2 })
    const kept = await realDraft(d.userId, '옛 판의 마지막 칸 글', { slot_key: S4 })
    const view = await getWrapup(env, d.userId, Q.code, Date.now(), TWO)
    expect(view!.slots.map((s) => s.key)).toEqual([S3, S2, S1, S4])
    expect(view!.slots[3]).toMatchObject({
      label: Q.slots[3].label,
      guide: '',
      drafts: [{ id: kept, text: '옛 판의 마지막 칸 글' }],
    })
  })

  it('[AC-41.2] 미래형 문항에는 과거를 말하는 안내가 붙지 않는다', async () => {
    const d = await newStudent()
    await restingTalk(d.userId, { question_code: FUTURE.code })
    const { slots } = await wrapupOf(d, FUTURE.code)
    expect(slots.map((s) => s.key)).toEqual(FUTURE.slots.map((s) => s.key))
    expect(slots.map((s) => s.guide)).toEqual(['', '', '', ''])
  })

  it('[AC-41.3] 어느 판에도 없는 칸의 글도 빠뜨리지 않는다', async () => {
    const d = await newStudent()
    await restingTalk(d.userId)
    const lost = await realDraft(d.userId, '사라진 칸의 글', { slot_key: 'old_slot' })
    const answerId = await answer(d.userId, Q.code)
    const old = await realSentence(answerId, d.userId, '사라진 칸의 문장', 'old_slot')
    const { slots } = await wrapupOf(d)
    expect(slots).toHaveLength(5)
    expect(slots[4]).toMatchObject({
      key: 'old_slot',
      label: '예전 칸',
      guide: '',
      existing: [{ id: old, text: '사라진 칸의 문장' }],
      drafts: [{ id: lost, text: '사라진 칸의 글', new: true }],
    })
  })

  it('[AC-41.4] 넘긴 초안은 skipped로 보이고, 남긴 removed 초안은 보통 초안과 똑같다', async () => {
    const { d, u } = await ready()
    const skipped = await realDraft(u, '넘긴 말', { slot_key: S3, excluded_reason: 'skipped' })
    const kept = await realDraft(u, '옆 조각을 뺀 뒤 남긴 말', {
      slot_key: S4,
      excluded_reason: 'removed',
    })
    const view = await wrapupOf(d)
    expect(view.slots[2].drafts).toEqual([
      { id: skipped, text: '넘긴 말', new: true, skipped: true },
    ])
    expect(view.slots[3].drafts).toEqual([{ id: kept, text: '옆 조각을 뺀 뒤 남긴 말', new: true }])
  })

  it('[AC-41.5] AI에 보낼 수 있는 초안이 두 칸에 있을 때만 관찰을 받을 수 있다', async () => {
    const d = await newStudent()
    await restingTalk(d.userId)
    const possible = async () => (await wrapupOf(d)).observation_possible
    expect(await possible()).toBe(false)
    await realDraft(d.userId, '하나')
    await realDraft(d.userId, '같은 칸', { position: 1 })
    await realDraft(d.userId, '넘긴 말', { slot_key: S2, excluded_reason: 'skipped' })
    await realDraft(d.userId, '안 보내는 말', { slot_key: S3, excluded_reason: 'removed' })
    expect(await possible()).toBe(false)
    await realDraft(d.userId, '둘', { slot_key: S4 })
    expect(await possible()).toBe(true)
  })

  it('[I6] 남의 대화·없는 대화·모르는 문항은 똑같은 404다', async () => {
    const { u } = await ready()
    const other = await newStudent()
    const before = await dump(u)
    const theirs = await errorOf(await get(other))
    expect(theirs).toMatchObject({ status: 404, code: 'NOT_FOUND' })
    for (const code of [Q2.code, 'no_such_question', 'graph_scene', ''])
      expect(await errorOf(await get(other, code))).toEqual(theirs)
    expect(await dump(u)).toBe(before)
  })

  it('[I10] 7일째 밤 12시(KST)가 지난 대화는 정리도 저장도 404이고 줄은 그대로다', async () => {
    const d = await newStudent()
    const last = cutoffFor(Date.now()) - 1
    expect(expiresAt(last)).toBeLessThanOrEqual(Date.now())
    await restingTalk(d.userId, { created_at: last - DAY, last_student_message_at: last })
    const id = await realDraft(d.userId, '남아야 하는 말')
    const before = await dump(d.userId)
    expect((await get(d)).status).toBe(404)
    const res = await post(d, {
      talk_version: 3,
      answer_version: null,
      selected_draft_ids: [id],
      shown_draft_ids: [id],
    })
    expect(res.status).toBe(404)
    expect(await dump(d.userId)).toBe(before)
  })

  it('[AC-41.18] 로그인이 없으면 401이고, 저장은 위조 방지 값이 없으면 403이다', async () => {
    const { d, u, body } = await ready()
    const before = await dump(u)
    const anonymous = await app.request(PATH, { headers: { 'x-question-code': Q.code } }, env)
    expect(await errorOf(anonymous)).toMatchObject({ status: 401, code: 'UNAUTHORIZED' })
    const bare = (headers: Record<string, string>) =>
      app.request(
        `${PATH}/save`,
        {
          method: 'POST',
          headers: { ...headers, 'x-question-code': Q.code },
          body: JSON.stringify(body()),
        },
        env,
      )
    expect(await errorOf(await bare(writeHeaders()))).toMatchObject({ code: 'UNAUTHORIZED' })
    expect(await errorOf(await bare({ ...writeHeaders(), cookie: d.cookie }))).toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(await dump(u)).toBe(before)
  })

  it('[AC-41.20] 못 푸는 글이 있으면 일부만 보이지 않고 503이다', async () => {
    const { d, b } = await ready()
    await run(`UPDATE slot_drafts SET body_enc = ? WHERE id = ?`, 'v1:' + 'A'.repeat(60), b)
    expect(await errorOf(await get(d))).toMatchObject({ status: 503, code: 'TEXT_UNAVAILABLE' })
  })
})

describe('POST /api/v2/question/wrapup/save — 저장', () => {
  it('[I8] 고른 초안만 학생 글자 그대로 답변 문장이 된다', async () => {
    const { d, u, a, b, c, body } = await ready()
    await run(`UPDATE slot_drafts SET question_version = 2, prompt_version = 7 WHERE id = ?`, b)
    // 보낸 순서가 아니라 화면에 보인 순서로 붙는다
    const res = await post(d, body({ selected_draft_ids: [c, b, a] }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ answer_version: 1, saved_sentences: 3 })
    const saved = await savedOf(u)
    const row = (slot_key: string, position: number, text: string, qv = 1, pv = 1) =>
      expect.objectContaining({
        slot_key,
        position,
        text,
        question_version: qv,
        prompt_version: pv,
        from_observation: 0,
        edited_at: null,
      })
    expect(saved).toHaveLength(3)
    expect(saved).toEqual(
      expect.arrayContaining([
        row(S1, 0, '첫 번째 합성 문장이에요.'),
        row(S1, 1, '  두 번째, 그대로… "따옴표"도 😀', 2, 7),
        row(S2, 0, '다른 칸의 합성 문장'),
      ]),
    )
    // 초안 번호를 다시 쓰지 않는다(BR-513: 새 줄의 자리로 다시 잠갔다)
    for (const s of saved) expect([a, b, c]).not.toContain(s.id)
  })

  it('[AC-41.10] 저장하면 고르지 않은 초안과 대화가 0줄이고 다른 문항·장면의 글은 그대로다', async () => {
    const { d, u, body } = await ready()
    await restingTalk(u, { question_code: Q2.code })
    await realDraft(u, '다른 문항의 말', { question_code: Q2.code })
    const sceneId = await scene(u)
    await sceneDraft(u, sceneId, 'feeling')
    expect((await post(d, body())).status).toBe(200)
    for (const t of ['talks', 'slot_drafts'])
      expect(await count(t, 'user_id = ? AND question_code = ?', u, Q.code)).toBe(0)
    expect(await mine('talk_messages', u)).toBe(0)
    expect(await count('talks', 'user_id = ? AND question_code = ?', u, Q2.code)).toBe(1)
    expect(await count('slot_drafts', 'user_id = ? AND question_code = ?', u, Q2.code)).toBe(1)
    expect(await count('slot_drafts', 'scene_id = ?', sceneId)).toBe(1)
    expect((await get(d)).status).toBe(404)
  })

  it('[AC-41.9] 이미 있는 답변에 더하면 옛 문장과 작성 완료 시각은 그대로다', async () => {
    const { d, u, body } = await ready()
    const answerId = await answer(u, Q.code)
    const old = await realSentence(answerId, u, '예전 문장', S1, 4)
    const done = Date.now()
    await run(`UPDATE answers SET version = 5, completed_at = ? WHERE id = ?`, done, answerId)
    const rowOf = () => DB.prepare(`SELECT * FROM answer_sentences WHERE id = ?`).bind(old).first()
    const before = await rowOf()
    const res = await post(d, body({ answer_version: 5 }))
    expect(await res.json()).toEqual({ answer_version: 6, saved_sentences: 2 })
    expect(await rowOf()).toEqual(before)
    expect((await savedOf(u)).map((s) => [s.slot_key, s.position, s.text])).toEqual(
      expect.arrayContaining([
        [S1, 4, '예전 문장'],
        [S1, 5, '첫 번째 합성 문장이에요.'],
        [S2, 0, '다른 칸의 합성 문장'],
      ]),
    )
    expect(
      await DB.prepare(`SELECT id, completed_at FROM answers WHERE user_id = ?`).bind(u).first(),
    ).toEqual({ id: answerId, completed_at: done })
  })

  it('[AC-41.4] 넘긴 초안과 남긴 removed 초안도 고르면 저장된다', async () => {
    const { d, u, a, b, c, body } = await ready()
    const skipped = await realDraft(u, '넘긴 말', { slot_key: S3, excluded_reason: 'skipped' })
    const kept = await realDraft(u, '남긴 말', { slot_key: S4, excluded_reason: 'removed' })
    const shown_draft_ids = [a, b, c, skipped, kept]
    const res = await post(d, body({ selected_draft_ids: [skipped, kept], shown_draft_ids }))
    expect(res.status).toBe(200)
    expect((await savedOf(u)).map((s) => s.text).sort()).toEqual(['남긴 말', '넘긴 말'])
  })

  it('[AC-41.9] 같은 번호를 두 번 보내도 문장은 하나다', async () => {
    const { d, u, a, body } = await ready()
    const res = await post(d, body({ selected_draft_ids: [a, a] }))
    expect(await res.json()).toEqual({ answer_version: 1, saved_sentences: 1 })
    expect(await mine('answer_sentences', u)).toBe(1)
  })

  it('[AC-41.9] 문장이 120개여도 한 번에 저장된다', async () => {
    const d = await newStudent()
    await restingTalk(d.userId)
    const ids: string[] = []
    for (let i = 0; i < 120; i++) ids.push(await realDraft(d.userId, `합성 ${i}`, { position: i }))
    const res = await post(d, {
      talk_version: 3,
      answer_version: null,
      selected_draft_ids: ids,
      shown_draft_ids: ids,
    })
    expect(await res.json()).toEqual({ answer_version: 1, saved_sentences: 120 })
    expect((await savedOf(d.userId)).map((s) => s.text)).toEqual(ids.map((_, i) => `합성 ${i}`))
  })

  it('[AC-41.17] 고쳐 쓴 관찰은 학생이 보낸 글로 고른 칸 맨 뒤에 남는다', async () => {
    const { d, u, a, body } = await ready()
    const res = await post(
      d,
      body({
        selected_draft_ids: [a],
        observation_rewrites: [
          { text: '내 낱말로 쓴 줄', slot_key: S1 },
          { text: '또 한 줄', slot_key: S1 },
          { text: '마지막 칸의 줄', slot_key: S4 },
        ],
      }),
    )
    expect(await res.json()).toEqual({ answer_version: 1, saved_sentences: 4 })
    const saved = (await savedOf(u)).map((s) => [
      s.slot_key,
      s.position,
      s.text,
      s.from_observation,
    ])
    expect(saved).toHaveLength(4)
    expect(saved).toEqual(
      expect.arrayContaining([
        [S1, 0, '첫 번째 합성 문장이에요.', 0],
        [S1, 1, '내 낱말로 쓴 줄', 1],
        [S1, 2, '또 한 줄', 1],
        [S4, 0, '마지막 칸의 줄', 1],
      ]),
    )
  })

  it('[AC-41.17] 초안을 하나도 고르지 않고 고쳐 쓴 글만 저장할 수 있다', async () => {
    const { d, u, body } = await ready()
    const res = await post(
      d,
      body({ selected_draft_ids: [], observation_rewrites: [{ text: '한 줄', slot_key: S3 }] }),
    )
    expect(await res.json()).toEqual({ answer_version: 1, saved_sentences: 1 })
    expect(await mine('answer_sentences', u)).toBe(1)
  })

  it('[I11] 저장 뒤 DB에 관찰 글이 0자다', async () => {
    const { d, u, body } = await ready()
    const OBSERVATION = '혹시 끝까지 확인하는 편인 건 아닐까요?'
    const before = await dump(u)
    // 관찰 글을 받는 칸이 없다: 끼워 보내면 통째로 거절한다
    for (const [field, extra] of [
      ['observations', { observations: [{ no: 1, text: OBSERVATION }] }],
      ['observation_candidate_id', { observation_candidate_id: uuid() }],
      [
        'observation_rewrites.0.observation',
        { observation_rewrites: [{ text: '내 말', slot_key: S1, observation: OBSERVATION }] },
      ],
    ] as const)
      expect(await errorOf(await post(d, { ...body(), ...extra }))).toMatchObject({
        status: 422,
        fields: [{ field, rule: 'unrecognized_keys' }],
      })
    expect(await dump(u)).toBe(before)

    const mineOnly = '확인하고 나서야 마음이 놓였어요.'
    const res = await post(d, body({ observation_rewrites: [{ text: mineOnly, slot_key: S4 }] }))
    expect(res.status).toBe(200)
    // 학생 글이 남은 곳은 답변 문장뿐이고, 모두 열어 봐도 학생이 쓴 글이다
    for (const t of ['talks', 'talk_messages', 'slot_drafts']) expect(await mine(t, u)).toBe(0)
    const saved = await savedOf(u)
    expect(saved.map((s) => s.text).sort()).toEqual(
      ['첫 번째 합성 문장이에요.', '다른 칸의 합성 문장', mineOnly].sort(),
    )
    const all = await dump(u)
    for (const text of [OBSERVATION, mineOnly, '첫 번째']) expect(all).not.toContain(text)
  })
})

describe('POST /api/v2/question/wrapup/save — 막기', () => {
  it('[AC-41.8] 아무것도 고르지 않으면 422 zero_selected이고 그대로다', async () => {
    const { d, u, body } = await ready()
    const before = await dump(u)
    for (const extra of [{}, { observation_rewrites: [] }])
      expect(
        await errorOf(await post(d, body({ selected_draft_ids: [], ...extra }))),
      ).toMatchObject({
        status: 422,
        fields: [{ field: 'selected_draft_ids', rule: 'zero_selected' }],
      })
    expect(await dump(u)).toBe(before)
  })

  it('[AC-41.7] 고쳐 쓴 글이 비었거나 길거나 많거나 칸이 틀리면 422이고 그대로다', async () => {
    const { d, u, body } = await ready()
    const before = await dump(u)
    const one = { text: '한 줄', slot_key: S1 }
    const wrong = async (b: unknown, field: string) =>
      expect(await errorOf(await post(d, b))).toMatchObject({ status: 422, fields: [{ field }] })
    for (const text of ['', ' \n ', '가'.repeat(1001)])
      await wrong(body({ observation_rewrites: [{ ...one, text }] }), 'observation_rewrites.0.text')
    await wrong(body({ observation_rewrites: [one, one, one, one] }), 'observation_rewrites')
    expect(
      await errorOf(
        await post(d, body({ observation_rewrites: [one, { ...one, slot_key: 'no_slot' }] })),
      ),
    ).toMatchObject({
      status: 422,
      fields: [{ field: 'observation_rewrites.1.slot_key', rule: 'unknown_slot' }],
    })
    await wrong({ ...body(), user_id: u }, 'user_id')
    await wrong({ ...body(), talk_version: -1 }, 'talk_version')
    await wrong({ ...body(), answer_version: undefined }, 'answer_version')
    await wrong({ ...body(), selected_draft_ids: ['not-a-uuid'] }, 'selected_draft_ids.0')
    // 화면이 보여 준 목록을 빠뜨리면 조용히 지우지 않고 거절한다
    await wrong({ ...body(), shown_draft_ids: undefined }, 'shown_draft_ids')
    expect(await dump(u)).toBe(before)
  })

  it('[I6] 남의 초안 하나를 섞으면 없는 번호와 똑같은 404이고 아무 줄도 바뀌지 않는다', async () => {
    const { d, u, a, body } = await ready()
    const other = await ready()
    const elsewhere = await realDraft(u, '다른 문항의 말', { question_code: Q2.code })
    const sceneText = await sceneDraft(u, await scene(u), 'feeling')
    const before = [await dump(u), await dump(other.u)]
    const unknown = await errorOf(await post(d, body({ selected_draft_ids: [a, uuid()] })))
    expect(unknown).toMatchObject({ status: 404, code: 'NOT_FOUND' })
    for (const id of [other.a, elsewhere, sceneText])
      expect(await errorOf(await post(d, body({ selected_draft_ids: [a, id] })))).toEqual(unknown)
    expect([await dump(u), await dump(other.u)]).toEqual(before)
  })

  it('[AC-41.13] 대화 판이나 답변 판이 낡았으면 409이고 대화가 그대로 남는다', async () => {
    const { d, u, a, body } = await ready()
    const before = await dump(u)
    const code = async (b: SaveBody) => {
      const { status, code } = (await errorOf(await post(d, b))) as Record<string, unknown>
      return [status, code]
    }
    expect(await code(body({ talk_version: 2 }))).toEqual([409, 'TALK_STALE'])
    // 다른 창이 초안을 빼면 번호도 사라진다. 그래도 "없음"이 아니라 "바뀜"이다
    expect(await code(body({ talk_version: 2, selected_draft_ids: [a, uuid()] }))).toEqual([
      409,
      'TALK_STALE',
    ])
    expect(await code(body({ answer_version: 0 }))).toEqual([409, 'ANSWER_STALE'])
    expect(await dump(u)).toBe(before)
    await answer(u, Q.code)
    const withAnswer = await dump(u)
    expect(await code(body())).toEqual([409, 'ANSWER_STALE'])
    expect(await code(body({ answer_version: 1 }))).toEqual([409, 'ANSWER_STALE'])
    expect(await dump(u)).toBe(withAnswer)
  })

  it('[I2] 화면이 보여 주지 않은 초안이 하나라도 있으면 409이고 그 초안이 남는다', async () => {
    const { d, u, a, b, c, body } = await ready()
    // 대화 판을 올리지 않고 담긴 글 — 판 번호로는 알 수 없다
    const unseen = await realDraft(u, '못 본 글', { slot_key: S3 })
    const before = await dump(u)
    expect(await errorOf(await post(d, body()))).toMatchObject({ status: 409, code: 'TALK_STALE' })
    expect(await dump(u)).toBe(before)
    // 보고 나서는 고르지 않아도 저장된다
    expect((await post(d, body({ shown_draft_ids: [a, b, c, unseen] }))).status).toBe(200)
  })

  it('[I2] 저장하는 사이 못 본 초안이 담겨도 409이고 그 초안이 남는다', async () => {
    const { u, body } = await ready()
    const late = between(() => realDraft(u, '방금 담긴 글', { slot_key: S3 }))
    expect(await save(late, u, body())).toEqual({ error: 'talk_stale' })
    expect(await mine('slot_drafts', u)).toBe(4)
    expect(await mine('talks', u)).toBe(1)
  })

  it('[I2] 교수님 답을 기다리는 10초 동안은 저장이 409이고 방금 한 말이 남는다', async () => {
    const { d, u, talkId, said, body } = await ready()
    const waitSince = async (at: number) => {
      await run(`UPDATE talk_messages SET created_at = ? WHERE id = ?`, at, said)
      await run(`UPDATE talks SET pending_reply_to = ? WHERE id = ?`, said, talkId)
    }
    await waitSince(Date.now() - 5_000)
    const before = await dump(u)
    expect(await errorOf(await post(d, body()))).toMatchObject({
      status: 409,
      code: 'PENDING_REPLY',
    })
    expect(await dump(u)).toBe(before)
    // 죽은 기다림이 저장을 잠그지 않는다
    await waitSince(Date.now() - 10_000)
    expect((await post(d, body())).status).toBe(200)
  })

  it('[I2] 다시 보낸 말은 다시 보낸 때부터 10초를 센다', async () => {
    const { d, u, talkId, said, body } = await ready()
    await run(`UPDATE talk_messages SET created_at = ? WHERE id = ?`, Date.now() - 60_000, said)
    await run(`UPDATE talks SET pending_reply_to = ? WHERE id = ?`, said, talkId)
    const notice = await aiReply(talkId, u, said)
    const noticeAt = (at: number) =>
      run(`UPDATE talk_messages SET turn_kind = 'delay', created_at = ? WHERE id = ?`, at, notice)
    await noticeAt(Date.now() - 5_000)
    expect(await errorOf(await post(d, body()))).toMatchObject({ code: 'PENDING_REPLY' })
    await noticeAt(Date.now() - 10_000)
    expect((await post(d, body())).status).toBe(200)
  })

  it('[AC-41.16] 초안을 못 풀거나 잠글 수 없으면 503이고 아무 줄도 바뀌지 않는다', async () => {
    const { d, u, c, body } = await ready()
    const before = await dump(u)
    const wrongKey = { ...env, TEXT_KEY_V1: btoa('fake'.repeat(8)) }
    expect(await errorOf(await post(d, body(), Q.code, wrongKey))).toMatchObject({
      status: 503,
      code: 'KEY_UNAVAILABLE',
    })
    expect(await dump(u)).toBe(before)
    await run(`UPDATE slot_drafts SET body_enc = ? WHERE id = ?`, 'v1:' + 'A'.repeat(60), c)
    const broken = await dump(u)
    expect(await errorOf(await post(d, body()))).toMatchObject({
      status: 503,
      code: 'TEXT_UNAVAILABLE',
    })
    expect(await dump(u)).toBe(broken)
  })
})

describe('저장 묶음 (DC-10·DC-37)', () => {
  // 묶음의 문장마다 거기서 실패하게 만든다
  it.each([
    ['답변 만들기', 'BEFORE INSERT ON answers'],
    ['답변 판 올리기', 'BEFORE UPDATE ON answers'],
    ['문장 넣기', 'BEFORE INSERT ON answer_sentences'],
    ['고쳐 쓴 글 넣기', 'BEFORE INSERT ON answer_sentences WHEN NEW.from_observation = 1'],
    ['초안 지우기', 'BEFORE DELETE ON slot_drafts'],
    ['대화 지우기', 'BEFORE DELETE ON talks'],
  ])('[I2] 저장 묶음 중 하나가 실패하면 대화 원문도 초안도 그대로다 — %s', async (_, when) => {
    const { d, u, body } = await ready()
    const before = await dump(u)
    await run(`CREATE TRIGGER boom ${when} BEGIN SELECT RAISE(ABORT, 'boom'); END`)
    const full = body({ observation_rewrites: [{ text: '내 말', slot_key: S1 }] })
    const res = await post(d, full)
    expect(await errorOf(res)).toMatchObject({ status: 500, code: 'INTERNAL' })
    expect(await dump(u)).toBe(before)
    // 고장이 풀리면 같은 요청이 그대로 저장된다
    await run('DROP TRIGGER boom')
    expect((await post(d, full)).status).toBe(200)
  })

  it.each([
    ['답변이 없을 때', null],
    ['답변이 있을 때', 0],
  ])('[AC-41.12] 첫 UPDATE가 0줄이면 같은 batch의 삭제도 0줄이다 — %s', async (_, seen) => {
    const { u, talkId, a, b, c } = await ready()
    if (seen !== null) for (const q of [Q, Q2]) await answer(u, q.code)
    const elsewhere = await realDraft(u, '다른 문항의 말', { question_code: Q2.code })
    const other = await ready()
    // 앞선 묶음이 남긴 표시가 있어도 이번 표시가 아니면 지나가지 못한다
    await run(`UPDATE talks SET batch_token = ? WHERE id = ?`, uuid(), talkId)
    const key = await sealKeyFor(env, DB)
    const sentences = await Promise.all(
      [a, c].map(async (draftId) => {
        const id = uuid()
        const place = {
          owner: u,
          table: 'answer_sentences',
          rowId: id,
          column: 'body_enc',
        } as const
        return { id, draftId, body: await sealText(key, place, '합성') }
      }),
    )
    const now = Date.now()
    const good = {
      talkId,
      userId: u,
      code: Q.code,
      seenTalkVersion: 3,
      seenAnswerVersion: seen,
      shownDraftIds: [a, b, c],
      sentences,
      rewrites: [{ id: uuid(), slotKey: S1, body: sentences[0].body }],
      now,
      cutoff: cutoffFor(now),
    }
    const before = [await dump(u), await dump(other.u)]
    for (const wrong of [
      { talkId: uuid() },
      { talkId: other.talkId },
      { userId: other.u },
      { code: Q2.code },
      { code: Q2.code, sentences: [], shownDraftIds: [elsewhere] }, // 초안 번호가 없어도 다른 문항의 글을 지우지 못한다
      { seenTalkVersion: 2 },
      { seenAnswerVersion: seen === null ? 0 : null },
      { seenAnswerVersion: 1 },
      { cutoff: now + DAY },
      { shownDraftIds: [a, c] },
      { sentences: [...sentences, { ...sentences[0], id: uuid(), draftId: other.a }] },
    ]) {
      expect(await finishWrapup(DB, { ...good, ...wrong })).toBeNull()
      expect([await dump(u), await dump(other.u)]).toEqual(before)
    }
    // 같은 재료에서 틀린 것 하나만 빼면 지나간다 — 위의 0줄이 다른 이유가 아니었다
    expect(await finishWrapup(DB, good)).toBe(1)
    expect(await dump(other.u)).toBe(before[1])
  })

  it('[I4] 두 창에서 동시에 저장해도 답변은 하나이고 문장이 겹치지 않는다', async () => {
    const { d, u, body } = await ready()
    const all = await Promise.all(Array.from({ length: 6 }, () => post(d, body())))
    expect(all.map((r) => r.status).sort()).toEqual([200, 404, 404, 404, 404, 404])
    expect(await mine('answers', u)).toBe(1)
    expect(await mine('answer_sentences', u)).toBe(2)
    expect(await mine('talks', u)).toBe(0)
  })

  it('[I4] 두 창이 모두 읽은 뒤 저장해도 늦은 쪽은 404이고 문장이 늘지 않는다', async () => {
    const { u, a, b, body } = await ready()
    const late = between(async () => {
      expect(await save(env, u, body({ selected_draft_ids: [b] }))).toEqual({
        answerVersion: 1,
        savedSentences: 1,
      })
    })
    expect(await save(late, u, body({ selected_draft_ids: [a] }))).toEqual({ error: 'not_found' })
    expect(await mine('answers', u)).toBe(1)
    expect((await savedOf(u)).map((s) => s.text)).toEqual(['  두 번째, 그대로… "따옴표"도 😀'])
  })

  it('[I2] 저장하는 사이 다른 탭이 새 말을 보내면 409이고 새 말과 초안이 남는다', async () => {
    const { u, talkId, body } = await ready()
    const late = between(async () => {
      await run(`UPDATE talks SET version = version + 1 WHERE id = ?`, talkId)
      await message(talkId, u, { position: 1 })
      await realDraft(u, '방금 담긴 말', { slot_key: S3 })
    })
    expect(await save(late, u, body())).toEqual({ error: 'talk_stale' })
    expect(await mine('talk_messages', u)).toBe(2)
    expect(await mine('slot_drafts', u)).toBe(4)
    expect(await mine('answers', u)).toBe(0)
  })

  it('[AC-41.13] 저장하는 사이 다른 창이 답변을 고치면 409이고 대화가 남는다', async () => {
    const { u, body } = await ready()
    const answerId = await answer(u, Q.code)
    const late = between(() =>
      run(`UPDATE answers SET version = version + 1 WHERE id = ?`, answerId),
    )
    expect(await save(late, u, body({ answer_version: 0 }))).toEqual({ error: 'answer_stale' })
    expect(await mine('talks', u)).toBe(1)
    expect(await mine('slot_drafts', u)).toBe(3)
    expect(await mine('answer_sentences', u)).toBe(0)
  })

  it('[AC-41.14] 청소가 저장보다 먼저 끝나도 남은 초안으로 다시 저장할 수 있다', async () => {
    const { u, talkId, body } = await ready()
    const late = between(() => run('DELETE FROM talks WHERE id = ?', talkId))
    expect(await save(late, u, body())).toEqual({ error: 'not_found' })
    expect(await mine('slot_drafts', u)).toBe(3)
    expect(await mine('answers', u)).toBe(0)
    await restingTalk(u, { version: 0 })
    expect(await save(env, u, body({ talk_version: 0 }))).toMatchObject({ savedSentences: 2 })
  })
})

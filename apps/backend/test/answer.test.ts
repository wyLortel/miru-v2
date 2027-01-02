// API-21·22·23 /question/answer (스펙 44) — 진짜 로컬 D1에서(DC-22).
// 학생 글은 합성만(D-048-4).
import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { changeAnswer, getAnswer, setCompletion } from '../src/answers/answers.service'
import { buildCatalog, catalog } from '../src/catalog/catalog'
import { questionsV1 } from '../src/catalog/questions.v1'
import { sealKeyFor } from '../src/crypto/canary'
import { sealText } from '../src/crypto/textCrypto'
import app from '../src/index'
import { putCanary } from './graph-rows'
import { createStudent, loginAs, writeHeaders, type Device } from './helpers'
import { DB, T0, answer, count, draft, message, run, sentence, talk, uuid } from './rows'

const QUESTIONS = catalog.listQuestions()
const Q = QUESTIONS.find((q) => q.type === 'single_experience')!
const Q2 = QUESTIONS.find((q) => q.type === 'single_experience' && q.code !== Q.code)!
const [S1, S2, S3, S4] = Q.slots.map((s) => s.key)
const PATH = '/api/v2/question/answer'
const TABLES = ['talks', 'talk_messages', 'slot_drafts', 'answers', 'answer_sentences'] as const
// 합성 v2: 칸 이름을 바꾸고 순서를 뒤집고 마지막 칸(S4)을 없애고, Q를 은퇴시킨 판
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
    questions: questionsV1.questions.map((q) =>
      q.code === Q.code ? { ...q, retired: true as const } : q,
    ),
  },
])

type Answer = {
  version: number
  completed: boolean
  card_state: string
  slots: {
    key: string
    label: string
    sentences: { id: string; text: string; from_observation: boolean }[]
  }[]
  drafts_left: number
  retired: boolean
}
type Change = {
  answer_version: number
  edits: { sentence_id: string; text: string }[]
  removes: string[]
}

const newStudent = async () => loginAs(await createStudent())
const get = (d: Device, code = Q.code, e: Env = env) =>
  app.request(PATH, { headers: { cookie: d.cookie, 'x-question-code': code } }, e)
const write = (
  method: 'PATCH' | 'PUT',
  path: string,
  d: Device,
  body: unknown,
  code: string,
  e: Env,
) =>
  app.request(
    path,
    {
      method,
      headers: { ...writeHeaders(d), 'x-question-code': code },
      body: JSON.stringify(body),
    },
    e,
  )
const patch = (d: Device, body: unknown, code = Q.code, e: Env = env) =>
  write('PATCH', PATH, d, body, code, e)
const put = (d: Device, completed: unknown, code = Q.code) =>
  write('PUT', `${PATH}/completion`, d, { completed }, code, env)
const answerOf = async (d: Device, code = Q.code) => (await get(d, code)).json<Answer>()
const textsOf = async (d: Device, code = Q.code) =>
  (await answerOf(d, code)).slots.flatMap((s) => s.sentences.map((x) => x.text))
// 요청 번호는 늘 다르다. 나머지가 같은지만 본다
const errorOf = async (res: Response) => {
  const { error } = await res.json<{ error: Record<string, unknown> }>()
  return { status: res.status, ...error, request_id: undefined }
}

// 글을 진짜로 잠근다
async function realSentence(
  answerId: string,
  userId: string,
  text: string,
  over: Record<string, string | number> = {},
) {
  const id = uuid()
  const place = { owner: userId, table: 'answer_sentences', rowId: id, column: 'body_enc' } as const
  const row = {
    id,
    body_enc: await sealText(await sealKeyFor(env, DB), place, text),
    ...over,
  }
  const made = await sentence(answerId, userId, S1)
  const cols = Object.keys(row)
  await run(
    `UPDATE answer_sentences SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
    ...Object.values(row),
    made,
  )
  return id
}
const rowOf = (table: 'answers' | 'answer_sentences', id: string) =>
  DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first<Record<string, unknown>>()
const complete = (answerId: string, at = T0 + 1000) =>
  run(`UPDATE answers SET completed_at = ? WHERE id = ?`, at, answerId)
const dump = async (userId: string) =>
  JSON.stringify(
    await Promise.all(
      TABLES.map(async (t) => {
        const q = DB.prepare(`SELECT * FROM ${t} WHERE user_id = ? ORDER BY rowid`)
        return (await q.bind(userId).all()).results
      }),
    ),
  )

// 칸 둘에 문장 셋이 있는, 작성을 마친 답변
async function ready() {
  const d = await newStudent()
  const u = d.userId
  const answerId = await answer(u, Q.code)
  const b = await realSentence(answerId, u, '  두 번째, 그대로… "따옴표"도 😀', { position: 1 })
  const a = await realSentence(answerId, u, '첫 번째 합성 문장이에요.')
  const c = await realSentence(answerId, u, '다른 칸의 합성 문장', {
    slot_key: S2,
    from_observation: 1,
  })
  await complete(answerId)
  const body = (over: Partial<Change> = {}): Change => ({
    answer_version: 0,
    edits: [],
    removes: [],
    ...over,
  })
  return { d, u, answerId, a, b, c, body }
}

// 문장 하나를 되묻는 대화와, 거기서 나온 칸 초안
async function probeOf(userId: string, sentenceId: string, code = Q.code) {
  const talkId = await talk(userId, {
    question_code: code,
    kind: 'probe',
    target_sentence_id: sentenceId,
    created_at: Date.now() - 1000,
    last_student_message_at: Date.now(),
  })
  const said = await message(talkId, userId)
  const from = await draft(userId, {
    question_code: code,
    slot_key: S1,
    source_message_id: said,
    source_fragment_no: 1,
  })
  return { talkId, said, from }
}

beforeEach(putCanary)
afterEach(async () => {
  await run('DROP TRIGGER IF EXISTS boom')
})

describe('GET /api/v2/question/answer', () => {
  it('[AC-44.1] 칸 순서대로 저장한 문장을 학생 글자 그대로 준다', async () => {
    const { d, u, a, b, c } = await ready()
    await draft(u, { question_code: Q.code, slot_key: S3 })
    await draft(u, { question_code: Q2.code })
    // 섞이면 안 되는 것: 내 다른 문항의 문장, 다른 학생의 같은 문항
    await realSentence(await answer(u, Q2.code), u, '다른 문항의 문장')
    await ready()
    const before = await dump(u)
    const res = await get(d)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const [s1, s2, s3, s4] = Q.slots
    expect(await res.json()).toEqual({
      version: 0,
      completed: true,
      card_state: '클리어',
      slots: [
        {
          key: s1.key,
          label: s1.label,
          sentences: [
            { id: a, text: '첫 번째 합성 문장이에요.', from_observation: false },
            { id: b, text: '  두 번째, 그대로… "따옴표"도 😀', from_observation: false },
          ],
        },
        {
          key: s2.key,
          label: s2.label,
          sentences: [{ id: c, text: '다른 칸의 합성 문장', from_observation: true }],
        },
        { key: s3.key, label: s3.label, sentences: [] },
        { key: s4.key, label: s4.label, sentences: [] },
      ],
      drafts_left: 1,
      retired: false,
    })
    expect(await dump(u)).toBe(before) // 읽기는 아무것도 바꾸지 않는다
  })

  it('[AC-44.3] 지금 판에서 없어진 칸의 문장도 맨 뒤에 그때의 칸 이름으로 보인다', async () => {
    const { u, answerId } = await ready()
    await realSentence(answerId, u, '없어진 칸의 문장', { slot_key: S4 })
    await realSentence(answerId, u, '어느 판에도 없는 칸', { slot_key: 'old_slot' })
    const view = await getAnswer(env, u, Q.code, Date.now(), TWO)
    expect(view!.slots.map((s) => [s.key, s.label])).toEqual([
      ...TWO.getQuestion(Q.code)!.slots.map((s) => [s.key, s.label]),
      [S4, Q.slots[3].label],
      ['old_slot', '예전 칸'],
    ])
    expect(view!.slots.slice(0, 3).map((s) => s.key)).toEqual([S3, S2, S1])
    expect(view!.slots[3].sentences.map((s) => s.text)).toEqual(['없어진 칸의 문장'])
    expect(view!.slots[4].sentences.map((s) => s.text)).toEqual(['어느 판에도 없는 칸'])
  })

  it('[AC-44.7] 은퇴한 문항의 답변도 보고 고치고 완료할 수 있다', async () => {
    const { u, a, b, c } = await ready()
    const now = Date.now()
    expect(await getAnswer(env, u, Q.code, now, TWO)).toMatchObject({ retired: true })
    const request = { answerVersion: 0, edits: [{ sentenceId: a, text: '고침' }], removes: [b, c] }
    expect(await changeAnswer(env, u, Q.code, request, now, TWO)).toMatchObject({ version: 1 })
    for (const completed of [false, true])
      expect(await setCompletion(DB, u, Q.code, completed, now, TWO)).toMatchObject({ completed })
  })

  it('[I13] 카드 상태와 완료는 질문 리스트와 같은 값이다', async () => {
    const { d, a, body } = await ready()
    const listed = async () => {
      const res = await app.request('/api/v2/questions', { headers: { cookie: d.cookie } }, env)
      const { questions } = await res.json<{ questions: { code: string; card_state: string }[] }>()
      return questions.find((q) => q.code === Q.code)!.card_state
    }
    for (const [act, state, completed] of [
      [() => patch(d, body({ edits: [{ sentence_id: a, text: '고침' }] })), '클리어·고쳐 씀', true],
      [() => put(d, false), '저장됨', false],
    ] as const) {
      expect((await act()).status).toBe(200)
      expect(await answerOf(d)).toMatchObject({ card_state: state, completed })
      expect(await listed()).toBe(state)
    }
  })

  it('[I6] 남의 답변을 요청하면 없는 답변과 똑같은 404가 온다', async () => {
    const { d, u } = await ready()
    const other = await newStudent()
    const before = await dump(u)
    const theirs = await errorOf(await get(other))
    expect(theirs).toMatchObject({ status: 404, code: 'NOT_FOUND' })
    for (const code of [Q2.code, 'no_such_question', 'graph_scene', ''])
      expect(await errorOf(await get(other, code))).toEqual(theirs)
    // 내 다른 문항의 답변이 섞이지도 않는다
    expect(await errorOf(await get(d, Q2.code))).toEqual(theirs)
    expect(await dump(u)).toBe(before)
  })

  it('[AC-44.6] 못 푸는 글이 하나라도 있으면 일부만 보이지 않고 503이다', async () => {
    const { d, c } = await ready()
    await run(`UPDATE answer_sentences SET body_enc = ? WHERE id = ?`, 'v1:' + 'A'.repeat(60), c)
    expect(await errorOf(await get(d))).toMatchObject({ status: 503, code: 'TEXT_UNAVAILABLE' })
  })
})

describe('PATCH /api/v2/question/answer', () => {
  it('[AC-44.10] 고친 글자가 그대로 남고 고치기 전 글은 DB에 없다', async () => {
    const { d, u, answerId, a, b, c, body } = await ready()
    const old = (await rowOf('answer_sentences', a))!
    const others = [await rowOf('answer_sentences', b), await rowOf('answer_sentences', c)]
    const text = ' 고친 글,\n그대로 "😀" '
    const res = await patch(d, body({ edits: [{ sentence_id: a, text }] }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ version: 1, completed: true, removed: 0, edited: 1 })
    expect((await answerOf(d)).slots[0].sentences[0]).toEqual({
      id: a,
      text,
      from_observation: false,
    })
    const row = (await rowOf('answer_sentences', a))!
    expect(row).toEqual({ ...old, body_enc: row.body_enc, edited_at: row.edited_at })
    expect(row.edited_at).toBeGreaterThan(T0)
    const all = await dump(u)
    expect(all).not.toContain(old.body_enc)
    expect(all).not.toContain('고친 글')
    expect([await rowOf('answer_sentences', b), await rowOf('answer_sentences', c)]).toEqual(others)
    expect((await rowOf('answers', answerId))!.completed_at).toBe(T0 + 1000)
  })

  it('[AC-44.16] 고치기 여럿과 빼기를 한 번에 한다', async () => {
    const { d, a, b, c, body } = await ready()
    const edits = [
      { sentence_id: a, text: '가' },
      { sentence_id: c, text: '나' },
    ]
    const res = await patch(d, body({ edits, removes: [b] }))
    expect(await res.json()).toEqual({ version: 1, completed: true, removed: 1, edited: 2 })
    expect(await textsOf(d)).toEqual(['가', '나'])
  })

  it('[AC-44.8] 문장 200개를 한 번에 고치고 뺀다', async () => {
    const { d, u, answerId, body } = await ready()
    const ids: string[] = []
    for (let i = 0; i < 200; i++) ids.push(await sentence(answerId, u, S3))
    const edits = ids.slice(0, 100).map((sentence_id, i) => ({ sentence_id, text: `합성 ${i}` }))
    const res = await patch(d, body({ edits, removes: ids.slice(100) }))
    expect(await res.json()).toMatchObject({ removed: 100, edited: 100 })
    expect((await answerOf(d)).slots[2].sentences.map((s) => s.text)).toEqual(
      edits.map((e) => e.text),
    )
  })

  it('[I9] 마지막 문장을 빼면 작성 완료가 같이 풀린다', async () => {
    const { d, answerId, a, b, c, body } = await ready()
    const first = await patch(d, body({ removes: [a, b] }))
    expect(await first.json()).toEqual({ version: 1, completed: true, removed: 2, edited: 0 })
    expect((await rowOf('answers', answerId))!.completed_at).toBe(T0 + 1000)
    const last = await patch(d, body({ answer_version: 1, removes: [c] }))
    expect(await last.json()).toEqual({ version: 2, completed: false, removed: 1, edited: 0 })
    expect((await rowOf('answers', answerId))!.completed_at).toBeNull()
    // 문장이 0개인 답변은 404가 아니라 빈 칸이다(정한 것 1)
    const empty = await answerOf(d)
    expect(empty).toMatchObject({ version: 2, completed: false, card_state: '시작 전' })
    expect(empty.slots.map((s) => s.sentences)).toEqual([[], [], [], []])
  })

  it('[I9] 다른 문항의 작성 완료는 풀리지 않는다', async () => {
    const { d, u, a, b, c, body } = await ready()
    const empty = await answer(u, Q2.code)
    await complete(empty)
    await patch(d, body({ removes: [a, b, c] }))
    expect((await rowOf('answers', empty))!.completed_at).toBe(T0 + 1000)
  })

  it('[I2] 문장을 빼면 그 문장의 되묻기 대화만 지워지고 거기서 온 초안은 남는다', async () => {
    const { d, u, a, body } = await ready()
    const probe = await probeOf(u, a)
    // 지워지면 안 되는 것: 다른 문항의 문장을 되묻는 대화
    const elsewhere = await realSentence(await answer(u, Q2.code), u, '다른 문항의 문장')
    const kept = await probeOf(u, elsewhere, Q2.code)
    expect((await patch(d, body({ removes: [a] }))).status).toBe(200)
    expect(await count('talks', 'id = ?', probe.talkId)).toBe(0)
    expect(await count('talk_messages', 'talk_id = ?', probe.talkId)).toBe(0)
    const left = await DB.prepare(`SELECT * FROM slot_drafts WHERE id = ?`).bind(probe.from).first()
    expect(left).toMatchObject({ source_message_id: null, source_fragment_no: null })
    expect(await count('talks', 'id = ?', kept.talkId)).toBe(1)
    expect(await count('talk_messages', 'talk_id = ?', kept.talkId)).toBe(1)
    expect(await count('slot_drafts', 'id = ? AND source_fragment_no = 1', kept.from)).toBe(1)
  })

  it('[I2] 다른 문장을 빼거나 그 문장을 고치면 되묻기 대화는 그대로다', async () => {
    const { d, u, a, b, body } = await ready()
    const { talkId } = await probeOf(u, a)
    const res = await patch(d, body({ edits: [{ sentence_id: a, text: '고침' }], removes: [b] }))
    expect(res.status).toBe(200)
    expect(await count('talks', 'id = ?', talkId)).toBe(1)
    expect(await count('talk_messages', 'talk_id = ?', talkId)).toBe(1)
  })

  it('[AC-44.14] answer_version이 다르면 409이고 아무것도 안 바뀐다', async () => {
    const { d, u, answerId, a, b, body } = await ready()
    await probeOf(u, a)
    await run(`UPDATE answers SET version = 5 WHERE id = ?`, answerId)
    const before = await dump(u)
    for (const answer_version of [4, 6]) {
      const edits = [{ sentence_id: b, text: '늦은 글' }]
      const res = await patch(d, body({ answer_version, edits, removes: [a] }))
      expect(await errorOf(res)).toMatchObject({ status: 409, code: 'ANSWER_STALE' })
      // 번호까지 틀려도 판을 먼저 본다(정한 것 3)
      const gone = await patch(d, body({ answer_version, removes: [uuid()] }))
      expect(await errorOf(gone)).toMatchObject({ status: 409, code: 'ANSWER_STALE' })
    }
    expect(await dump(u)).toBe(before)
  })

  it('[AC-44.14] 두 창이 동시에 고치면 하나만 되고 진 쪽의 글은 남지 않는다', async () => {
    const { d, a, b, c, body } = await ready()
    const results = await Promise.all([
      patch(d, body({ edits: [{ sentence_id: a, text: '창 하나' }], removes: [b] })),
      patch(d, body({ edits: [{ sentence_id: a, text: '창 둘' }], removes: [c] })),
    ])
    expect(results.map((r) => r.status).sort()).toEqual([200, 409])
    const firstWon = results[0].status === 200
    expect(await errorOf(results[firstWon ? 1 : 0])).toMatchObject({ code: 'ANSWER_STALE' })
    expect(await textsOf(d)).toEqual(
      firstWon ? ['창 하나', '다른 칸의 합성 문장'] : ['창 둘', '  두 번째, 그대로… "따옴표"도 😀'],
    )
    expect((await answerOf(d)).version).toBe(1)
  })

  it('[I6] 남의 문장·다른 문항의 문장을 섞으면 없는 번호와 똑같은 404이고 아무것도 안 바뀐다', async () => {
    const { d, u, a, b, body } = await ready()
    const other = await ready()
    await probeOf(other.u, other.a)
    const elsewhere = await realSentence(await answer(u, Q2.code), u, '다른 문항의 문장')
    const before = [await dump(u), await dump(other.u)]
    const missing = await errorOf(await patch(d, body({ removes: [a, uuid()] })))
    expect(missing).toMatchObject({ status: 404, code: 'NOT_FOUND' })
    for (const id of [other.a, elsewhere]) {
      const edits = [{ sentence_id: b, text: '고침' }]
      expect(await errorOf(await patch(d, body({ edits, removes: [id] })))).toEqual(missing)
      const sneaky = [...edits, { sentence_id: id, text: '남의 줄에 쓰기' }]
      expect(await errorOf(await patch(d, body({ edits: sneaky, removes: [a] })))).toEqual(missing)
    }
    // 답변이 없는 문항, 모르는 문항도 같다
    const fresh = await newStudent()
    for (const code of [Q.code, 'no_such_question', ''])
      expect(await errorOf(await patch(fresh, body({ removes: [a] }), code))).toEqual(missing)
    expect([await dump(u), await dump(other.u)]).toEqual(before)
  })

  it('[AC-44.9] 빈 요청과 겹친 번호는 422이고 이유를 말한다', async () => {
    const { d, u, a, b, body } = await ready()
    const before = await dump(u)
    const edit = { sentence_id: a, text: '고침' }
    for (const [change, rule] of [
      [body(), 'empty'],
      [body({ edits: [edit, edit] }), 'duplicate'],
      [body({ removes: [b, b] }), 'duplicate'],
      [body({ edits: [edit], removes: [a] }), 'duplicate'],
    ] as const)
      expect(await errorOf(await patch(d, change))).toMatchObject({
        status: 422,
        code: 'INVALID_INPUT',
        fields: [{ rule }],
      })
    expect(await dump(u)).toBe(before)
  })

  it('[AC-44.8] 빈 글·긴 글·모르는 칸은 422이고 그대로다', async () => {
    const { d, u, a, body } = await ready()
    const before = await dump(u)
    const editTo = (text: string) => body({ edits: [{ sentence_id: a, text }] })
    for (const [change, field, rule] of [
      [editTo(''), 'edits.0.text', 'invalid_format'],
      [editTo(' \n　'), 'edits.0.text', 'invalid_format'],
      [editTo('가'.repeat(1_001)), 'edits.0.text', 'too_big'],
      [body({ removes: ['not-a-uuid'] }), 'removes.0', 'invalid_format'],
      [body({ removes: Array.from({ length: 101 }, uuid) }), 'removes', 'too_big'],
      [{ ...editTo('고침'), user_id: u }, 'user_id', 'unrecognized_keys'],
      [{ ...editTo('고침'), observation_edits: [] }, 'observation_edits', 'unrecognized_keys'],
      [{ ...editTo('고침'), answer_version: null }, 'answer_version', 'invalid_type'],
    ] as const)
      expect(await errorOf(await patch(d, change))).toMatchObject({
        status: 422,
        fields: [{ field, rule }],
      })
    expect(await dump(u)).toBe(before)
    expect((await patch(d, editTo('가'.repeat(1_000)))).status).toBe(200)
  })

  it('[I1] 열쇠 확인값이 안 풀리면 고치기는 503이고 그대로지만 빼기는 된다', async () => {
    const { d, u, a, b, body } = await ready()
    const before = await dump(u)
    const wrongKey = { ...env, TEXT_KEY_V1: btoa('fake'.repeat(8)) }
    const edits = [{ sentence_id: a, text: '고침' }]
    const res = await patch(d, body({ edits, removes: [b] }), Q.code, wrongKey)
    expect(await errorOf(res)).toMatchObject({ status: 503, code: 'KEY_UNAVAILABLE' })
    expect(await dump(u)).toBe(before)
    expect((await patch(d, body({ removes: [b] }), Q.code, wrongKey)).status).toBe(200)
  })

  // 묶음의 문장마다 거기서 실패하게 만든다
  it.each([
    ['판 올리기', 'BEFORE UPDATE OF version ON answers'],
    ['고치기', 'BEFORE UPDATE ON answer_sentences'],
    ['빼기', 'BEFORE DELETE ON answer_sentences'],
    ['되묻기 대화 지우기', 'BEFORE DELETE ON talks'],
    ['완료 풀기', 'BEFORE UPDATE OF completed_at ON answers'],
    ['조각 번호 뒷정리', 'BEFORE UPDATE OF source_fragment_no ON slot_drafts'],
  ])('[AC-44.18] 묶음 중 하나가 실패하면 모두 그대로다 — %s', async (_, when) => {
    const { d, u, answerId, a, b, c, body } = await ready()
    await patch(d, body({ removes: [b] }))
    await probeOf(u, a)
    const other = await realSentence(answerId, u, '고칠 문장', { slot_key: S3 })
    const before = await dump(u)
    await run(`CREATE TRIGGER boom ${when} BEGIN SELECT RAISE(ABORT, 'boom'); END`)
    // 고치기와 "마지막 문장까지 빼기"는 한 요청에 함께 올 수 없어 둘로 나눈다
    const edits = [{ sentence_id: other, text: '고침' }]
    const change = when.includes('completed_at')
      ? body({ answer_version: 1, removes: [a, c, other] })
      : body({ answer_version: 1, edits, removes: [a, c] })
    expect(await errorOf(await patch(d, change))).toMatchObject({ status: 500, code: 'INTERNAL' })
    expect(await dump(u)).toBe(before)
    await run('DROP TRIGGER boom')
    expect((await patch(d, change)).status).toBe(200)
  })
})

describe('PUT /api/v2/question/answer/completion', () => {
  it('[AC-44.20] 학생이 완료를 켜고 끄며 문장과 판은 그대로다', async () => {
    const { d, u, answerId } = await ready()
    const sentences = await textsOf(d)
    const off = await put(d, false)
    expect(off.status).toBe(200)
    expect(await off.json()).toEqual({ completed: false, card_state: '저장됨' })
    expect((await rowOf('answers', answerId))!.completed_at).toBeNull()
    const on = await put(d, true)
    expect(await on.json()).toEqual({ completed: true, card_state: '클리어' })
    expect(await rowOf('answers', answerId)).toMatchObject({ version: 0 })
    expect((await rowOf('answers', answerId))!.completed_at).toBeGreaterThan(T0 + 1000)
    expect(await textsOf(d)).toEqual(sentences)
    expect(await count('answers', 'user_id = ?', u)).toBe(1)
  })

  it('[AC-44.21] 두 번 눌러도 결과가 같고 처음 완료한 시각을 둔다', async () => {
    const { d, u } = await ready()
    const before = await dump(u)
    expect(await (await put(d, true)).json()).toEqual({ completed: true, card_state: '클리어' })
    expect(await dump(u)).toBe(before)
    for (let i = 0; i < 2; i++)
      expect(await (await put(d, false)).json()).toEqual({ completed: false, card_state: '저장됨' })
  })

  it('[AC-44.21] 완료 뒤 고친 답변에 옛 창이 완료를 다시 눌러도 고쳐 씀 표시는 남는다', async () => {
    const { d, a, body } = await ready()
    await patch(d, body({ edits: [{ sentence_id: a, text: '고침' }] }))
    expect(await (await put(d, true)).json()).toEqual({
      completed: true,
      card_state: '클리어·고쳐 씀',
    })
  })

  it('[I9] 문장이 0개면 작성 완료를 켤 수 없다', async () => {
    const d = await newStudent()
    const empty = await answer(d.userId, Q.code)
    // 다른 문항의 문장은 세지 않는다
    await realSentence(await answer(d.userId, Q2.code), d.userId, '다른 문항의 문장')
    const before = await dump(d.userId)
    expect(await errorOf(await put(d, true))).toMatchObject({ status: 409, code: 'NO_SENTENCES' })
    expect((await rowOf('answers', empty))!.completed_at).toBeNull()
    expect(await dump(d.userId)).toBe(before)
    expect(await (await put(d, false)).json()).toMatchObject({ completed: false })
  })

  it('[I9] 마지막 문장 빼기와 완료 켜기가 겹쳐도 문장 없는 완료는 남지 않는다', async () => {
    for (let i = 0; i < 5; i++) {
      const { d, answerId, a, b, c, body } = await ready()
      await put(d, false)
      const act = [() => patch(d, body({ removes: [a, b, c] })), () => put(d, true)]
      await Promise.all((i % 2 ? act.reverse() : act).map((f) => f()))
      expect(await count('answer_sentences', 'answer_id = ?', answerId)).toBe(0)
      expect((await rowOf('answers', answerId))!.completed_at).toBeNull()
    }
  })

  it('[I6] 남의 답변·없는 답변의 완료는 똑같은 404이고 그대로다', async () => {
    const { u } = await ready()
    const other = await newStudent()
    const before = await dump(u)
    const theirs = await errorOf(await put(other, false))
    expect(theirs).toMatchObject({ status: 404, code: 'NOT_FOUND' })
    for (const code of [Q.code, Q2.code, 'no_such_question', ''])
      for (const completed of [true, false])
        expect(await errorOf(await put(other, completed, code))).toEqual(theirs)
    expect(await dump(u)).toBe(before)
  })

  it('[AC-44.22] completed가 참·거짓이 아니면 422이고 그대로다', async () => {
    const { d, u } = await ready()
    const before = await dump(u)
    for (const bad of ['false', 0, null, undefined])
      expect(await errorOf(await put(d, bad))).toMatchObject({ status: 422 })
    expect(await dump(u)).toBe(before)
  })
})

it('[AC-44.23] 로그인이 없으면 401이고, 쓰기는 위조 방지 값이 없으면 403이다', async () => {
  const { d, u, a, body } = await ready()
  const before = await dump(u)
  const writes = [
    ['PATCH', PATH, body({ removes: [a] })],
    ['PUT', `${PATH}/completion`, { completed: false }],
  ] as const
  const anonymous = await app.request(PATH, { headers: { 'x-question-code': Q.code } }, env)
  expect(await errorOf(anonymous)).toMatchObject({ status: 401, code: 'UNAUTHORIZED' })
  for (const [method, path, json] of writes) {
    const send = (headers: Record<string, string>) =>
      app.request(
        path,
        { method, headers: { ...headers, 'x-question-code': Q.code }, body: JSON.stringify(json) },
        env,
      )
    expect(await errorOf(await send(writeHeaders()))).toMatchObject({ code: 'UNAUTHORIZED' })
    const noCsrf = await send({ ...writeHeaders(), cookie: d.cookie })
    expect(await errorOf(noCsrf)).toMatchObject({ status: 403, code: 'FORBIDDEN' })
  }
  expect(await dump(u)).toBe(before)
})

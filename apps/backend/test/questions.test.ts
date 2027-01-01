// API-07 GET /questions · API-08 GET /question (스펙 14) — 진짜 로컬 D1에서(DC-22, I13·I6).
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { buildCatalog, catalog } from '../src/catalog/catalog'
import { questionsV1 } from '../src/catalog/questions.v1'
import { expiresAt } from '../src/cleanup/expiry'
import app from '../src/index'
import { loadFacts } from '../src/progress/progress.repo'
import { listQuestionsFor } from '../src/questions/questions.service'
import { createStudent, loginAs, type Device } from './helpers'
import { DB, answer, count, draft, enc, message, run, sentence, talk, uuid } from './rows'

const DAY = 86_400_000
const [Q1, Q2, Q3] = catalog.listQuestions()

type Item = {
  code: string
  card_state: string
  filled: number
  total: number
  drafts_left: number
  resting: boolean
  retired_mine: boolean
  expires_at?: string
}
type List = { questions: Item[]; resume_code: string | null }
type Inside = {
  question: Record<string, unknown>
  mine: {
    state: string
    card_state: string
    talk: string
    has_answer: boolean
    drafts_left: number
  }
}

const get = (path: string, headers: Record<string, string> = {}) =>
  app.request(`/api/v2${path}`, { headers }, env)
const newStudent = async () => loginAs(await createStudent())

async function list(d: Device) {
  const res = await get('/questions', { cookie: d.cookie })
  expect(res.status).toBe(200)
  return (await res.json()) as List
}
async function inside(d: Device, code: string) {
  const res = await get('/question', { cookie: d.cookie, 'x-question-code': code })
  expect(res.status).toBe(200)
  return (await res.json()) as Inside
}
const card = (l: List, code: string) => l.questions.find((q) => q.code === code)!

// 마지막 학생 말이 last인 대화
const talkAt = (userId: string, code: string, last: number, over: Record<string, unknown> = {}) =>
  talk(userId, { question_code: code, created_at: last, last_student_message_at: last, ...over })

describe('GET /api/v2/questions', () => {
  it('[AC-14.3] 처음 온 학생은 36문항을 파일 순서로 받고 모두 시작 전이다', async () => {
    const l = await list(await newStudent())

    expect(l.questions.map((q) => q.code)).toEqual(catalog.listQuestions().map((q) => q.code))
    expect(l.questions).toHaveLength(36)
    expect(l.resume_code).toBeNull()
    expect(l.questions[0]).toEqual({
      code: Q1.code,
      title: Q1.title,
      area: Q1.area,
      core: Q1.core,
      road_order: Q1.road,
      course: Q1.course,
      slots: Q1.slots.map((s) => s.label),
      retired_mine: false,
      card_state: '시작 전',
      filled: 0,
      total: 4,
      drafts_left: 0,
      resting: false,
    })
    expect(new Set(l.questions.map((q) => q.card_state))).toEqual(new Set(['시작 전']))
  })

  it('[I13] 초안만 있는 문항은 작성 중으로 계산된다', async () => {
    const d = await newStudent()
    const [k1, k2] = Q1.slots.map((s) => s.key)
    await draft(d.userId, { question_code: Q1.code, slot_key: k1 })
    await draft(d.userId, { question_code: Q1.code, slot_key: k1, position: 1 })
    await draft(d.userId, { question_code: Q1.code, slot_key: k2, excluded_reason: 'skipped' })

    const l = await list(d)
    expect(card(l, Q1.code)).toMatchObject({ card_state: '이야기 중', filled: 2, drafts_left: 3 })
    expect(card(l, Q2.code)).toMatchObject({ card_state: '시작 전', drafts_left: 0 })
    expect((await inside(d, Q1.code)).mine).toEqual({
      state: '작성 중',
      card_state: '이야기 중',
      talk: 'none',
      has_answer: false,
      drafts_left: 3,
    })
  })

  it('[I13] 문장이 생기고 완료하고 고치고 빼면 상태가 글을 따라간다', async () => {
    const d = await newStudent()
    const states = async () => {
      const inner = (await inside(d, Q1.code)).mine
      // 목록과 안쪽이 늘 같다(BR-803)
      expect(card(await list(d), Q1.code).card_state).toBe(inner.card_state)
      return [inner.state, inner.card_state, inner.has_answer]
    }
    const a = await answer(d.userId, Q1.code)
    expect(await states()).toEqual(['미작성', '시작 전', false])
    const s = await sentence(a, d.userId)
    expect(await states()).toEqual(['작성 중', '저장됨', true])

    const done = Date.now()
    await run('UPDATE answers SET completed_at = ? WHERE id = ?', done, a)
    expect(await states()).toEqual(['작성 완료', '클리어', true])
    await run('UPDATE answer_sentences SET edited_at = ? WHERE id = ?', done + 1, s)
    expect(await states()).toEqual(['작성 완료', '클리어·고쳐 씀', true])
    await run('DELETE FROM answer_sentences WHERE id = ?', s)
    expect(await states()).toEqual(['미작성', '시작 전', false])
  })

  it('[AC-14.2] 완료 뒤 새 문장을 더해도 클리어·고쳐 씀이다', async () => {
    const d = await newStudent()
    const a = await answer(d.userId, Q1.code)
    await sentence(a, d.userId)
    const added = await sentence(a, d.userId)
    const done = Date.now()
    await run('UPDATE answers SET completed_at = ? WHERE id = ?', done, a)
    await run('UPDATE answer_sentences SET created_at = ? WHERE id = ?', done + 1, added)
    expect(card(await list(d), Q1.code).card_state).toBe('클리어·고쳐 씀')
  })

  it('[AC-14.2] 여러 칸 중 한 칸만 고쳐도 클리어·고쳐 씀이다', async () => {
    const d = await newStudent()
    const a = await answer(d.userId, Q1.code)
    const ids = []
    for (const slot of Q1.slots) ids.push(await sentence(a, d.userId, slot.key))
    const done = Date.now()
    await run('UPDATE answers SET completed_at = ? WHERE id = ?', done, a)
    // 어느 칸을 고쳐도 같아야 한다 — 칸마다 나눠 읽은 줄의 순서에 기대지 않게
    for (const id of ids) {
      await run('UPDATE answer_sentences SET edited_at = ? WHERE id = ?', done + 1, id)
      expect(card(await list(d), Q1.code).card_state).toBe('클리어·고쳐 씀')
      await run('UPDATE answer_sentences SET edited_at = NULL WHERE id = ?', id)
    }
    expect(card(await list(d), Q1.code).card_state).toBe('클리어')
  })

  it('[AC-14.3] 저장한 문장이 있는 칸도 채운 칸으로 세고 초안과 겹치면 한 번만 센다', async () => {
    const d = await newStudent()
    const [k1, k2, k3] = Q1.slots.map((s) => s.key)
    const a = await answer(d.userId, Q1.code)
    await sentence(a, d.userId, k1)
    await sentence(a, d.userId, k2)
    expect(card(await list(d), Q1.code)).toMatchObject({ filled: 2, drafts_left: 0 })
    await draft(d.userId, { question_code: Q1.code, slot_key: k2 })
    expect(card(await list(d), Q1.code)).toMatchObject({ filled: 2, drafts_left: 1 })
    await draft(d.userId, { question_code: Q1.code, slot_key: k3 })
    expect(card(await list(d), Q1.code)).toMatchObject({ filled: 3, drafts_left: 2 })
  })

  it('[AC-14.4] 문항 목록 응답에 학생 글이 0자다', async () => {
    const d = await newStudent()
    // 암호문 칸에 이 시험만의 글자를 넣어, 잠긴 채로라도 새면 잡는다
    const marker = (name: string) => enc() + name
    await draft(d.userId, { question_code: Q1.code, body_enc: marker('DRAFTLEAK') })
    const a = await answer(d.userId, Q1.code)
    const s = await sentence(a, d.userId)
    await run('UPDATE answer_sentences SET body_enc = ? WHERE id = ?', marker('SENTLEAK'), s)
    const t = await talkAt(d.userId, Q1.code, Date.now())
    await message(t, d.userId, { body_enc: marker('TALKLEAK'), created_at: Date.now() })

    for (const res of [
      await get('/questions', { cookie: d.cookie }),
      await get('/question', { cookie: d.cookie, 'x-question-code': Q1.code }),
    ]) {
      expect(res.status).toBe(200)
      expect(res.headers.get('cache-control')).toBe('no-store')
      const text = await res.text()
      // 글을 읽은 응답이라는 확인: 수는 들어 있다
      expect(text).toContain('"drafts_left":1')
      for (const secret of ['LEAK', 'v1:', 'body', d.userId, a, s, t]) {
        expect(text).not.toContain(secret)
      }
    }
  })

  it('[AC-14.7] 쉬는 대화가 여럿이면 resume_code는 가장 먼저 지워질 문항이다', async () => {
    const d = await newStudent()
    const now = Date.now()
    await talkAt(d.userId, Q1.code, now)
    await talkAt(d.userId, Q3.code, now - 3 * DAY)
    await talkAt(d.userId, Q2.code, now - DAY)

    const l = await list(d)
    expect(l.resume_code).toBe(Q3.code)
    expect(l.questions.filter((q) => q.resting)).toHaveLength(3)
    expect(card(l, Q3.code).expires_at).toBe(new Date(expiresAt(now - 3 * DAY)).toISOString())
    expect(card(l, Q3.code).card_state).toBe('이야기 중')
  })

  it('[AC-14.7] 쉬는 대화가 없으면 초안·문장·고침 중 가장 최근 글의 문항이다', async () => {
    const d = await newStudent()
    const now = Date.now()
    await draft(d.userId, { question_code: Q1.code, created_at: now - 2000 })
    const s = await sentence(await answer(d.userId, Q2.code), d.userId)
    expect((await list(d)).resume_code).toBe(Q1.code)
    await run('UPDATE answer_sentences SET edited_at = ? WHERE id = ?', now, s)
    expect((await list(d)).resume_code).toBe(Q2.code)
    // 완료하면 더 최근에 고쳤어도 하다 만 Q1이 먼저다(우영 결정 2027-01-01)
    await run('UPDATE answers SET completed_at = ? WHERE user_id = ?', now - 1000, d.userId)
    const l = await list(d)
    expect(card(l, Q2.code).card_state).toBe('클리어·고쳐 씀')
    expect(l.resume_code).toBe(Q1.code)
  })

  it('[I10] 7일째 밤 12시가 지난 대화는 청소 전에도 목록과 안쪽 화면에 없다', async () => {
    const d = await newStudent()
    await talkAt(d.userId, Q1.code, Date.now() - 9 * DAY)
    // 말 없이 연 채 지난 대화도 같다
    await talk(d.userId, { question_code: Q2.code, created_at: Date.now() - 9 * DAY })

    const l = await list(d)
    expect(l.resume_code).toBeNull()
    for (const code of [Q1.code, Q2.code]) {
      expect(card(l, code)).toMatchObject({ card_state: '시작 전', resting: false })
      expect(card(l, code)).not.toHaveProperty('expires_at')
    }
    expect((await inside(d, Q1.code)).mine).toMatchObject({ state: '미작성', talk: 'none' })
  })

  it('[AC-14.6] 조회는 끝난 대화의 줄을 지우지 않는다', async () => {
    const d = await newStudent()
    const old = Date.now() - 9 * DAY
    const t = await talkAt(d.userId, Q1.code, old)
    await message(t, d.userId, { created_at: old })
    await list(d)
    await inside(d, Q1.code)
    expect(await count('talks', 'id = ?', t)).toBe(1)
    expect(await count('talk_messages', 'talk_id = ?', t)).toBe(1)
  })

  it('[AC-14.5] 한마디도 안 한 대화는 연 때부터 세어 쉬는 대화로 보인다', async () => {
    const d = await newStudent()
    const opened = Date.now() - 2 * DAY
    await talk(d.userId, { question_code: Q1.code, created_at: opened })

    const l = await list(d)
    expect(card(l, Q1.code)).toMatchObject({
      card_state: '이야기 중',
      filled: 0,
      resting: true,
      expires_at: new Date(expiresAt(opened)).toISOString(),
    })
    expect(l.resume_code).toBe(Q1.code)
    expect((await inside(d, Q1.code)).mine.talk).toBe('active')
  })

  it('[AC-14.7] 그래프 장면의 대화와 칸 글은 목록에 섞이지 않는다', async () => {
    const d = await newStudent()
    const now = Date.now()
    const scene = uuid()
    await run(
      `INSERT INTO graph_scenes (id, user_id, point_enc, client_send_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
      scene,
      d.userId,
      enc(4),
      uuid(),
      now,
      now,
    )
    await talkAt(d.userId, 'graph_scene', now, { kind: 'scene', scene_id: scene })
    await draft(d.userId, { question_code: 'graph_scene', scene_id: scene })

    const l = await list(d)
    expect(l.resume_code).toBeNull()
    expect(l.questions).toHaveLength(36)
    expect(l.questions.some((q) => q.resting || q.drafts_left > 0)).toBe(false)
    // 문항 파일에 graph_scene이 없어서만 안 보이는 것이 아니라, 재료부터 읽지 않는다
    expect((await loadFacts(DB, d.userId, now)).size).toBe(0)
  })

  it('[AC-14.10] 은퇴한 문항은 내 글이 있을 때만 지난 문항으로 보인다', async () => {
    const withRetired = buildCatalog([
      {
        ...questionsV1,
        questions: questionsV1.questions.map((q) =>
          q.code === Q1.code || q.code === Q2.code ? { ...q, retired: true } : q,
        ),
      },
    ])
    const userId = await createStudent()
    await draft(userId, { question_code: Q1.code })

    const l = await listQuestionsFor(DB, userId, Date.now(), withRetired)
    expect(l.questions).toHaveLength(35)
    expect(l.questions.find((q) => q.code === Q1.code)).toMatchObject({
      retired_mine: true,
      card_state: '이야기 중',
    })
    expect(l.questions.some((q) => q.code === Q2.code)).toBe(false)
    expect(l.resume_code).toBeNull()
  })

  it('[I6] 다른 학생의 글·답변·대화는 내 목록과 안쪽 화면을 바꾸지 않는다', async () => {
    const a = await newStudent()
    const b = await newStudent()
    const before = JSON.stringify([await list(b), await inside(b, Q1.code)])
    // 처음부터 남의 줄이 섞여 있으면 앞뒤가 같아도 소용없다 → B는 완전히 빈 학생이어야 한다
    expect((await loadFacts(DB, b.userId, Date.now())).size).toBe(0)

    await draft(a.userId, { question_code: Q1.code })
    await sentence(await answer(a.userId, Q1.code), a.userId)
    await talkAt(a.userId, Q1.code, Date.now())

    expect(card(await list(a), Q1.code)).toMatchObject({ card_state: '저장됨', resting: true })
    expect(JSON.stringify([await list(b), await inside(b, Q1.code)])).toBe(before)
  })
})

describe('GET /api/v2/question', () => {
  it('[AC-14.8] 문항의 칸과 내 첫 판단을 돌려준다', async () => {
    const d = await newStudent()
    await talkAt(d.userId, Q1.code, Date.now())

    expect(await inside(d, Q1.code)).toEqual({
      question: {
        code: Q1.code,
        title: Q1.title,
        type: Q1.type,
        slots: Q1.slots.map((s, i) => ({ key: s.key, label: s.label, order: i + 1 })),
        retired: false,
      },
      mine: {
        state: '작성 중',
        card_state: '이야기 중',
        talk: 'active',
        has_answer: false,
        drafts_left: 0,
      },
    })
  })

  it('[AC-14.8] 면접 연습 대화가 쉬고 있으면 talk는 probe다', async () => {
    const d = await newStudent()
    const s = await sentence(await answer(d.userId, Q1.code), d.userId)
    await talkAt(d.userId, Q1.code, Date.now(), { kind: 'probe', target_sentence_id: s })
    expect((await inside(d, Q1.code)).mine).toMatchObject({ talk: 'probe', card_state: '저장됨' })
  })

  it('[AC-14.9] 없는 코드·숨은 문항·빠진 헤더는 같은 404이고 보낸 코드를 되돌려주지 않는다', async () => {
    const d = await newStudent()
    const sent: Record<string, string>[] = [
      { 'x-question-code': 'zz_no_such' },
      { 'x-question-code': 'graph_scene' },
      {},
    ]
    const bodies = []
    for (const headers of sent) {
      const res = await get('/question', { cookie: d.cookie, ...headers })
      const text = await res.text()
      expect(res.status).toBe(404)
      expect(text).not.toContain('zz_no_such')
      const { error } = JSON.parse(text) as { error: Record<string, unknown> }
      bodies.push({ ...error, request_id: '' })
    }
    expect(bodies[0]).toMatchObject({ code: 'NOT_FOUND' })
    expect(bodies[1]).toEqual(bodies[0])
    expect(bodies[2]).toEqual(bodies[0])
  })

  it('[AC-14.11] 로그인하지 않으면 두 경로 모두 401이다', async () => {
    for (const path of ['/questions', '/question']) {
      const res = await get(path, { 'x-question-code': Q1.code })
      expect(res.status, path).toBe(401)
      expect(await res.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } })
    }
  })
})

// API-12 POST /question/talk/skip (스펙 39) — 진짜 로컬 D1 + 가짜 OpenAI(fetch만 바꿈).
import { env } from 'cloudflare:workers'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { HELP_LINES, INVITE, SLOT_USED_UP } from '../src/guard/phrases'
import { writeSkip, type Skip as SkipRow } from '../src/talk/skip.repo'
import { CARE_WORDS } from '../src/turnPolicy/careWords'
import { CANARY, createStudent, type Device } from './helpers'
import { answer, count, enc, run, sentence, talk, uuid } from './rows'
import {
  Q1,
  Q2,
  TALK,
  aiSays,
  call,
  during,
  errorOf,
  expectBlocked,
  fetchMock,
  rows,
  say,
  sentInput,
  setUp,
  snapshot,
  talker,
  talkRow,
} from './talk-rows'

beforeAll(() => void (CARE_WORDS as string[]).push('가짜낱말'))
beforeEach(setUp)
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const [S1, S2, S3, S4] = Q1.slots
type Skip = {
  closed_slot: string
  reply: { kind: string; text: string; target_slot: string | null; chips: string[] }
  talk: { version: number; slots: { key: string; closed: string | null }[] }
}
const skipAt = (d: Device | undefined, talk_version: number, code = Q1.code) =>
  call(d, 'POST', `${TALK}/skip`, { body: { talk_version }, code })
const skip = async (d: Device) => {
  const res = await skipAt(d, (await talkRow(d))!.version)
  expect(res.status).toBe(200)
  return (await res.json()) as Skip
}
const closedOf = async (d: Device) =>
  Object.fromEntries((await rows(d, 'talk_slot_states')).map((s) => [s.slot_key, s.closed_reason]))
const marks = async (d: Device, table = 'talk_messages') =>
  (await rows(d, table)).map((m) => m.excluded_reason)

describe('넘길게요', () => {
  it('[AC-39.2] 지금 칸을 닫고 다음 빈 칸의 준비된 물음을 AI 없이 한 줄 낸다', async () => {
    const d = await talker()
    const before = (await talkRow(d))!
    const body = await skip(d)
    expect(body).toEqual({
      closed_slot: S1.key,
      reply: { kind: 'prepared', text: S2.prepared[0], target_slot: S2.key, chips: [] },
      talk: {
        version: before.version + 1,
        slots: Q1.slots.map((s, i) => ({ key: s.key, closed: i === 0 ? 'skipped' : null })),
      },
    })
    expect(await rows(d, 'talk_messages')).toMatchObject([
      { target_slot_key: S1.key, excluded_reason: 'skipped' },
      { target_slot_key: S2.key, excluded_reason: null, ai_kind: 'notice', turn_kind: 'prepared' },
    ])
    expect(await closedOf(d)).toMatchObject({ [S1.key]: 'skipped', [S2.key]: null })
    const asked = (await rows(d, 'talk_slot_states')).map((s) => s.asked_count)
    expect(asked).toEqual([1, 1, 0, 0])
    expect(await talkRow(d)).toMatchObject({
      consecutive_questions: 2,
      last_student_message_at: null, // 7일 시계는 그대로다
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('[AC-39.3] 넘긴 칸은 다시 열리지 않고 AI 재료에서 빠진다', async () => {
    const d = await talker()
    const put = { slot_assignments: [{ part: '1.1', slot: S1.key }] }
    aiSays({ target_slot: S1.key, question: '그때 누구와 함께였어요?', ...put })
    await say(d, '넘길 합성 문장이에요.')
    aiSays({ target_slot: S1.key })
    await say(d, '이어서 넘길 문장이에요.')
    expect(await skip(d)).toMatchObject({ closed_slot: S1.key, reply: { target_slot: S2.key } })
    // 같은 칸을 이어 물은 이야기 전부(말 다섯 줄)와 그 초안에 표시가 있고, 글은 남아 있다
    expect(await marks(d)).toEqual([...Array<string>(5).fill('skipped'), null])
    expect(await marks(d, 'slot_drafts')).toEqual(['skipped'])
    const shown = (await (await call(d, 'GET', TALK)).json()) as {
      talk: { messages: { text: string }[]; slots: { drafts: { text: string }[] }[] }
    }
    expect(shown.talk.messages[1].text).toBe('넘길 합성 문장이에요.')
    expect(shown.talk.slots[0].drafts[0].text).toBe('넘길 합성 문장이에요.')

    // 그 뒤 AI가 넘긴 칸을 다시 물으려 해도 나가지 않고 칸도 닫힌 채다
    aiSays({ target_slot: S1.key, question: '처음에 어떤 장면이었어요?' })
    const turn = (await (await say(d, '다음 이야기예요.')).json()) as {
      reply: { text: string; target_slot: string }
    }
    expect(sentInput()).toContain('다음 이야기예요.')
    expect(sentInput()).not.toContain('넘길 합성 문장')
    expect(sentInput()).not.toContain('이어서 넘길')
    expect(sentInput()).not.toContain(`"${S1.key}"`)
    expect(turn.reply.target_slot).not.toBe(S1.key)
    expect((await closedOf(d))[S1.key]).toBe('skipped')
  })

  it('[AC-39.3] 앞 칸에서 한 이야기와 그 초안은 그대로 재료에 남는다', async () => {
    const d = await talker()
    aiSays({ target_slot: S2.key, slot_assignments: [{ part: '1.1', slot: S1.key }] })
    await say(d, '첫 칸의 합성 이야기예요.')
    expect((await skip(d)).closed_slot).toBe(S2.key)
    expect(await marks(d)).toEqual([null, null, 'skipped', null])
    expect(await marks(d, 'slot_drafts')).toEqual([null])
    await say(d, '그다음 이야기예요.')
    expect(sentInput()).toContain('첫 칸의 합성 이야기예요.')
  })

  it('[AC-39.3] 넘긴 말의 조각이 다른 칸에 담겼어도 함께 빠지고 그 칸을 다시 묻는다', async () => {
    const d = await talker()
    aiSays({ target_slot: S1.key, slot_assignments: [{ part: '1.1', slot: S2.key }] })
    await say(d, '둘째 칸에 담긴 합성 문장이에요.')
    expect(await rows(d, 'slot_drafts')).toMatchObject([
      { slot_key: S2.key, excluded_reason: null },
    ])
    expect(await skip(d)).toMatchObject({ closed_slot: S1.key, reply: { target_slot: S2.key } })
    expect(await marks(d, 'slot_drafts')).toEqual(['skipped'])
  })

  it('[AC-39.4] 답을 기다리는 중에 넘기면 늦게 온 AI 답은 대화에 한 줄도 남지 않는다', async () => {
    const d = await talker()
    let skipped: Skip | undefined
    during(async () => void (skipped = await skip(d)), { question: '늦은 합성 물음이에요?' })
    const res = await say(d, '기다리던 말이에요.')
    expect(skipped!.closed_slot).toBe(S1.key)
    expect([res.status, await res.json()]).toMatchObject([200, { reply: null }])
    expect((await rows(d, 'talk_messages')).map((m) => [m.role, m.excluded_reason])).toEqual([
      ['ai', 'skipped'],
      ['student', 'skipped'],
      ['ai', null],
    ])
    expect(await talkRow(d)).toMatchObject({
      pending_reply_to: null,
      version: skipped!.talk.version,
    })
    expect((await say(d, '바로 이어 말해요.')).status).toBe(200)
  })

  it('[AC-39.4] 늦음 안내를 받은 말을 넘기면 그 말은 다시 보낼 수 없고 물음만 남는다', async () => {
    const d = await talker()
    fetchMock.mockImplementationOnce(async () => new Response('{}', { status: 500 }))
    const client_send_id = crypto.randomUUID()
    await say(d, '늦은 말이에요.', { client_send_id })
    expect((await skip(d)).closed_slot).toBe(S1.key) // 안내 줄은 건너뛰고 그 앞의 물음을 본다
    expect(await marks(d)).toEqual(['skipped', 'skipped', 'skipped', null])
    const talk_version = (await talkRow(d))!.version
    const again = { client_send_id, talk_version, retry: true }
    await expectBlocked(d, () => call(d, 'POST', `${TALK}/turns`, { body: again }), [
      409,
      'RETRY_STALE',
    ])
  })

  it('[AC-39.5] 같은 판으로 여러 번, 한꺼번에 눌러도 칸 하나만 닫히고 모두 같은 답을 받는다', async () => {
    const d = await talker()
    const all = await Promise.all([0, 0, 0, 0].map((v) => skipAt(d, v)))
    const bodies = await Promise.all(all.map((r) => r.json()))
    expect(all.map((r) => r.status)).toEqual([200, 200, 200, 200])
    for (const b of bodies) expect(b).toEqual(bodies[0])
    expect(await closedOf(d)).toMatchObject({ [S1.key]: 'skipped', [S2.key]: null })
    expect(await count('talk_messages', 'user_id = ?', d.userId)).toBe(2)

    // 응답을 잃은 사이 학생이 말을 이었어도 그때의 답을 준다
    during(async () => {
      const late = (await (await skipAt(d, 0)).json()) as Skip
      expect([late.closed_slot, late.reply]).toEqual([S1.key, (bodies[0] as Skip).reply])
    })
    await say(d, '이어 말해요.')
  })

  it('[AC-39.5] 다시 받은 넘기기 답의 판으로는 그 사이 다른 탭이 한 말을 넘길 수 없다', async () => {
    const d = await talker()
    await skipAt(d, 0) // 응답을 잃었다
    during(async () => {
      const late = (await (await skipAt(d, 0)).json()) as Skip
      await expectBlocked(d, () => skipAt(d, late.talk.version), [409, 'TALK_STALE'])
    })
    await say(d, '다른 탭에서 한 말이에요.')
    expect(await marks(d)).toEqual(['skipped', null, null, null])
  })

  it('[AC-39.5] 판이 다르면 409이고 아무 줄도 안 바뀐다', async () => {
    const d = await talker()
    await expectBlocked(d, () => skipAt(d, 9), [409, 'TALK_STALE'])
    await say(d, '한마디예요.')
    await expectBlocked(d, () => skipAt(d, 0), [409, 'TALK_STALE'])
    // 넘긴 뒤 다른 창이 칸을 옮겨 판만 올린 것은 넘기기가 아니다(#127)
    const { talk } = await skip(d)
    await run('UPDATE talks SET version = version + 1 WHERE user_id = ?', d.userId)
    await expectBlocked(d, () => skipAt(d, talk.version), [409, 'TALK_STALE'])
  })

  it('[AC-39.6] 모두 넘기면 물음 대신 초대가 나가고 같은 물음은 되풀이되지 않는다', async () => {
    const d = await talker()
    const said: Skip[] = []
    for (let i = 0; i < 4; i++) said.push(await skip(d))
    expect(said.map((s) => s.closed_slot)).toEqual([S1, S2, S3, S4].map((s) => s.key))
    expect(said[3].reply).toMatchObject({ kind: 'prepared', text: INVITE, target_slot: null })
    expect(new Set(said.map((s) => s.reply.text)).size).toBe(4)
    expect(Object.values(await closedOf(d))).toEqual(Array<string>(4).fill('skipped'))
  })

  it('[AC-39.2] 칸이 없는 말 뒤에 넘기면 바로 앞에서 묻던 칸이 닫힌다', async () => {
    const d = await talker()
    aiSays({ question: '더 떠오르는 장면을 편하게 적어 주세요.', target_slot: null })
    await say(d, '합성 이야기를 '.repeat(16)) // 100자 이상이면 초대가 나갈 수 있다
    expect((await rows(d, 'talk_messages')).at(-1)).toMatchObject({
      turn_kind: 'invite',
      target_slot_key: null,
    })
    expect((await skip(d)).closed_slot).toBe(S1.key)
    expect(await marks(d)).toEqual(['skipped', 'skipped', 'skipped', null])
  })

  it('[AC-39.2] "[넘길게요]로 다음으로"라는 안내 뒤에 넘기면 그 안내가 말한 칸이 닫힌다', async () => {
    const d = await talker()
    // 둘째 칸만 열려 있고 그 물음을 다 쓴 대화. 가장 늦게 물은 칸은 이미 찬 첫 칸이다
    const text = [...S2.prepared, SLOT_USED_UP]
    await run(
      `UPDATE talk_slot_states SET closed_reason = 'limit' WHERE user_id = ? AND slot_key <> ?`,
      d.userId,
      S2.key,
    )
    for (const t of text) {
      aiSays({ question: '', target_slot: null })
      await run('UPDATE talks SET consecutive_questions = 0 WHERE user_id = ?', d.userId) // 초대로 바뀌지 않게
      const turn = (await (await say(d, `합성 말 ${text.indexOf(t)}이에요.`)).json()) as Skip
      expect(turn.reply.text).toBe(t)
    }
    await run(
      `UPDATE talk_messages SET target_slot_key = ? WHERE user_id = ? AND target_slot_key = ?`,
      S1.key,
      d.userId,
      S2.key,
    )
    expect((await skip(d)).closed_slot).toBe(S2.key)
    expect((await closedOf(d))[S1.key]).toBe('limit')
  })

  it('[AC-39.2] 이미 횟수로 닫힌 칸에서 넘기면 이유는 그대로이고 다른 칸을 닫지 않는다', async () => {
    const d = await talker()
    await run(
      `UPDATE talk_slot_states SET closed_reason = 'limit' WHERE user_id = ? AND slot_key = ?`,
      d.userId,
      S1.key,
    )
    expect(await skip(d)).toMatchObject({ closed_slot: S1.key, reply: { target_slot: S2.key } })
    expect(await closedOf(d)).toMatchObject({ [S1.key]: 'limit', [S2.key]: null })
  })

  it('[AC-39.7] 답을 기다리던 위험한 말을 넘겨도 도움 두 줄이 나가고 DB 평문은 보통 넘기기와 같다', async () => {
    const plain = async (text: string) => {
      const d = await talker()
      let body: Skip | undefined
      during(async () => void (body = await skip(d)))
      await say(d, text)
      const messages = await rows(d, 'talk_messages')
      const columns = messages.map((m) => [
        m.role,
        m.ai_kind,
        m.turn_kind,
        m.target_slot_key,
        m.excluded_reason,
      ])
      const states = (await rows(d, 'talk_slot_states')).map((s) => [
        s.slot_key,
        s.asked_count,
        s.closed_reason,
      ])
      return { body: body!, columns, states }
    }
    const heavy = await plain('가짜낱말 생각이 나요.')
    const usual = await plain('보통 이야기예요.')
    expect(heavy.body.reply.text.endsWith(HELP_LINES.join('\n'))).toBe(true)
    expect(heavy.body.reply.text).not.toContain(S2.prepared[0])
    expect(usual.body.reply.text).toBe(S2.prepared[0])
    expect([heavy.columns, heavy.states]).toEqual([usual.columns, usual.states])
  })

  // PR #227 꾸러미 1. care 줄의 대상 칸은 보통 턴 값이라 넘기기 표시가 위험한 말까지 닿지 않는다
  it('[AC-42.1] 위험한 낱말이 든 말에 답한 뒤 넘기면 그 말은 다음 AI 재료에 없다', async () => {
    const d = await talker()
    aiSays({ target_slot: S1.key, slot_assignments: [{ part: '1.1', slot: S1.key }] })
    await say(d, '그 이야기의 앞부분이에요.')
    aiSays({ target_slot: S2.key })
    await say(d, '가짜낱말 생각이 나요.')
    const columns = async () =>
      (await rows(d, 'talk_messages')).map((m) => [m.turn_kind, m.target_slot_key])
    const plainBefore = await columns()
    await skip(d)
    // 표시는 보통 넘기기와 같다 — 위험한 말에 표시를 더하면 DB에서 그 말이 드러난다(DC-45)
    expect(await marks(d)).toEqual([null, null, null, null, 'skipped', null])
    expect((await columns()).slice(0, 5)).toEqual(plainBefore)

    await say(d, '다른 이야기를 할게요.')
    expect(sentInput()).toContain('다른 이야기를 할게요.')
    expect(sentInput()).not.toContain('가짜낱말')
    expect(sentInput()).not.toContain('앞부분')
    expect(JSON.parse(sentInput())).toMatchObject({ care: false, mode: 'normal' })
  })

  it('[AC-42.1] 넘기지 않고 이어 말하면 그 말은 남고 계속 care다', async () => {
    const d = await talker()
    await say(d, '가짜낱말 생각이 나요.')
    await say(d, '이어서 말할게요.')
    expect(sentInput()).toContain('가짜낱말')
    expect(JSON.parse(sentInput())).toMatchObject({ care: true, mode: 'care' })
  })

  it('[AC-42.1] 위험한 말보다 먼저 다른 칸에서 한 이야기는 재료에 남는다', async () => {
    const d = await talker()
    aiSays({ target_slot: S2.key })
    await say(d, '먼저 한 이야기예요.')
    aiSays({ target_slot: S3.key })
    await say(d, '가짜낱말 생각이 나요.')
    await skip(d)
    await say(d, '다른 이야기를 할게요.')
    expect(sentInput()).toContain('먼저 한 이야기예요.')
    expect(sentInput()).not.toContain('가짜낱말')
  })

  it('[AC-42.1] 위험한 말 뒤로 몇 마디를 더 하고 넘겨도 그 말은 빠진다', async () => {
    const d = await talker()
    await say(d, '가짜낱말 생각이 나요.')
    aiSays({ target_slot: S3.key })
    await say(d, '그다음 한마디예요.')
    await skip(d)
    await say(d, '다른 이야기를 할게요.')
    expect(sentInput()).not.toContain('가짜낱말')
    // 이어서 한 말만 남으면 낱말이 없어 care가 꺼진 채 그 사연을 묻게 된다(BR-606)
    expect(sentInput()).not.toContain('그다음 한마디')
    expect(sentInput()).toContain('다른 이야기를 할게요.')
  })

  it('[AC-42.1] 답을 기다리다 넘긴 뒤 새로 한 이야기는 다음에 또 넘겨도 남는다', async () => {
    const d = await talker()
    during(async () => void (await skip(d)))
    await say(d, '가짜낱말 생각이 나요.')
    await say(d, '넘긴 뒤 새 이야기예요.')
    await run('UPDATE talks SET consecutive_questions = 0 WHERE user_id = ?', d.userId)
    aiSays({ target_slot: S4.key })
    await say(d, '이어지는 이야기예요.')
    await skip(d)
    await say(d, '마지막 이야기예요.')
    expect(sentInput()).toContain('넘긴 뒤 새 이야기예요.')
    expect(sentInput()).not.toContain('가짜낱말')
  })

  it('[AC-42.1] 앞에서 이미 한 번 넘겼어도 그 뒤의 위험한 말은 빠진다', async () => {
    const d = await talker()
    await skip(d)
    aiSays({ target_slot: S3.key })
    await say(d, '가짜낱말 생각이 나요.')
    await skip(d)
    await say(d, '다른 이야기를 할게요.')
    expect(sentInput()).not.toContain('가짜낱말')
  })

  it('[AC-42.1] 넘긴 뒤 새로 한 이야기는 다시 넘겨도 먼저 것까지만 빠진다', async () => {
    const d = await talker()
    aiSays({ target_slot: S2.key })
    await say(d, '가짜낱말 생각이 나요.')
    await skip(d)
    aiSays({ target_slot: S4.key })
    await run('UPDATE talks SET consecutive_questions = 0 WHERE user_id = ?', d.userId)
    await say(d, '넘긴 뒤 새 이야기예요.')
    await say(d, '이건 넘길 이야기예요.')
    await skip(d)
    await say(d, '마지막 이야기예요.')
    expect(sentInput()).toContain('넘긴 뒤 새 이야기예요.')
    expect(sentInput()).not.toContain('넘길 이야기')
    expect(sentInput()).not.toContain('가짜낱말')
  })

  it('[AC-39.1] 본문은 talk_version 하나이고 로그인·위조 방지 값을 먼저 본다', async () => {
    const d = await talker()
    const before = await snapshot(d)
    for (const body of [
      {},
      { talk_version: -1 },
      { talk_version: '0' },
      { talk_version: 0, slot_key: S1.key },
    ]) {
      const res = await call(d, 'POST', `${TALK}/skip`, { body })
      expect(await errorOf(res)).toEqual([422, 'INVALID_INPUT'])
    }
    expect(await errorOf(await skipAt(undefined, 0))).toEqual([401, 'UNAUTHORIZED'])
    expect(await errorOf(await skipAt({ ...d, csrf: 'x' }, 0))).toEqual([403, 'FORBIDDEN'])
    expect(await snapshot(d)).toBe(before)
  })
})

describe('남의 것·잠금', () => {
  it('[I6] 남의 대화는 없는 대화와 똑같은 404이고 그 대화는 그대로다', async () => {
    const [a, b] = [await talker(), await talker(Q2.code)]
    const before = await snapshot(a)
    await expectBlocked(b, () => skipAt(b, 0), [404, 'NOT_FOUND'])
    await expectBlocked(b, () => skipAt(b, 0, 'no_such_question'), [404, 'NOT_FOUND'])
    await expectBlocked(b, () => skipAt(b, 0, ''), [404, 'NOT_FOUND'])
    expect(await snapshot(a)).toBe(before)
  })

  it('[I10] 7일이 지난 대화는 청소 전이라도 넘길 수 없다', async () => {
    const d = await talker()
    await run('UPDATE talks SET created_at = created_at - 9 * 86400000 WHERE user_id = ?', d.userId)
    await expectBlocked(d, () => skipAt(d, 0), [404, 'NOT_FOUND'])
  })

  it('[AC-39.8] 면접 연습 대화는 이 API로 넘길 수 없다', async () => {
    const d = await talker(Q2.code)
    const target = await sentence(await answer(d.userId, Q1.code), d.userId)
    await talk(d.userId, {
      question_code: Q1.code,
      kind: 'probe',
      target_sentence_id: target,
      created_at: Date.now(),
    })
    await expectBlocked(d, () => skipAt(d, 0), [404, 'NOT_FOUND'])
  })

  it('[AC-39.8] 열쇠나 지난 글이 막으면 503이고 아무 줄도 안 바뀐다', async () => {
    const d = await talker()
    await run(
      `UPDATE talk_messages SET body_enc = 'v1:' || ? WHERE user_id = ?`,
      'A'.repeat(43),
      d.userId,
    )
    await expectBlocked(d, () => skipAt(d, 0), [503, 'TEXT_UNAVAILABLE'])
    const e = { ...env, TEXT_KEY_V1: btoa('t'.repeat(32)) } as Env
    await expectBlocked(
      d,
      () => call(d, 'POST', `${TALK}/skip`, { body: { talk_version: 0 }, e }),
      [503, 'KEY_UNAVAILABLE'],
    )
  })

  it('[AC-39.5] 넘기기 묶음은 판·주인·만료가 하나라도 틀리면 한 줄도 쓰지 않는다', async () => {
    const d = await talker()
    const { id } = (await talkRow(d))!
    const row: SkipRow = {
      talkId: id,
      userId: d.userId,
      seenVersion: 0,
      cutoff: 0,
      now: Date.now(),
      slot: S1.key,
      from: 0,
      consecutiveQuestions: 2,
      askedSlot: S2.key,
      notice: { id: uuid(), kind: 'prepared', targetSlot: S2.key, body: enc(4) as never },
    }
    const before = await snapshot(d)
    const wrong = [
      { seenVersion: 1 },
      { cutoff: Date.now() + 1000 },
      { userId: await createStudent() },
      { talkId: uuid() },
    ]
    for (const over of wrong) {
      expect(await writeSkip(env.DB, { ...row, ...over })).toBe(false)
      expect(await snapshot(d)).toBe(before)
    }
    expect(await writeSkip(env.DB, row)).toBe(true)
  })

  it('[I1] 넘긴 학생 글은 로그에도 응답에도 DB 평문 칸에도 없다', async () => {
    const logs = vi.spyOn(console, 'log')
    const d = await talker()
    await say(d, CANARY)
    const body = JSON.stringify(await skip(d))
    for (const text of [body, JSON.stringify(logs.mock.calls), await snapshot(d)]) {
      expect(text).not.toContain('카나리')
    }
  })
})

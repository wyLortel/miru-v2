// API-13 DELETE /question/talk (스펙 39) — 진짜 로컬 D1. 대화를 지우는 길(I2) 중 그만할게요·지금 지우기.
import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { scene, sceneDraft, sceneTalk } from './graph-rows'
import { ORIGIN, SESSION_COOKIE, type Device } from './helpers'
import { answer, count, message, run, sentence, talk } from './rows'
import {
  Q1,
  Q2,
  TALK,
  aiSays,
  call,
  during,
  errorOf,
  expectBlocked,
  open,
  rows,
  say,
  setUp,
  snapshot,
  talker,
  talkRow,
} from './talk-rows'

beforeEach(setUp)
afterEach(() => vi.unstubAllGlobals())

const [S1] = Q1.slots
const erase = (d: Device | undefined, options: Parameters<typeof call>[3] = {}) =>
  call(d, 'DELETE', TALK, options)
const leftOf = async (res: Response) => [res.status, await res.json()]
const TALK_TABLES = ['talks', 'talk_messages', 'talk_slot_states']
const talkLines = async (d: Device) =>
  Promise.all(TALK_TABLES.map((t) => count(t, 'user_id = ?', d.userId)))

describe('대화만 지우기', () => {
  it('[I2] 그만할게요 뒤 대화 원문은 0줄, 칸 초안은 남는다', async () => {
    const d = await talker()
    aiSays({ slot_assignments: [{ part: '1.1', slot: S1.key }] })
    await say(d, '칸에 담긴 합성 문장이에요.')
    const [before] = await rows(d, 'slot_drafts')
    expect(before.source_message_id).not.toBeNull()

    expect(await leftOf(await erase(d))).toEqual([200, { drafts_left: 1 }])
    expect(await talkLines(d)).toEqual([0, 0, 0])
    expect(await rows(d, 'slot_drafts')).toEqual([
      { ...before, source_message_id: null, source_fragment_no: null },
    ])
    // 이미 없어도 같은 답이다
    expect(await leftOf(await erase(d))).toEqual([200, { drafts_left: 1 }])
  })

  it('[I2] 지우는 것은 그 학생의 그 문항 대화 하나뿐이다', async () => {
    const [a, b] = [await talker(), await talker()]
    await open(a, Q2.code)
    const other = await snapshot(b)
    await erase(a)
    expect((await rows(a, 'talks')).map((t) => t.question_code)).toEqual([Q2.code])
    expect(await count('talk_messages', 'user_id = ?', a.userId)).toBe(1)
    expect(await snapshot(b)).toBe(other)
  })

  it('[I6] 대화가 없는 학생이 남의 문항을 지우면 없는 대화와 같은 200이고 남의 대화는 그대로다', async () => {
    const a = await talker()
    const b = await talker(Q2.code)
    const before = [await snapshot(a), await snapshot(b)]
    expect(await leftOf(await erase(b))).toEqual([200, { drafts_left: 0 }])
    expect([await snapshot(a), await snapshot(b)]).toEqual(before)
  })

  it('[AC-39.11] 답을 기다리는 중에 지우면 늦게 온 답은 어디에도 남지 않는다', async () => {
    const d = await talker()
    during(() => Promise.resolve(erase(d)))
    expect(await errorOf(await say(d, '기다리던 말이에요.'))).toEqual([404, 'NOT_FOUND'])
    expect(await talkLines(d)).toEqual([0, 0, 0])

    // 지우고 곧바로 새로 열었어도 새 대화에 옛 답이 붙지 않는다
    await open(d)
    during(async () => {
      await erase(d)
      await open(d)
    })
    expect(await errorOf(await say(d, '또 기다리던 말이에요.'))).toEqual([409, 'TALK_STALE'])
    expect(await count('talk_messages', 'user_id = ?', d.userId)).toBe(1)
  })

  it('[AC-39.9] 쉬는 면접 연습 대화와 이미 끝난 대화도 지운다', async () => {
    const d = await talker(Q2.code)
    const target = await sentence(await answer(d.userId, Q1.code), d.userId)
    await talk(d.userId, { question_code: Q1.code, kind: 'probe', target_sentence_id: target })
    expect((await erase(d)).status).toBe(200)
    expect(await talkRow(d)).toBeNull()
    expect(await count('answer_sentences', 'user_id = ?', d.userId)).toBe(1)
  })

  it('[AC-39.12] 없는 문항이나 빠진 헤더는 404이고 아무것도 지우지 않는다', async () => {
    const d = await talker()
    for (const code of ['no_such_question', null, 'graph_scene']) {
      await expectBlocked(d, () => erase(d, { code }), [404, 'NOT_FOUND'])
    }
  })

  it('[AC-39.9] 로그인하지 않으면 401, 위조 방지 값이 없으면 403이고 그대로 남는다', async () => {
    const d = await talker()
    await expectBlocked(d, () => erase(undefined), [401, 'UNAUTHORIZED'])
    await expectBlocked(d, () => erase({ ...d, csrf: 'x' }), [403, 'FORBIDDEN'])
    expect([ORIGIN, d.cookie.startsWith(SESSION_COOKIE)]).toEqual(['http://localhost:3000', true])
  })

  it('[AC-39.13] 열쇠가 고장 나도 지울 수 있다', async () => {
    const d = await talker()
    await run('DELETE FROM key_canaries')
    const e = { ...env, TEXT_KEY_V1: btoa('t'.repeat(32)) } as Env
    expect((await erase(d, { e })).status).toBe(200)
    expect(await talkLines(d)).toEqual([0, 0, 0])
  })
})

describe('장면 대화 지우기', () => {
  const at = (id: string) => ({ code: 'graph_scene', headers: { 'x-scene-id': id } })
  const scenes = async (d: Device) => (await rows(d, 'graph_scenes')).map((s) => s.id)

  it('[AC-39.14] 밑그림 장면은 대화와 함께 지워지고 다른 장면과 문항 대화는 남는다', async () => {
    const d = await talker()
    const empty = await scene(d.userId, { line: null })
    const other = await scene(d.userId, { line: null })
    const alone = await scene(d.userId, { line: null }) // 대화가 없는 밑그림도 누른 장면이 아니면 청소의 일이다
    const t = await sceneTalk(d.userId, empty, Date.now())
    await message(t, d.userId)
    await sceneTalk(d.userId, other, Date.now())
    expect(await leftOf(await erase(d, at(empty)))).toEqual([200, { drafts_left: 0 }])
    expect(await scenes(d)).toEqual([other, alone])
    expect((await rows(d, 'talks')).map((x) => x.scene_id)).toEqual([null, other])
  })

  it('[I2] 학생 글이 하나라도 있는 장면은 대화만 지우고 장면과 칸 글은 남긴다', async () => {
    const d = await talker()
    const lined = await scene(d.userId)
    const drafted = await scene(d.userId, { line: null })
    await sceneDraft(d.userId, drafted, 'feeling')
    for (const id of [lined, drafted]) await sceneTalk(d.userId, id, Date.now())
    expect(await leftOf(await erase(d, at(lined)))).toEqual([200, { drafts_left: 0 }])
    expect(await leftOf(await erase(d, at(drafted)))).toEqual([200, { drafts_left: 1 }])
    expect(await scenes(d)).toEqual([lined, drafted])
    expect(await count('talks', 'user_id = ? AND scene_id IS NOT NULL', d.userId)).toBe(0)
  })

  it('[I6] 남의 장면 번호로는 남의 대화도 장면도 지워지지 않는다', async () => {
    const [a, b] = [await talker(), await talker()]
    const id = await scene(a.userId, { line: null })
    await sceneTalk(a.userId, id, Date.now())
    const before = [await snapshot(a), await snapshot(b)]
    expect(await leftOf(await erase(b, at(id)))).toEqual([200, { drafts_left: 0 }])
    expect([await snapshot(a), await snapshot(b)]).toEqual(before)
  })
})

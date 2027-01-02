// SC-07 정리 확인의 규칙과 요청 — docs/spec/43-wrapup-screen.md. 글은 모두 합성이다(D-048-4).
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  checkSaved,
  chosenOf,
  openWrapup,
  saveWrapup,
  WrapupError,
  type Wrapup,
  type WrapupSlot,
} from './wrapup'

afterEach(() => vi.unstubAllGlobals())

const slot = (key: string, drafts: string[], existing: string[] = []): WrapupSlot => ({
  key,
  label: `${key} 칸`,
  guide: '',
  existing: existing.map((text, i) => ({ id: `old-${key}-${i}`, text })),
  drafts: drafts.map((text, i) => ({ id: `${key}-${i}`, text })),
})
const WRAPUP: Wrapup = {
  talk_version: 3,
  answer_version: 1,
  slots: [slot('scene', ['가', '나'], ['먼저 저장한 말']), slot('action', ['다'])],
}
const ASK = { code: 'learning_struggle', csrfToken: 'test' }
const json = (status: number, body: unknown) => Response.json(body, { status })
const fail = (status: number, code: string) => json(status, { error: { code } })
const talk = (roles: string[]) => ({ talk: { messages: roles.map((role) => ({ role })) } })

function answer(...replies: (Response | Error)[]) {
  const calls: { path: string; method: string; headers: Headers; body: unknown }[] = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    calls.push({
      path,
      method: init.method ?? 'GET',
      headers: new Headers(init.headers),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    })
    const reply = replies.shift()!
    if (reply instanceof Error) throw reply
    return reply
  })
  return calls
}

describe('고르기', () => {
  it('[AC-43.8] 초안은 넘긴 이야기까지 모두 체크된 채로 시작한다', () => {
    const skipped = { ...slot('action', ['다']), drafts: [{ id: 'x', text: '다', skipped: true }] }
    const slots = [WRAPUP.slots[0], skipped]
    expect(chosenOf(slots, {}).map((d) => d.id)).toEqual(['scene-0', 'scene-1', 'x'])
  })

  it('[AC-43.14] 학생이 바꾼 체크는 다시 불러온 자료에도 남고 새 초안은 체크된 채로 온다', () => {
    const choices = { 'scene-0': false }
    const again = [slot('scene', ['가', '나', '새로 온 말']), slot('action', ['다'])]
    expect(chosenOf(again, choices).map((d) => d.text)).toEqual(['나', '새로 온 말', '다'])
  })
})

describe('열기', () => {
  it('[AC-43.2] wrapup_only로 연 다음 정리 확인을 읽고, 문항 코드는 헤더에만 있다', async () => {
    const calls = answer(json(200, talk(['ai', 'student'])), json(200, WRAPUP))
    expect(await openWrapup(ASK)).toEqual({ wrapup: WRAPUP, restarted: false })
    expect(calls.map((c) => [c.method, c.path, c.body])).toEqual([
      ['POST', '/api/v2/question/talk', { start: 'wrapup_only' }],
      ['GET', '/api/v2/question/wrapup', undefined],
    ])
    for (const c of calls) expect(c.headers.get('x-question-code')).toBe(ASK.code)
  })

  it('[AC-43.5] 학생이 아직 말하지 않은 대화면 지워진 뒤 새로 열린 것이다', async () => {
    for (const status of [200, 201]) {
      answer(json(status, talk(['ai', 'ai'])), json(200, WRAPUP))
      expect((await openWrapup(ASK)).restarted).toBe(true)
    }
  })

  it('[AC-43.6] 못 여는 이유를 가른다', async () => {
    const cases: [(Response | Error)[], string][] = [
      [[new Response(null, { status: 401 })], 'recheck'],
      [[fail(403, 'FORBIDDEN')], 'recheck'],
      [[fail(404, 'NOT_FOUND')], 'empty'],
      [[fail(409, 'TALK_EXISTS')], 'other_talk'],
      [[fail(503, 'TEXT_UNAVAILABLE')], 'failed'],
      [[new TypeError('끊김')], 'failed'],
      [[json(200, talk([])), new Response(null, { status: 401 })], 'recheck'],
      // 그 사이 다른 창이 저장하거나 지웠다
      [[json(200, talk([])), fail(404, 'NOT_FOUND')], 'empty'],
      [[json(200, talk([])), fail(503, 'TEXT_UNAVAILABLE')], 'failed'],
      [[json(200, talk([])), new TypeError('끊김')], 'failed'],
    ]
    for (const [replies, reason] of cases) {
      answer(...replies)
      await expect(openWrapup(ASK)).rejects.toEqual(new WrapupError(reason as 'failed'))
    }
  })
})

describe('저장', () => {
  it('[AC-43.12] 고른 번호와 보인 초안 번호 전부를 보내고 글은 보내지 않는다', async () => {
    const calls = answer(json(200, { answer_version: 2, saved_sentences: 2 }))
    expect(await saveWrapup(ASK, WRAPUP, ['scene-1', 'action-0'])).toEqual({
      kind: 'saved',
      count: 2,
    })
    expect(calls[0].path).toBe('/api/v2/question/wrapup/save')
    expect(calls[0].body).toEqual({
      talk_version: 3,
      answer_version: 1,
      selected_draft_ids: ['scene-1', 'action-0'],
      shown_draft_ids: ['scene-0', 'scene-1', 'action-0'],
    })
  })

  it('[AC-43.15] 실패한 이유를 가르고, 저장됐는지 모르는 것은 unknown이다', async () => {
    const cases: [Response | Error, string][] = [
      [new Response(null, { status: 401 }), 'recheck'],
      [fail(403, 'FORBIDDEN'), 'recheck'],
      [fail(404, 'NOT_FOUND'), 'gone'],
      [fail(409, 'TALK_STALE'), 'stale'],
      [fail(409, 'ANSWER_STALE'), 'stale'],
      [fail(409, 'PENDING_REPLY'), 'pending'],
      [fail(422, 'INVALID_INPUT'), 'not_saved'],
      [fail(503, 'KEY_UNAVAILABLE'), 'not_saved'],
      [fail(503, 'TEXT_UNAVAILABLE'), 'not_saved'],
      [fail(500, 'INTERNAL'), 'unknown'],
      [new Response('게이트웨이', { status: 502 }), 'unknown'],
      [new TypeError('끊김'), 'unknown'],
    ]
    for (const [reply, kind] of cases) {
      answer(reply)
      expect(await saveWrapup(ASK, WRAPUP, ['scene-0'])).toEqual({ kind })
    }
  })

  it('[AC-43.13] 200이면 몸을 못 읽어도 저장된 것이고 고른 수로 센다', async () => {
    answer(new Response('끊긴 몸', { status: 200 }))
    expect(await saveWrapup(ASK, WRAPUP, ['scene-0'])).toEqual({ kind: 'saved', count: 1 })
  })
})

describe('404 뒤의 대조', () => {
  const saved = (...slots: [string, [string, string][]][]) =>
    json(200, {
      version: 2,
      slots: slots.map(([key, xs]) => ({
        key,
        label: key,
        sentences: xs.map(([id, text]) => ({ id, text, from_observation: false })),
      })),
    })
  const check = () => checkSaved(ASK, WRAPUP, ['scene-0', 'action-0'])

  it('[AC-43.17] 고른 문장이 모두 같은 칸에 새 문장으로 있을 때만 저장됐다고 본다', async () => {
    const calls = answer(
      saved(
        [
          'scene',
          [
            ['old-scene-0', '먼저 저장한 말'],
            ['n1', '가'],
          ],
        ],
        ['action', [['n2', '다']]],
      ),
    )
    expect(await check()).toBe('saved')
    expect(calls[0]).toMatchObject({ method: 'GET', path: '/api/v2/question/answer' })
    expect(calls[0].headers.get('x-question-code')).toBe(ASK.code)
  })

  it('[AC-43.17] 하나라도 없거나, 다른 칸에 있거나, 전부터 있던 문장이면 저장됐다고 하지 않는다', async () => {
    for (const reply of [
      saved(['scene', [['n1', '가']]]),
      saved(['scene', [['n1', '가']]], ['reason', [['n2', '다']]]),
      saved(['scene', [['old-scene-0', '가']]], ['action', [['n2', '다']]]),
      fail(404, 'NOT_FOUND'),
      fail(503, 'TEXT_UNAVAILABLE'),
      new Response('모르는 몸', { status: 200 }),
      json(200, {}),
      new TypeError('끊김'),
    ]) {
      answer(reply)
      expect(await check()).toBe('unsure')
    }
  })

  it('[AC-43.17] 같은 글을 두 번 골랐으면 새 문장도 두 개 있어야 한다', async () => {
    const twice = { ...WRAPUP, slots: [slot('scene', ['가', '가'])] }
    const ids = ['scene-0', 'scene-1']
    answer(saved(['scene', [['n1', '가']]]))
    expect(await checkSaved(ASK, twice, ids)).toBe('unsure')
    answer(
      saved([
        'scene',
        [
          ['n1', '가'],
          ['n2', '가'],
        ],
      ]),
    )
    expect(await checkSaved(ASK, twice, ids)).toBe('saved')
  })

  it('[AC-43.17] 대조하다 로그인이 끝났으면 다시 확인한다', async () => {
    answer(new Response(null, { status: 401 }))
    expect(await check()).toBe('recheck')
  })
})

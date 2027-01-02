// SC-06 대화의 순수 규칙과 요청 — docs/spec/37-talk-screen.md. 글은 모두 합성이다(D-048-4).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  applyTurn,
  askingSlot,
  editSlots,
  HELP_LINES,
  keepChips,
  mineIn,
  openTalk,
  OpenError,
  partsOf,
  quotedIn,
  restoreText,
  sendIdFor,
  sendTurn,
  type Talk,
  type Turn,
} from './talk'

afterEach(() => vi.unstubAllGlobals())

const slot = (key: string, drafts: string[] = [], closed: 'skipped' | 'limit' | null = null) => ({
  key,
  label: `${key} 칸`,
  order: 1,
  closed,
  drafts: drafts.map((text, i) => ({ id: `${key}-${i}`, text })),
})
const TALK: Talk = {
  kind: 'explore',
  asking: 'scene',
  version: 3,
  messages: [{ role: 'ai', kind: 'prepared', text: '물음' }],
  slots: [slot('scene', ['먼저 담긴 말']), slot('action'), slot('reason'), slot('meaning')],
}
const TURN: Turn = {
  reply: { kind: 'question', text: '다음 물음', target_slot: 'reason', chips: ['가', '나'] },
  placed: [{ id: 'new', slot: 'action', text: '한 말' }],
  ai_status: 'ok',
  talk: {
    version: 5,
    slots: [
      { key: 'scene', closed: 'limit' },
      { key: 'action', closed: null },
      { key: 'reason', closed: null },
      { key: 'meaning', closed: null },
    ],
  },
}
const json = (status: number, body: unknown) => Response.json(body, { status })
function answer(...replies: (Response | Error)[]) {
  const calls: { headers: Record<string, string>; body: unknown; path: string }[] = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    calls.push({
      path,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(String(init.body)),
    })
    const next = replies.shift()
    if (!next || next instanceof Error) throw next ?? new Error('답을 더 준비하지 않았다')
    return next
  })
  return calls
}
const ID = '00000000-0000-4000-8000-000000000001'
const send = () =>
  sendTurn({ code: 'why_japan', csrfToken: 'test', id: ID, version: 3, text: '한 말' }, 0)

describe('답 붙이기', () => {
  it('[AC-37.12] 답이 오면 내 말·교수님 말·담긴 문장·닫힌 칸이 한 번에 바뀌고 앞의 말은 그대로다', () => {
    const next = applyTurn(TALK, '한 말', TURN)!
    expect(next.messages).toEqual([
      ...TALK.messages,
      { role: 'student', kind: null, text: '한 말' },
      { role: 'ai', kind: 'question', text: '다음 물음', chips: ['가', '나'] },
    ])
    expect(next.slots.map((s) => s.drafts.map((d) => d.text))).toEqual([
      ['먼저 담긴 말'],
      ['한 말'],
      [],
      [],
    ])
    expect([next.version, next.asking, next.slots[0].closed]).toEqual([5, 'reason', 'limit'])
  })

  it('[AC-37.8] 답이 버려졌으면(reply null) 붙이지 않는다 — 부르는 쪽이 다시 불러온다', () => {
    expect(applyTurn(TALK, '한 말', { ...TURN, reply: null })).toBeNull()
  })

  it('[AC-37.8] 내 말이 이미 들어 있는 대화에는 판이 2 올랐어도 답을 붙이지 않는다', () => {
    const said = { role: 'student' as const, kind: null, text: '한 말' }
    const seen = { ...TALK, messages: [...TALK.messages, said] }
    expect(applyTurn(seen, '한 말', TURN)).toBeNull()
  })

  it('[AC-37.8] 이미 불러온 대화에 들어 있는 답이면 붙이지 않는다 — 같은 말이 두 번 보이지 않게', () => {
    expect(applyTurn({ ...TALK, version: TURN.talk.version }, '한 말', TURN)).toBeNull()
  })

  it('[AC-37.8] 판이 한 턴보다 더 올랐으면 붙이지 않는다 — 그 사이 다른 창에서 한 말이 빠지지 않게', () => {
    const more = { ...TURN, talk: { ...TURN.talk, version: TURN.talk.version + 2 } }
    expect(applyTurn(TALK, '한 말', more)).toBeNull()
  })

  it('[AC-37.19] 늦음 안내는 물음이 아니라서 묻던 칸이 그대로다', () => {
    const late = {
      ...TURN,
      placed: [],
      ai_status: 'delay' as const,
      reply: { kind: 'delay', text: '답이 늦어요.', target_slot: null, chips: [] },
    }
    expect(applyTurn(TALK, '한 말', late)!.asking).toBe('scene')
  })

  it('[AC-37.19] 묻는 칸이 없거나 닫혔으면 비어 있고 열린 첫 칸, 그것도 없으면 없음이다', () => {
    expect(askingSlot(TALK)).toBe('scene')
    expect(askingSlot({ ...TALK, asking: null })).toBe('action')
    const closed = { ...TALK, slots: [slot('scene', [], 'skipped'), slot('action')] }
    expect(askingSlot(closed)).toBe('action')
    expect(askingSlot({ ...TALK, asking: null, slots: [slot('scene', ['말'])] })).toBeNull()
  })
})

describe('교수님 말 나누기', () => {
  const ai = (kind: string, text: string) => partsOf({ role: 'ai', kind, text })

  it('[AC-37.13] 중간 정리는 학생 말을 따옴표째 한 줄씩 나눈다', () => {
    expect(
      ai(
        'mid_recap',
        '여기까지 들은 말을 모아 볼게요. ‘첫 말. 둘째’ · ‘다른 · 말’. 더 떠오르는 게 있으면 편하게 이어 적어 주세요.',
      ),
    ).toEqual({
      text: '여기까지 들은 말을 모아 볼게요.',
      quotes: ['‘첫 말. 둘째’', '‘다른 · 말’'],
      after: '더 떠오르는 게 있으면 편하게 이어 적어 주세요.',
      help: [],
    })
  })

  it('[AC-37.13] 모양이 다르면 글 전체를 한 글자도 빼지 않고 보인다', () => {
    for (const text of ['짧게 적어도 괜찮아요.', '모아 볼게요: ‘말’']) {
      expect(ai('mid_recap', text)).toEqual({ text, quotes: [], after: '', help: [] })
    }
    // 따옴표는 중간 정리에서만 나눈다
    const quoted = '여기까지 들은 말을 모아 볼게요. ‘말’. 더'
    expect(ai('question', quoted).text).toBe(quoted)
  })

  it('[AC-37.13] 도움 두 줄은 공감한 말과 나누고, 그 글은 서버가 내는 글과 같다', () => {
    expect(ai('question', ['말해 줘서 고마워요.', ...HELP_LINES].join('\n'))).toEqual({
      text: '말해 줘서 고마워요.',
      quotes: [],
      after: '',
      help: [...HELP_LINES],
    })
    const phrases = readFileSync(
      join(import.meta.dirname, '../../backend/src/guard/phrases.ts'),
      'utf8',
    )
    for (const line of [...HELP_LINES, '여기까지 들은 말을 모아 볼게요. ']) {
      expect(phrases).toContain(line)
    }
  })
})

describe('교수님 말 속의 내 글', () => {
  it('[AC-37.18] 이어 하기 첫마디와 되묻기에서 내 글만 떼고, 합치면 원래 글이다', () => {
    const resume =
      "지난번에는 막혔던 장면까지 이야기했어요. 마지막에 '그가 '안 돼'라고 했어요.'라고 했어요.\n다음 물음"
    const recap =
      '‘제일 ‘확실한’ 방법’라고 하셨죠. 이 이야기를 조금 더 해 볼래요, 다음 이야기로 갈까요?'
    expect(quotedIn('resume', resume)?.[1]).toBe("그가 '안 돼'라고 했어요.")
    expect(quotedIn('recap', recap)?.[1]).toBe('제일 ‘확실한’ 방법')
    for (const [kind, text] of [
      ['resume', resume],
      ['recap', recap],
    ]) {
      expect(quotedIn(kind, text)!.join('')).toBe(text)
    }
    expect(quotedIn('resume', '지난번에는 막혔던 장면까지 이야기했어요.')).toBeNull()
    expect(quotedIn('question', recap)).toBeNull()
  })

  it('[AC-37.18] 나누는 기준은 서버가 내는 글과 같다', () => {
    const src = (file: string) =>
      readFileSync(join(import.meta.dirname, '../../backend/src', file), 'utf8')
    expect(src('talk/resumeLine.ts')).toContain("마지막에 '${last.text}'라고 했어요.")
    expect(src('guard/phrases.ts')).toContain('${quote(text)}라고 하셨죠.')
  })
})

describe('보내기', () => {
  it('[AC-37.6] 같은 글을 다시 보낼 때만 같은 전송 번호를 쓴다', () => {
    const fresh = vi.fn(() => 'new')
    expect(sendIdFor({ id: 'old', text: '한 말' }, '한 말', fresh)).toBe('old')
    expect(fresh).not.toHaveBeenCalled()
    expect(sendIdFor({ id: 'old', text: '한 말' }, '고친 말', fresh)).toBe('new')
    expect(sendIdFor(null, '한 말', fresh)).toBe('new')
  })

  it('[AC-37.7] 못 보낸 글은 기다리는 동안 쓴 글 앞에 돌아온다', () => {
    expect(restoreText('못 보낸 말', '')).toBe('못 보낸 말')
    expect(restoreText('못 보낸 말', '더 쓴 말')).toBe('못 보낸 말\n더 쓴 말')
  })

  it('[AC-37.1] 문항 코드는 헤더로만 가고 주소에는 없다', async () => {
    const calls = answer(json(200, TURN))
    expect(await send()).toEqual({ kind: 'done', turn: TURN })
    expect(calls).toHaveLength(1)
    expect(calls[0].path).toBe('/api/v2/question/talk/turns')
    expect(calls[0].headers).toMatchObject({
      'x-question-code': 'why_japan',
      'x-csrf-token': 'test',
    })
    expect(calls[0].body).toEqual({ client_send_id: ID, talk_version: 3, text: '한 말' })
  })

  it('[AC-37.6] 생각 중(202)이면 같은 번호로 다시 묻고, 그 밖의 실패는 스스로 다시 보내지 않는다', async () => {
    const thinking = () => json(202, { status: 'thinking', retry_after_ms: 1 })
    const calls = answer(thinking(), thinking(), json(200, TURN))
    expect((await send()).kind).toBe('done')
    expect(new Set(calls.map((c) => JSON.stringify(c.body))).size).toBe(1)
    expect(calls).toHaveLength(3)

    for (const failure of [new Error('끊김'), json(500, {}), json(503, {})]) {
      const once = answer(failure, json(200, TURN))
      expect((await send()).kind).toBe('failed')
      expect(once).toHaveLength(1)
    }
  })

  it('[AC-37.6] 202가 끝없이 오면 멈추고 실패로 알린다', async () => {
    const calls = answer(
      ...Array.from({ length: 50 }, () => json(202, { status: 'thinking', retry_after_ms: 1 })),
    )
    expect((await send()).kind).toBe('failed')
    expect(calls.length).toBeLessThan(25)
  })

  it('[AC-37.8] 실패는 이유마다 다르게 돌려준다', async () => {
    const error = (status: number, code: string) => json(status, { error: { code } })
    for (const [res, kind] of [
      [error(401, 'UNAUTHORIZED'), 'recheck'],
      [error(403, 'CONSENT_NEEDED'), 'recheck'],
      [error(404, 'NOT_FOUND'), 'gone'],
      [error(409, 'TALK_STALE'), 'stale'],
      [error(409, 'PENDING_REPLY'), 'pending'],
      [error(503, 'KEY_UNAVAILABLE'), 'not_saved'],
      [error(503, 'TEXT_UNAVAILABLE'), 'failed'],
      [error(422, 'INVALID_INPUT'), 'failed'],
    ] as const) {
      answer(res)
      expect((await send()).kind).toBe(kind)
    }
  })
})

describe('열기', () => {
  const open = () => openTalk('why_japan', 'test')
  const said = {
    ...TALK,
    messages: [...TALK.messages, { role: 'student', kind: null, text: '말' }],
  }

  it('[AC-37.3] 이미 말한 대화를 다시 열 때만 이어 하던 대화다', async () => {
    const calls = answer(
      json(201, { talk: TALK }),
      json(200, { talk: TALK }),
      json(200, { talk: said }),
    )
    expect([(await open()).resumed, (await open()).resumed, (await open()).resumed]).toEqual([
      false,
      false,
      true,
    ])
    expect(calls[0]).toMatchObject({ path: '/api/v2/question/talk', body: { start: 'resume' } })
  })

  it('[AC-37.4] 못 열면 이유를 오류에 담는다', async () => {
    for (const [res, reason] of [
      [json(401, {}), 'recheck'],
      [json(403, {}), 'recheck'],
      [json(404, {}), 'gone'],
      [json(409, { error: { code: 'TALK_EXISTS' } }), 'other_talk'],
      [
        json(422, { error: { code: 'INVALID_INPUT', fields: [{ rule: 'retired_question' }] } }),
        'retired',
      ],
      [json(503, {}), 'failed'],
      [new Error('끊김'), 'failed'],
    ] as const) {
      answer(res)
      const error = await open().catch((e: unknown) => e)
      expect(error).toBeInstanceOf(OpenError)
      expect((error as OpenError).reason).toBe(reason)
    }
  })
})

describe('옮기기·빼기 요청(스펙 40)', () => {
  const edit = (change: Parameters<typeof editSlots>[1]) =>
    editSlots({ code: 'why_japan', csrfToken: 'test' }, change)

  it('[AC-40.1] 번호와 칸만 보내고 글은 보내지 않는다. 문항 코드는 헤더에 있다', async () => {
    const calls: [string, RequestInit][] = []
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      calls.push([path, init])
      return Response.json({})
    })
    expect(await edit({ move: 'd1', to: 'action' })).toBe('done')
    expect(await edit({ remove: 'd1' })).toBe('done')
    expect(calls.map(([path, init]) => [path, JSON.parse(String(init.body))])).toEqual([
      ['/api/v2/question/drafts/move', { draft_id: 'd1', slot_key: 'action' }],
      ['/api/v2/question/drafts/remove', { draft_ids: ['d1'] }],
    ])
    expect(new Headers(calls[0][1].headers).get('x-question-code')).toBe('why_japan')
  })

  it.each([
    [401, 'recheck'],
    [403, 'recheck'],
    [404, 'gone'],
    [503, 'failed'],
  ])('[AC-40.20] %i이면 %s다', async (status, want) => {
    vi.stubGlobal('fetch', async () => new Response(null, { status }))
    expect(await edit({ remove: 'd1' })).toBe(want)
  })

  it('[AC-40.20] 서버에 닿지 못했으면 됐는지 모른다고 알린다', async () => {
    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('끊김')))
    expect(await edit({ remove: 'd1' })).toBe('unknown')
  })

  it('[AC-40.19] 다시 읽어도 보기 칩은 남고, 그 사이 다른 말이 이어졌으면 없다', () => {
    const last = { role: 'ai' as const, kind: 'choice', text: '가, 아니면 나?' }
    const before = { ...TALK, messages: [...TALK.messages, { ...last, chips: ['가', '나'] }] }
    const fresh = { ...TALK, messages: [...TALK.messages, last] }
    expect(keepChips(fresh, before)).toEqual(before)
    const longer = { ...fresh, messages: [...fresh.messages, last] }
    expect(keepChips(longer, before)).toEqual(longer)
  })
})

describe('교수님 말 속의 내 글 [AC-45.8]', () => {
  it.each([
    [
      '한 낱말',
      'question',
      '‘println’부터 한 건 왜였어요?',
      ['‘', 'println', '’부터 한 건 왜였어요?'],
    ],
    [
      '둘이면 사이까지',
      'question',
      '“에러”를 보고 "println"을 찍었네요. 왜요?',
      ['“', '에러”를 보고 "println', '"을 찍었네요. 왜요?'],
    ],
    [
      '모양을 못 알아본 중간 정리',
      'mid_recap',
      '모아 볼게요. ‘하나’ · ‘둘’. 이어서 써요.',
      ['모아 볼게요. ‘', '하나’ · ‘둘', '’. 이어서 써요.'],
    ],
    [
      '닫히지 않으면 끝까지',
      'question',
      '그때 ‘println을 썼어요',
      ['그때 ‘', 'println을 썼어요', ''],
    ],
    [
      '내 글 속에 따옴표가 있어도',
      'resume',
      "지난번에는 장면까지 이야기했어요. 마지막에 '그는 '됐다'고 했다'라고 했어요.",
      ["지난번에는 장면까지 이야기했어요. 마지막에 '", "그는 '됐다'고 했다", "'라고 했어요."],
    ],
  ])('[AC-45.8] %s', (_, kind, text, parts) => {
    expect(mineIn(kind, text)).toEqual(parts)
  })

  it('[AC-45.8] 따옴표가 없으면 가릴 것이 없다', () => {
    expect(mineIn('question', '처음엔 뭘 해 봤어요?')).toBeNull()
  })
})

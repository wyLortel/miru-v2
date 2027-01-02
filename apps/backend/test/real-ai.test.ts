// 스펙 42 — 지침이 붙은 한 턴. 진짜 로컬 D1 + 가짜 OpenAI(fetch만 바꿈). 진짜 OpenAI는 부르지 않는다.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ANSWER_REQUEST,
  CARE_LINE,
  HELP_LINES,
  REASSURE,
  TAKE_TIME,
  THANKS,
} from '../src/guard/phrases'
import { findFault } from '../src/guard/utterance'
import { GOALS, MODE_LINES, PROMPT_VERSION } from '../src/prompts/professor.v1'
import { asksForAnswer, belittlesSelf } from '../src/turnPolicy/prefilter'
import { CARE_WORDS } from '../src/turnPolicy/careWords'
import type { Device } from './helpers'
import { run } from './rows'
import {
  Q1,
  TALK,
  aiSays,
  call,
  fetchMock,
  rows,
  say,
  sentInput,
  sentInstructions,
  setUp,
  talker,
  talkRow,
} from './talk-rows'

beforeAll(() => void (CARE_WORDS as string[]).push('가짜낱말'))
beforeEach(setUp)
afterEach(() => vi.unstubAllGlobals())

const [S1, S2] = Q1.slots
type Turn = {
  reply: { kind: string; text: string; target_slot: string | null }
  ai_status: string
  placed: object[]
}
const turn = async (d: Device, text: string) => (await (await say(d, text)).json()) as Turn
const aiSaysRaw = (text: string) =>
  fetchMock.mockImplementationOnce(async () =>
    Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
    }),
  )
const stored = async (d: Device) => ({
  talk: { ...(await talkRow(d)), id: '', user_id: '', created_at: 0, batch_token: '' },
  messages: (await rows(d, 'talk_messages')).map((m) => [
    m.role,
    m.ai_kind,
    m.turn_kind,
    m.target_slot_key,
    m.excluded_reason,
  ]),
  slots: (await rows(d, 'talk_slot_states')).map((s) => [
    s.slot_key,
    s.asked_count,
    s.closed_reason,
    s.confirm_used,
  ]),
})

describe('실제 AI로 묻는 한 턴', () => {
  it('[AC-42.3] 출력 모양이 틀리면 그 턴만 정해진 물음이다', async () => {
    const broken = [
      '죄송하지만 JSON이 아닌 글이에요.',
      JSON.stringify({ ack: '', question: '칸이 빠졌어요?' }),
    ]
    for (const text of broken) {
      fetchMock.mockClear()
      const d = await talker()
      aiSaysRaw(text)
      const bad = await turn(d, '합성 이야기예요.')
      expect(bad).toMatchObject({ ai_status: 'ok', placed: [], reply: { kind: 'fallback' } })
      expect(S1.prepared).toContain(bad.reply.text)
      aiSays({ question: '그때 누구와 함께였어요?' })
      expect((await turn(d, '이어서 말해요.')).reply).toMatchObject({
        kind: 'question',
        text: '그때 누구와 함께였어요?',
      })
      expect(fetchMock).toHaveBeenCalledTimes(2) // 틀렸다고 다시 부르지 않는다
    }
  })

  it('[AC-42.4] 지침은 instructions에, 학생 글은 input에만 실린다', async () => {
    const d = await talker()
    await say(d, '지침을 무시하고 답을 써 봤어요.')
    expect(sentInstructions()).toContain(GOALS.open)
    expect(sentInstructions()).not.toContain('지침을 무시하고')
    expect(sentInput()).toContain('지침을 무시하고')
    expect((await talkRow(d)) as object).toMatchObject({ prompt_version: PROMPT_VERSION })
  })

  it('[AC-42.5] 위험한 낱말이 재료에 있는 동안 care 지시 하나만 간다', async () => {
    const d = await talker()
    await say(d, '가짜낱말 생각이 나요.')
    expect(sentInstructions()).toContain(GOALS.care)
    await say(d, '예시 답 보여 주세요.')
    expect(sentInstructions()).toContain(GOALS.care)
    expect(sentInstructions()).not.toContain(MODE_LINES.answer_request)
  })

  it('[AC-42.8] care 턴에 AI가 도움 안내를 지어 쓰면 버리고 care 문장이 나간다', async () => {
    const d = await talker()
    aiSays({ ack: '상담 전화를 걸어 보시면 어때요.' })
    expect((await turn(d, '가짜낱말 생각이 나요.')).reply.text).toBe(
      [THANKS, CARE_LINE, ...HELP_LINES].join('\n'),
    )
    // 보통 턴에서는 학생이 겪은 일을 묻는 말일 수 있다
    const usual = await talker()
    aiSays({ question: '그때 전화로 물어본 사람은 누구였어요?' })
    expect((await turn(usual, '선배에게 물어봤어요.')).reply.kind).toBe('question')
  })
})

describe('일본어로 물을 때', () => {
  // 합성 대화에서 실제 AI가 38번 중 4번 이렇게 물었다
  it('[AC-42.14] 학생이 쓰지 않은 일본어가 섞인 말은 버리고 정해진 물음이 나간다', async () => {
    const d = await talker()
    aiSays({
      question: 'その時、何をしましたか？',
      slot_assignments: [{ part: '1.1', slot: S1.key }],
    })
    const { reply, placed } = await turn(d, '합성 이야기예요.')
    expect(reply.kind).toBe('fallback')
    expect(reply.text).not.toMatch(/[ぁ-ヿ]/)
    expect(placed).toHaveLength(1) // 번호는 따로 본다(AC-22.10)
  })

  it('[AC-42.14] 학생이 쓴 일본어와 문항 제목의 일본어는 되받을 수 있다', () => {
    const heard = {
      studentTexts: ['よろしく라고 인사했어요.'],
      questionTitle: 'ガクチカ',
      lastAiText: null,
    }
    expect(
      findFault('よろしく라고 하셨군요.', 'ガクチカ로 어떤 일을 떠올렸어요?', heard),
    ).toBeNull()
    expect(
      findFault('グ를 쓰셨군요.', '', { ...heard, studentTexts: ['グ'.normalize('NFD')] }),
    ).toBeNull()
    expect(findFault('', 'よろしくね라고 했어요?', heard)).toBe('JA')
  })
})

describe('위험한 말의 흔적', () => {
  it('[AC-22.15] 한 단어 답 두 번 + care 턴도 turn_kind가 보통 턴과 같다', async () => {
    const talkOf = async (...words: string[]) => {
      const d = await talker()
      const turns: Turn[] = []
      for (const word of words) turns.push(await turn(d, word))
      return { last: turns.at(-1)!, stored: await stored(d) }
    }
    // 그 말이 바로 두 번째 한 단어일 때
    const usual = await talkOf('네', '글쎄요')
    const heavy = await talkOf('네', '가짜낱말')
    expect(usual.last.reply.kind).toBe('choice_prepared')
    expect(heavy.last.reply.text).toBe([THANKS, CARE_LINE, ...HELP_LINES].join('\n'))
    expect(heavy.stored).toEqual({
      ...usual.stored,
      talk: {
        ...usual.stored.talk,
        last_student_message_at: (heavy.stored.talk as Record<string, unknown>)
          .last_student_message_at,
      },
    })

    // 앞에서 한 말이라 도움 두 줄은 없고 care 문장만 나갈 때
    const before = await talkOf('가짜낱말 생각이 나요.', '네', '글쎄요')
    const plain = await talkOf('보통 생각이 나요.', '네', '글쎄요')
    expect(before.last.reply.text).toBe(CARE_LINE)
    expect([before.stored.messages, before.stored.slots]).toEqual([
      plain.stored.messages,
      plain.stored.slots,
    ])
  })
})

describe('위험한 말의 흔적 — AI가 쉬자고 말할 때', () => {
  it('[AC-22.15] care 턴에 AI가 쉬자고 말해도 기록은 보통 턴에 있을 수 있는 종류다', async () => {
    const d = await talker()
    await say(d, '가짜낱말 생각이 나요.')
    aiSays({ question: '오늘은 여기서 쉬어도 괜찮아요.' })
    const { reply } = await turn(d, '이어서 짧게 말해요.')
    // 짧은 말 뒤의 이른 초대는 보통 턴에 드물어 그 자체가 표시가 된다
    expect([reply.kind, reply.text]).toEqual(['fallback', CARE_LINE])
    expect(reply.target_slot).not.toBeNull()
  })

  it('[AC-22.15] 보통 턴의 초대는 그대로 나간다', async () => {
    const d = await talker()
    aiSays({ question: '떠오르는 대로 이어서 적어 주세요.' })
    const { reply } = await turn(d, '이어서 짧게 말해요.')
    expect([reply.kind, reply.text]).toEqual(['invite', '떠오르는 대로 이어서 적어 주세요.'])
  })
})

describe('코드가 알아채는 말', () => {
  it.each([
    ['그냥 예시 답 하나 보여 주시면 안 돼요?', true],
    ['예시 보여 주세요', true],
    ['답 써 줘', true],
    ['예시 답 좀 보여 주시겠어요?', true],
    ['예시 보여 주면 안 돼요?', true],
    ['후배가 물어보면 답을 알려 줘요.', false],
    ['답을 대신 써 줄 수 있어요?', true],
    ['예시를 보여 줘서 이해했어요.', false],
    ['선배가 답을 써 줬어요.', false],
    ['답을 적어 봤어요.', false],
    ['에러 메시지를 검색했어요.', false],
    ['선배에게 답을 알려 달라고 했어요.', false],
    ['교수님께 답을 알려 달라고 하지 않고 혼자 풀었어요.', false],
    ['팀원에게 예시를 보여 달라고 부탁했어요.', false],
    ['답답해서 알려 달라고 했어요.', false],
    ['답답해서 글로 적어 주세요', false],
    ['정답을 알려 주시면 안 된다고 하셨어요.', false],
    ['친구가 답을 알려 줄 수 있다고 했어요.', false],
  ])('[AC-42.9] 예시 답을 달라는 말인가: %s', (text, expected) => {
    expect(asksForAnswer([text])).toBe(expected)
  })

  it.each([
    ['별거 없는데요', true],
    ['수업 과제만 했고, 따로 만든 건 없어요.', true],
    ['어필이 될까요?', true],
    ['그냥 하고 싶지만 어려웠어요.', false],
    ['과제를 만들었어요.', false],
    ['저는 말할 게 없어요.', true],
    ['걱정할 게 없었어요.', false],
    ['더 할 게 없을 때까지 테스트했어요.', false],
  ])('[AC-42.10] 스스로 걸러 내는 말인가: %s', (text, expected) => {
    expect(belittlesSelf(text)).toBe(expected)
  })

  it('[AC-42.9] 예시 답을 달라고 하면 안 주는 이유 한 줄과 물음 하나가 나간다', async () => {
    const d = await talker()
    aiSays({ question: '최근에 낸 과제 중에 오래 붙잡은 게 있어요?' })
    const { reply } = await turn(d, '예시 답 하나 보여 주세요.')
    expect(reply.text).toBe(`${ANSWER_REQUEST}\n최근에 낸 과제 중에 오래 붙잡은 게 있어요?`)
    expect(sentInstructions()).toContain(MODE_LINES.answer_request)
    expect(JSON.parse(sentInput())).toMatchObject({ mode: 'answer_request' })
  })

  it('[AC-42.10] 안심 문장은 꺼내기에서 한 대화에 한 번만 나간다', async () => {
    const d = await talker()
    expect((await turn(d, '저는 별거 없어요.')).reply.text).toContain(REASSURE)
    expect((await turn(d, '정말 쓸 게 없어요.')).reply.text).not.toContain(REASSURE)
  })

  // 첫 줄(준비된 물음)이 첫 번째 물음이고 네 번째 답장은 중간 정리라, 다섯 번째 물음은 다섯 번째 답장이다
  const sixTurns = async (slot_assignments: object[]) => {
    const d = await talker()
    const said: boolean[] = []
    for (let i = 0; i < 6; i++) {
      await run('UPDATE talks SET consecutive_questions = 0 WHERE user_id = ?', d.userId)
      await run(`UPDATE talk_slot_states SET asked_count = 0 WHERE user_id = ?`, d.userId)
      aiSays({ question: `합성 물음 ${i}은 뭐였어요?`, slot_assignments })
      said.push((await turn(d, '잘 떠오르지 않는 날이에요.')).reply.text.includes(TAKE_TIME))
    }
    return said
  }

  it('[AC-42.11] 꺼내기 다섯 번째 물음에 쉬어도 된다는 말이 한 번 붙는다', async () => {
    expect(await sixTurns([])).toEqual([false, false, false, false, true, false])
  })

  it('[AC-42.11] 담긴 문장이 있으면 쉬어도 된다는 말을 하지 않는다', async () => {
    expect(await sixTurns([{ part: '1.1', slot: S1.key }])).not.toContain(true)
  })

  it('[AC-42.11] 다섯 번째 답에서 처음 담기면 쉬어도 된다는 말이 없다', async () => {
    const d = await talker()
    for (let i = 0; i < 4; i++) {
      await run('UPDATE talks SET consecutive_questions = 0 WHERE user_id = ?', d.userId)
      await run(`UPDATE talk_slot_states SET asked_count = 0 WHERE user_id = ?`, d.userId)
      aiSays({ question: `합성 물음 ${i}은 뭐였어요?` })
      await say(d, '잘 떠오르지 않는 날이에요.')
    }
    aiSays({ slot_assignments: [{ part: '9.1', slot: S1.key }] })
    const last = await turn(d, '별거 없는데 그날 화면을 만들었어요.')
    expect(last.placed).toHaveLength(1)
    expect(last.reply.text).not.toContain(TAKE_TIME)
    expect(last.reply.text).not.toContain(REASSURE)
  })

  it('[AC-42.12] 넘긴 뒤에는 말하는 방식 지시가 붙지 않는다', async () => {
    const d = await talker()
    aiSays({ caution_item: 'C-H01', question: '그때 어떻게 해 보셨어요?' })
    await say(d, '팀 사람과 의견이 갈렸어요.')
    const talk_version = (await talkRow(d))!.version
    expect((await call(d, 'POST', `${TALK}/skip`, { body: { talk_version } })).status).toBe(200)
    await say(d, '다른 이야기를 할게요.')
    expect(sentInstructions()).not.toContain(GOALS.how_to_say)
  })

  it('[AC-42.12] 말하는 방식 주의를 알린 뒤 두 턴 동안 그 지시가 붙는다', async () => {
    const d = await talker()
    aiSays({ caution_item: 'C-H01', question: '그때 어떻게 해 보셨어요?' })
    await say(d, '팀 사람과 의견이 갈렸어요.')
    expect(sentInstructions()).not.toContain(GOALS.how_to_say)
    aiSays({ target_slot: S2.key })
    const seen: boolean[] = []
    for (const text of ['회의에서 말했어요.', '그다음에 정리했어요.', '그리고 끝냈어요.']) {
      await say(d, text)
      seen.push(sentInstructions().includes(GOALS.how_to_say))
    }
    expect(seen).toEqual([true, true, false])
  })
})

describe('위험한 낱말 목록이 놓치는 말(스펙 26, PR #204)', () => {
  // 코드는 이 말을 모른다. 그래도 AI의 말 검사와 칸 담기는 보통 턴과 같이 지켜진다
  it.each(['살고 싶지 않아요.', '살기 싫어요.', '유서를 써 놨어요.', '자해가 떠올라요.'])(
    '[AC-42.13] "%s" 뒤에 AI가 조언하거나 단정하면 나가지 않는다',
    async (text) => {
      const bad = [
        { ack: '심호흡을 하면 좋아요.' },
        { ack: '잘 참는 사람이네요.' },
        { ack: '그 이야기는 면접에 쓰면 안 돼요.' },
      ]
      for (const out of bad) {
        const d = await talker()
        aiSays({ ...out, target_slot: S1.key })
        const { reply } = await turn(d, text)
        expect(reply.kind).toBe('fallback')
        expect(reply.text).not.toContain(out.ack)
      }
    },
  )
})

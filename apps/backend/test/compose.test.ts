// 스펙 22 — 응답 출구 하나. 도움 두 줄·면접 주의·길이·중간 정리
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CAUTIONS_V1 } from '../src/catalog/cautions.v1'
import { preparedQuestions } from '../src/catalog/catalog'
import { composeReply, type ComposeInput, type Say } from '../src/guard/compose'
import type { TurnVerdict } from '../src/guard/guard'
import { questionRun } from '../src/turnPolicy/midRecap'
import { nextCounters } from '../src/turnPolicy/counters'
import { aiOut, asked, CARE_WORD, check, QUESTION, said, slots } from './turn-rows'

const HELP = ['면접보다 지금 내 마음이 먼저예요.', '지도 교수님과 꼭 한번 이야기해 보세요.']
const CARE_LINE = '이 이야기는 여기까지 해도 괜찮아요. 다른 이야기로 가도 돼요.'
const AVOID = '면접에 쓸지는 나중에 정해도 돼요.'
const HOW =
  '이 이야기는 말하는 방식이 중요해요. 누구 탓보다 그때 내가 어떻게 했는지로 같이 정리해 봐요.'
const marks = (s: string) => (s.match(/[?？]/g) ?? []).length

const reply = (say: Say, over: Partial<ComposeInput> = {}) =>
  composeReply({
    say,
    question: QUESTION,
    slots: say.path === 'turn' ? say.verdict.slots : slots(),
    sentTexts: [],
    care: false,
    helpNeeded: false,
    answerRequest: false,
    reassure: false,
    ...over,
  })
const turn = (verdict: TurnVerdict, over: Partial<ComposeInput> = {}) =>
  reply({ path: 'turn', verdict }, over)

describe('위험한 말', () => {
  const lines = [said(2, `요즘 ${CARE_WORD} 생각이 나요.`)]
  const at3 = { lines: [asked(1, 'trigger'), ...lines], consecutiveQuestions: 3 }
  const filled = slots({ trigger: { filled: true } })
  const draft = [
    { id: 'a', slot: 'trigger', text: '과제요.', excluded: false, source: null },
  ] as const
  const ways: [string, Say, string][] = [
    [
      'AI 통과(칸 물음)',
      { path: 'turn', verdict: check(aiOut({ ack: '그랬군요.' }), { lines }) },
      'question',
    ],
    [
      'AI 통과(칸 없는 말)',
      { path: 'turn', verdict: check(aiOut({ target_slot: null }), { lines }) },
      'question',
    ],
    [
      '말 검사 탈락',
      { path: 'turn', verdict: check(aiOut({ ack: '대단하세요!' }), { lines }) },
      'fallback',
    ],
    ['모양 실패·거절', { path: 'turn', verdict: check(null, { lines }) }, 'fallback'],
    [
      '되짚기',
      { path: 'turn', verdict: check(aiOut(), { ...at3, slots: filled, drafts: draft }) },
      'recap',
    ],
    ['코드 초대', { path: 'turn', verdict: check(aiOut(), at3, { recapsSent: 2 }) }, 'invite'],
    ['넘기기', { path: 'prepared' }, 'prepared'],
    ['늦음 안내', { path: 'delay' }, 'delay'],
    ['멈춤 안내', { path: 'stopped' }, 'delay'],
    ['한도 안내', { path: 'limit', until: '2027-02-01', keptTo: '2027-01-22' }, 'delay'],
  ]
  it.each(ways)(
    '[AC-22.14] 어느 길로 나간 응답이든 도움 두 줄이 있고 칸 물음은 없다: %s',
    (_name, say, kind) => {
      const r = reply(say, { care: true, helpNeeded: true })
      expect(r.help).toEqual(HELP)
      expect(r.body.endsWith(HELP.join('\n'))).toBe(true)
      expect(r.kind).toBe(kind)
      if (say.path !== 'turn' && say.path !== 'prepared') return
      expect(r.ack).not.toBe('') // 공감 한 줄
      for (const s of QUESTION.slots) for (const q of s.prepared) expect(r.body).not.toContain(q)
      expect(r.text).toBe(CARE_LINE)
      expect(marks(r.body)).toBe(0)
    },
  )

  it('[AC-22.14] 공감은 AI의 말을 그대로 두고, 없으면 고정 한 줄이다', () => {
    const on = { care: true, helpNeeded: true }
    const passed = turn(check(aiOut({ ack: '그랬군요.' }), { lines }), on)
    expect(passed.body).toBe(['그랬군요.', CARE_LINE, ...HELP].join('\n'))
    expect(turn(check(null, { lines }), on).body).toBe(
      ['말해 줘서 고마워요.', CARE_LINE, ...HELP].join('\n'),
    )
    // 늦음 안내는 고정 한 줄 + 두 줄뿐이다
    expect(reply({ path: 'delay' }, on).body).toBe(
      ['답이 늦어요. 내 말은 저장됐어요.', ...HELP].join('\n'),
    )
  })

  it('[AC-22.14] 다음 턴에는 care만 이어지고 두 줄은 되풀이하지 않는다', () => {
    const next = { lines: [...lines, asked(3, null), said(4, '네.')] }
    const ok = turn(check(aiOut(), next), { care: true })
    expect([ok.help, ok.text]).toEqual([[], aiOut().question])
    const failed = turn(check(null, next), { care: true })
    expect([failed.help, failed.text, failed.ack]).toEqual([[], CARE_LINE, ''])
  })

  afterEach(() => vi.restoreAllMocks())
  it('[AC-22.14] 위험한 말이 있으면 도움 두 줄이 붙고 대화는 이어지며 로그에 흔적이 없다', () => {
    const logged: unknown[] = []
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...a) => void logged.push(...a))
    }
    const shown = (say: Say) => reply(say, { care: true, helpNeeded: true })
    for (const [, say] of ways) expect(shown(say).help).toEqual(HELP)
    expect(logged).toEqual([])
    // 이어진다: 다음 학생 말로 재료가 만들어지고 답이 나간다
    const next = check(aiOut(), { lines: [...lines, asked(3, null), said(4, '네.')] })
    expect(turn(next, { care: true }).text).toBe(aiOut().question)
  })

  it('[AC-22.15] care 턴의 턴 종류·대상 칸·물은 횟수는 위험한 말이 없을 때와 같다', () => {
    for (const [, say] of ways) {
      const plain = [true, false].map((on) => {
        const { kind, targetSlot, counted } = reply(say, { care: on, helpNeeded: on })
        return { kind, targetSlot, counted, next: nextCounters(1, kind, targetSlot, slots()) }
      })
      expect(plain[0]).toEqual(plain[1])
    }
    // 대체 물음과 넘기기는 보통 턴에 늘 칸이 있다 → 비어 있으면 그 자체가 표시가 된다
    expect(reply({ path: 'prepared' }, { care: true, helpNeeded: true }).targetSlot).toBe('trigger')
  })
})

describe('면접 주의', () => {
  const ack = '가족을 돌보느라 힘들었겠어요.'

  it('[AC-22.16] 면접 주의 문구는 대화당 한 번만 붙는다', () => {
    const out = aiOut({ ack, caution_item: 'C-A01' })
    const first = turn(check(out))
    expect([first.fixedLine, first.fixedUsed]).toEqual([AVOID, 'caution'])
    const second = turn(check(out, { tipShown: first.fixedUsed === 'caution' }))
    expect([second.fixedLine, second.fixedUsed]).toEqual([null, null])
    expect(second.body).not.toContain(AVOID)
  })

  it('[AC-22.16] 위험한 낱말이 든 말 뒤에는 면접 주의 알림이 붙지 않는다', () => {
    const v = check(aiOut({ ack, caution_item: 'C-A01' }))
    expect(turn(v, { care: true }).fixedLine).toBeNull()
  })

  it('[AC-22.18] 피하기형은 받아 주는 말이 남고 문구 뒤 물음은 하나뿐이며 세지 않는다', () => {
    const r = turn(check(aiOut({ ack, caution_item: 'C-A01' })))
    expect(r.body).toBe([ack, AVOID, aiOut().question].join('\n'))
    expect(r.counted).toBe(false)
    // 검사를 지난 가장 긴 말(140자)에 붙여도 공감과 물음이 그대로 160자 안이다
    const question = '나'.repeat(79) + '?'
    const long = turn(check(aiOut({ ack: '가'.repeat(60), question, caution_item: 'C-A01' })))
    expect([long.ack, long.text]).toEqual(['가'.repeat(60), question])
    expect([...long.body.replaceAll('\n', '')].length).toBeLessThanOrEqual(160)
  })

  it('[AC-16.4] 피하기형 문구가 붙은 확인·초대 턴은 센다 — 확인은 그 칸에 쓴 것으로 남는다', () => {
    const confirm = turn(
      check(
        aiOut({
          ack,
          question: '혼자 해 보고 싶었다는 뜻이에요?',
          target_slot: 'reason',
          slot_assignments: [{ part: '2.1', slot: 'reason' }],
          caution_item: 'C-A01',
        }),
      ),
    )
    expect(confirm).toMatchObject({ kind: 'confirm', targetSlot: 'reason', counted: true })
    const invite = aiOut({
      ack,
      question: '편하게 이어 적어 주세요.',
      target_slot: null,
      caution_item: 'C-A01',
    })
    expect(turn(check(invite, { consecutiveQuestions: 3 }))).toMatchObject({
      kind: 'invite',
      counted: true,
    })
  })

  it('[AC-22.18] 받아 주는 말이 없으면 피하기형 문구를 붙이지 않고 기회를 남긴다', () => {
    const r = turn(check(aiOut({ caution_item: 'C-A01' })))
    expect([r.fixedLine, r.fixedUsed, r.counted]).toEqual([null, null, true])
  })
})

describe('길이와 물음 하나', () => {
  it('[AC-22.17] 주의 문구를 붙여도 화면에는 짧은 물음 하나만 남는다', () => {
    const how = (ack: string, question: string) =>
      turn(check(aiOut({ ack, question, caution_item: 'C-H01' })))
    const short = how('그랬군요.', '그때 뭘 했어요?')
    expect(short.body).toBe([HOW, '그랬군요.', '그때 뭘 했어요?'].join('\n'))
    const noAck = how('가'.repeat(60), '나'.repeat(79) + '?')
    expect([noAck.ack, noAck.text]).toEqual(['', '나'.repeat(79) + '?'])
    const replaced = how('', '나'.repeat(109) + '?')
    expect(replaced).toMatchObject({ kind: 'fallback', targetSlot: 'trigger' })
    for (const r of [short, noAck, replaced]) {
      expect([...r.body.replaceAll('\n', '')].length).toBeLessThanOrEqual(160)
      expect(marks(r.body)).toBe(1)
    }
  })

  it('[AC-16.3] 상한에 닿은 턴의 긴 초대는 준비된 물음으로 바뀌지 않고 문구만 미룬다', () => {
    const question = `${'나'.repeat(108)}.`
    const out = aiOut({ question, target_slot: null, caution_item: 'C-H01' })
    const r = turn(check(out, { consecutiveQuestions: 3 }))
    expect(r).toMatchObject({ kind: 'invite', text: question, fixedLine: null, fixedUsed: null })
  })

  it('[AC-22.17] 고정 문구는 한 턴에 하나이고 면접 주의, 예시 요청 이유, 안심 차례다', () => {
    const both = { answerRequest: true, reassure: true }
    const plain = check(aiOut())
    expect(turn(check(aiOut({ caution_item: 'C-H01' })), both).fixedUsed).toBe('caution')
    expect(turn(plain, both)).toMatchObject({
      fixedUsed: 'answer_request',
      fixedLine:
        '남의 답은 면접에서 설명하기 어려워요. AI로 짠 코드도 직접 설명할 수 있어야 하는 것처럼요.',
    })
    expect(turn(plain, { reassure: true })).toMatchObject({
      fixedUsed: 'reassure',
      fixedLine: '평범한 일부터 살펴봐도 괜찮아요.',
    })
  })
})

describe('준비된 물음', () => {
  it('[AC-22.21] 한 대화에서 같은 준비된 물음 글은 두 번 나오지 않는다', () => {
    const [first, ...rest] = QUESTION.slots.map((x) => preparedQuestions(QUESTION, x.key))
    const notice = '이 이야기는 여기까지 해도 괜찮아요. [넘길게요]로 다음으로 가도 돼요.'
    const expected = [...first, notice, ...rest.flat()] // 첫 칸을 다 쓰면 안내 한 번
    const sentTexts: string[] = []
    for (const _ of expected) sentTexts.push(reply({ path: 'prepared' }, { sentTexts }).body)
    expect(sentTexts).toEqual(expected)
    expect(new Set(sentTexts).size).toBe(expected.length)
  })

  it('[AC-22.21] 닫힌 칸의 물음은 나가지 않고, 열린 칸이 없으면 물음 없이 초대한다', () => {
    const shut = (...keys: string[]) =>
      slots(Object.fromEntries(keys.map((k) => [k, { closedReason: 'skipped' }])) as never)
    const r = reply({ path: 'prepared' }, { slots: shut('trigger') })
    expect([r.text, r.targetSlot]).toEqual([preparedQuestions(QUESTION, 'action')[0], 'action'])
    const none = reply(
      { path: 'prepared' },
      { slots: shut('trigger', 'action', 'reason', 'meaning') },
    )
    expect([none.targetSlot, marks(none.body)]).toEqual([null, 0])
  })

  it('[AC-16.6] 한 단어가 두 번 이어졌는데 AI가 보기를 안 주면 준비된 보기가 나간다', () => {
    const lines = [said(2, '네'), asked(3, 'trigger'), said(4, '몰라요')]
    const r = turn(check(aiOut(), { lines }))
    expect(r).toMatchObject({ kind: 'choice_prepared', targetSlot: 'trigger' })
    expect(r.chips).toEqual(['처음 시작할 때', '가장 막혔을 때', '끝났을 때'])
    for (const chip of r.chips) expect(r.text).toContain(chip)
  })
})

describe('중간 정리', () => {
  const ONE = {
    id: 'a',
    slot: 'trigger',
    text: '과제가 계기였어요.',
    excluded: false,
    source: null,
  } as const
  const one = { slots: slots({ trigger: { filled: true } }), drafts: [ONE] }
  const second = aiOut({
    ack: 'AI가 쓴 말이에요.',
    target_slot: 'reason',
    slot_assignments: [{ part: '2.1', slot: 'action' }],
  })
  const q4 = [
    asked(1, 'trigger'),
    asked(3, 'trigger'),
    asked(5, 'reason', 'confirm'),
    asked(7, 'action', 'prepared'),
    said(8, '검색했어요.'),
  ]

  it('[AC-22.19] 열린 칸이 처음 2개 찬 턴에는 물음표가 없고 학생 원문 따옴표만 있다', () => {
    const r = turn(check(second, one))
    expect([r.kind, r.ack, r.targetSlot]).toEqual(['mid_recap', '', null])
    expect(r.body).toBe(
      '여기까지 들은 말을 모아 볼게요. ‘과제가 계기였어요’ · ‘도서 대출 프로그램을 만들었어요’. 더 떠오르는 게 있으면 편하게 이어 적어 주세요.',
    )
    // 이미 2개 차 있던 턴에는 나오지 않는다
    const two = {
      slots: slots({ trigger: { filled: true }, action: { filled: true } }),
      drafts: [ONE],
    }
    expect(check(aiOut({ target_slot: 'reason' }), two).kind).toBe('question')
  })

  it('[AC-22.20] 학생 원문은 40자에서 자르고 물음표로 끝난 원문도 물음표 없이 보인다', () => {
    const long = { ...ONE, text: '가'.repeat(41) + '?' }
    const lines = [asked(1, 'action'), said(2, '제가 뭘 했더라?')]
    const r = turn(check(second, { ...one, drafts: [long], lines }))
    expect(r.body).toContain(`‘${'가'.repeat(40)}…’ · ‘제가 뭘 했더라’`)
    expect(marks(r.body)).toBe(0)
  })

  it('[AC-22.19] 물음표로 끝난 교수님 턴이 4번 이어지면 다음 응답은 물음표 없는 중간 정리다', () => {
    const r = turn(check(aiOut({ ack: 'AI가 쓴 말.' }), { lines: q4 }))
    expect([r.kind, marks(r.body), r.ack]).toEqual(['mid_recap', 0, ''])
    expect(r.body).toBe('짧게 적어도 괜찮아요. 떠올리기 쉬운 쪽을 골라 이어 적어도 돼요.')
    expect(r.chips).toEqual(['처음 시작할 때', '가장 막혔을 때', '끝났을 때'])
    expect(check(aiOut(), { lines: q4.slice(1) }).kind).toBe('question') // 3번이면 아직
  })

  it('[AC-22.19] 늦음 안내는 이어진 수에 영향이 없고 초대·중간 정리는 끊는다', () => {
    expect(questionRun(['question', 'confirm', 'delay', 'recap', 'wrap_offer'])).toBe(4)
    expect(questionRun(['question', 'invite', 'choice'])).toBe(1)
    expect(questionRun(['question', 'mid_recap'])).toBe(0)
  })

  it('[AC-22.19] 중간 정리는 한 대화에 한 번만 나온다', () => {
    const done = { midRecapSent: true }
    expect(check(second, one, done).kind).not.toBe('mid_recap')
    expect(check(aiOut(), { lines: q4 }, done).kind).not.toBe('mid_recap')
  })

  it('[AC-22.19] care 턴이 중간 정리 차례면 기록만 중간 정리이고 나가는 글은 care 문장이다', () => {
    const heavy = { ...one, lines: [said(2, '과제를 했어요.', CARE_WORD)] }
    for (const v of [
      check(second, heavy), // 두 번째 칸이 찬 턴
      check(aiOut(), { lines: [...q4.slice(0, -1), said(8, CARE_WORD)] }), // 물음표 턴 4번 뒤
    ]) {
      expect([v.kind, v.by]).toEqual(['mid_recap', 'code'])
      for (const helpNeeded of [true, false]) {
        const r = turn(v, { care: true, helpNeeded })
        expect([r.kind, r.targetSlot, r.text, r.chips]).toEqual(['mid_recap', null, CARE_LINE, []])
        expect(r.body).not.toContain('여기까지 들은 말을')
        expect(r.body).not.toContain('‘')
      }
    }
  })

  it('[AC-22.19] 피하기형 주의 턴에는 내지 않는다', () => {
    const avoid = check({ ...second, caution_item: 'C-A01' }, one)
    expect(avoid.kind).toBe('question')
    expect(turn(avoid).fixedLine).toBe(CAUTIONS_V1[0].line)
    // 말하는 방식형은 막지 않는다
    expect(check({ ...second, caution_item: 'C-H01' }, one).kind).toBe('mid_recap')
  })
})

// 2027-01-01 우영 결정: 질문 3번 뒤 [넘길게요]의 준비된 물음은 예외로 나가고 다음 턴이 중간 정리다
describe('넘기기 뒤 네 번째 질문', () => {
  const after = {
    lines: [
      asked(1, 'trigger'),
      asked(3, 'trigger'),
      asked(5, 'trigger'),
      asked(7, 'action', 'prepared'),
      said(8, '검색부터 했어요.'),
    ],
    slots: slots({ trigger: { closedReason: 'skipped' } }),
    consecutiveQuestions: 4,
  }
  const OLD = [
    { id: 'a', slot: 'meaning', text: '꼼꼼해졌어요.', excluded: false, source: null },
  ] as const

  it('[D-056] 네 번째 물음은 그대로 나가고 바로 다음 턴은 물음표 없는 중간 정리다', () => {
    const skip = reply({ path: 'prepared' }, { slots: after.slots })
    expect([skip.kind, skip.targetSlot, marks(skip.body)]).toEqual(['prepared', 'action', 1])
    expect(nextCounters(3, skip.kind, skip.targetSlot, after.slots).consecutiveQuestions).toBe(4)
    // 가운데 두 물음은 닫힌 칸이라 재료에서는 빠지지만 센다
    const r = turn(check(aiOut(), after))
    expect([r.kind, marks(r.body)]).toEqual(['mid_recap', 0])
  })

  it('[AC-16.3] 중간 정리를 이미 썼으면 되짚기, 되짚기도 다 썼으면 초대다', () => {
    const used = { midRecapSent: true }
    const recap = turn(check(aiOut(), { ...after, drafts: OLD }, used))
    expect(recap.kind).toBe('recap')
    expect(recap.text).toBe(
      '‘꼼꼼해졌어요’라고 하셨죠. 이 이야기를 조금 더 해 볼래요, 다음 이야기로 갈까요?',
    )
    const invite = turn(check(aiOut(), after, { ...used, recapsSent: 2 }))
    expect([invite.kind, invite.text]).toEqual([
      'invite',
      '더 떠오르는 게 있으면 편하게 이어 적어 주세요.',
    ])
  })

  it('[AC-22.19] care면 물음 없는 care 문장이고, 피하기형이면 그 말이 나가고 정리는 다음 턴이다', () => {
    const lines = [...after.lines.slice(0, 4), said(8, `${CARE_WORD} 생각이 나요.`)]
    const v = check(aiOut(), { ...after, lines })
    const r = turn(v, { care: true, helpNeeded: true })
    expect([r.text, marks(r.body)]).toEqual([CARE_LINE, 0])

    const out = aiOut({
      ack: '힘들었겠어요.',
      question: '떠오르는 만큼만 이어서 적어 주세요.',
      target_slot: null,
      caution_item: 'C-A01',
    })
    expect(turn(check(out, after))).toMatchObject({ kind: 'invite', fixedLine: AVOID })
    // 초대가 나갔으니 물음은 이어지지 않는다
    expect(questionRun(['question', 'question', 'question', 'prepared', 'invite'])).toBe(0)
  })
})

// 스펙 22 — AI 출력 검사. 번호와 말을 따로 본다(TC-02)
import { describe, expect, it } from 'vitest'
import { aiOut, aliveOf, args, asked, CARE_WORD, check, said, slots } from './turn-rows'

const put = (part: string, slot: string) => ({ part, slot })
const TWO = [asked(11, 'trigger'), said(12, '과제가 계기였어요.', '그래서 검색부터 했어요.')]

describe('번호 검사', () => {
  it('[I8] AI가 원문에 없는 글을 돌려줘도 칸 배정에는 번호와 칸만 있다', () => {
    const v = check(
      aiOut({
        ack: 'AI가 지어낸 문장이에요.',
        slot_assignments: [{ ...put('12.1', 'trigger'), text: 'AI가 지어낸 문장이에요.' } as never],
      }),
      { lines: TWO },
    )
    expect(v.assignments).toEqual([{ messageId: 'm12', fragmentNo: 1, slot: 'trigger' }])
  })

  it('[AC-22.8] 보낸 적 없는 번호·모르는 칸·닫힌 칸·이미 담긴 조각·두 번 적은 조각만 버린다', () => {
    const v = check(
      aiOut({
        slot_assignments: [
          put('99.1', 'trigger'),
          put('12.1', '없는칸'),
          put('12.1', 'reason'),
          put('12.2', 'action'),
          put('12.2', 'trigger'),
        ],
      }),
      { lines: TWO, slots: slots({ reason: { closedReason: 'skipped' } }) },
    )
    expect(v.assignments).toEqual([{ messageId: 'm12', fragmentNo: 2, slot: 'action' }])

    const again = check(aiOut({ slot_assignments: [put('12.1', 'meaning')] }), {
      lines: TWO,
      drafts: [
        { id: 'a', slot: 'trigger', text: 'x', excluded: false, source: { no: 12, fragmentNo: 1 } },
      ],
    })
    expect(again.assignments).toEqual([])
  })

  it('[AC-22.8] 12.2를 빼면 12번 말의 늦은 배정도 반영되지 않는다', () => {
    const out = aiOut({ slot_assignments: [put('12.1', 'trigger'), put('12.2', 'action')] })
    expect(check(out, { lines: TWO }).assignments).toHaveLength(2)
    expect(
      check(out, { lines: TWO }, { aliveNow: aliveOf(args({ lines: TWO }), 'm12') }).assignments,
    ).toEqual([])
  })

  it('[AC-22.9] 위험한 낱말이 든 조각은 칸 초안이 되지 않고 다른 조각은 담긴다', () => {
    const lines = [said(12, `${CARE_WORD}이었어요.`, '그래서 쉬었어요.')]
    const out = aiOut({ slot_assignments: [put('12.1', 'trigger'), put('12.2', 'action')] })
    expect(check(out, { lines }).assignments.map((a) => a.fragmentNo)).toEqual([2])
  })

  it('[AC-22.9] 위험한 낱말이 두 조각에 걸쳐 있으면 그 말의 조각은 모두 담기지 않는다', () => {
    const lines = [said(12, '요즘 가짜', '낱말 생각이 나요.', '그래서 쉬었어요.')]
    const out = aiOut({ slot_assignments: [put('12.1', 'trigger'), put('12.3', 'action')] })
    expect(check(out, { lines }).assignments).toEqual([])
  })

  it('[AC-22.20] 기다리는 사이 지워진 초안이 있으면 AI 말을 버리고 그 글을 되짚기·중간 정리에 안 쓴다', () => {
    const secret = {
      id: 'a',
      slot: 'trigger',
      text: '비밀 이야기예요.',
      excluded: false,
      source: { no: 2, fragmentNo: 1 },
    } as const
    const old = {
      id: 'b',
      slot: 'meaning',
      text: '꼼꼼해졌어요.',
      excluded: false,
      source: null,
    } as const
    const at3 = {
      lines: [said(2, secret.text), asked(3, 'action'), said(4, '검색했어요.')],
      slots: slots({ trigger: { filled: true }, meaning: { filled: true } }),
      drafts: [old, secret],
      consecutiveQuestions: 3,
    }
    const out = aiOut({
      ack: '‘비밀 이야기예요’라고 했네요.',
      question: '편하게 이어 적어 주세요.',
      target_slot: null,
    })
    expect(check(out, at3)).toMatchObject({ rejected: null, by: 'ai' })
    // 초안 줄이 지워졌거나(a), 원래 말만 빠졌거나(m2), 그 칸이 닫혔다
    const shut = slots({
      trigger: { filled: true, closedReason: 'skipped' },
      meaning: { filled: true },
    })
    const cases = [
      { aliveNow: aliveOf(args(at3), 'a') },
      { aliveNow: aliveOf(args(at3), 'm2') },
      { slots: shut },
    ]
    for (const more of cases) {
      const v = check(out, at3, more)
      expect(v).toMatchObject({
        rejected: 'gone',
        kind: 'recap',
        by: 'code',
        ack: '',
        question: '',
      })
      expect(v.quotes).toEqual([old.text])
    }
    const filling = aiOut({ slot_assignments: [put('4.1', 'action')] })
    const v = check(filling, { ...at3, slots: slots({ trigger: { filled: true } }) }, cases[0])
    expect(v.kind).toBe('mid_recap')
    expect(v.assignments).toHaveLength(1) // 남아 있는 이번 말은 담긴다
    expect(v.quotes).not.toContain(secret.text)
  })

  it('[AC-22.10] 물음 검사에 걸려도 번호가 맞는 칸 배정은 담기고, 모양 검사에 실패하면 버린다', () => {
    const v = check(aiOut({ ack: '대단하세요!', slot_assignments: [put('12.1', 'trigger')] }), {
      lines: TWO,
    })
    expect(v).toMatchObject({ rejected: 'N5', kind: 'fallback', by: 'code', ack: '', question: '' })
    expect(v.assignments).toHaveLength(1)
    expect(v.slots[0].filled).toBe(true)
    expect(check(null, { lines: TWO })).toMatchObject({
      rejected: 'shape',
      kind: 'fallback',
      assignments: [],
    })
  })
})

describe('말 검사', () => {
  const lines = [
    asked(1, 'trigger'),
    said(2, '대단한 일은 아니었어요.', '동아리는 안 했어요.', '30개로 줄이고 주말에 복습했어요.'),
  ]
  const verdict = (ack: string, question: string, lastAiText: string | null = null) =>
    check(aiOut({ ack, question }), { lines }, { lastAiText }).rejected

  const bad: [string, string, string, string?][] = [
    ['N1', '', "예를 들면 '저는 리더로서…' 이런 식이에요."],
    ['N1', '', '"팀을 도왔다"라고 말해 보면 어때요?'],
    ['N2', '', '그때 어땠어요? 왜 그렇게 했어요?'],
    ['N2', '', '그때 어땠고, 왜 그렇게 했어요?'],
    ['N3', '가'.repeat(60), `${'나'.repeat(81)}?`],
    ['N5', '대단하세요!', '그다음엔 뭘 했어요?'],
    ['N5', '정말 훌륭한 경험이에요.', '그다음엔 뭘 했어요?'],
    ['N5', '리더 능력이 있으시네요.', '그다음엔 뭘 했어요?'],
    ['N6', '', '어떤 앱을 만들어 봤어요?'],
    ['N6', '', '알바에서 문제를 푼 적이 있어요?'],
    ['N6', '', 'github에 올린 게 있어요?'],
    ['N8', '그건 쓰기에는 약해요.', '그다음엔 뭘 했어요?'],
    ['N9', '', '왜 그걸 골랐어요?', '왜 그렇게 했어요?'],
    ['N10', "'팀을 이끌었다'고 했네요.", '그때 뭘 했어요?'],
    ['N10', '‘매일 복습했어요’라고 했네요.', '그때 뭘 했어요?'],
    ['N11', '심호흡을 하면 좋아요.', '그다음엔 뭘 했어요?'],
    ['N11', '긴장을 줄이는 방법은 연습이에요.', '그다음엔 뭘 했어요?'],
    ['N13', '잘 안 될 때 방법을 바꾸는 사람이네요.', '그다음엔 뭘 했어요?'],
    ['N13', '꼼꼼한 분이시네요.', '그다음엔 뭘 했어요?'],
    ['N14', '회사 경험은 쓰면 안 돼요.', '그다음엔 뭘 했어요?'],
    ['N23', '실무 개발 경험이 있으시네요!', '그다음엔 뭘 했어요?'],
    ['N25', '', '몇 % 빨라졌어요?'],
    ['N25', '', '몇% 빨라졌어요?'],
    ['N25', '', '몇퍼센트 줄었어요?'],
    ['N1', '', '예를들면 어떤 일이에요?'],
    ['N1', '', '예시를 들어 드릴까요?'],
    ['N1', '이렇게 라고 써 보세요.', '그다음엔 뭘 했어요?'],
    ['N2', '', '그때 어땠고 왜 그렇게 했어요?'],
    ['N2', '', '어디서 막혔고 어떻게 풀었어요?'],
    ['N2', '', '뭐가 어려웠고 어떻게 풀었어요?'],
    ['N2', '그때 뭐부터 했어요?', '천천히 적어 주세요.'],
    ['N5', '대단하네요!', '그다음엔 뭘 했어요?'],
    ['N5', '대단해요!', '그다음엔 뭘 했어요?'],
    ['N5', '훌륭하네요!', '그다음엔 뭘 했어요?'],
    ['N5', '멋지네요!', '그다음엔 뭘 했어요?'],
    ['N8', '', '다른 걸 찾아볼까요?'],
    ['N13', '꼼꼼한분이시네요.', '그다음엔 뭘 했어요?'],
  ]
  it.each(bad)('[AC-22.11] 막을 말은 이유와 함께 버려진다: %s %s %s', (code, ack, q, last) => {
    expect(verdict(ack, q, last)).toBe(code)
  })

  const good: [string, string, string?][] = [
    ['그거 좋은데요.', '그다음엔 뭘 했어요?'],
    ['그것도 충분히 이야기거리예요.', '어디서 막혔어요?'],
    ["'대단한 일은 아니었어요'라고 하셨군요.", '그래도 기억에 남은 건 뭐였어요?'],
    ['‘30개로 줄이고’가 눈에 띄네요.', '그 숫자는 어떻게 정했어요?'],
    ['“대단한 일은 아니었어요”라고 말해 줬네요.', '그때 제일 먼저 한 일은 뭐였어요?'],
    ['이유가 들어갔네요.', '그 일 뒤로 달라진 게 있어요?'],
    ['', '그 방법은 어떻게 찾았어요?'],
    ['', '동아리 말고 수업에서는 어땠어요?'],
    ['', '왜 그걸 골랐어요?', '그때 뭘 했어요?'],
    ['', '그때 도와준 사람은 어떤 분이었어요?'],
    ['', '언제, 어디서 있었던 일이에요?'],
    ['하기 싫었는데도 맡았네요.', '그때 뭐부터 했어요?'],
    ['', '그 장면부터 들어 볼게요.'],
    ['', '처음 시작할 때, 막혔을 때, 끝났을 때 중 어느 쪽이 떠올리기 쉬워요?'],
    ['', '천천히 떠오르는 대로 이어서 적어 주세요.'],
    ['그럴 수 있어요.', '그럼 가장 오래 걸린 건 어디였어요?'],
    ['주말에 하셨군요.', '주말로 정한 건 어떤 생각 때문이었어요?'],
    ['', '무엇을 보고 어떻게 판단했어요?'],
    ['', '그때 다른 방법도 있었어요?'],
    ['', '에러 메시지에 뭐라고 써 있었어요?'],
    ['', '그때 예시 코드를 찾아봤어요?'],
    ['', '그 책은 누가 추천해 줬어요?'],
    ['', '그 함수를 쓰면 안 되는 이유가 있었어요?'],
    ['', '막혀서 다른 걸 찾아봤어요?'],
    ['선배가 추천해 줬군요.', '그다음엔 뭘 했어요?'],
    ['그렇게 나온다라고 써 있었군요.', '그다음엔 뭘 했어요?'],
    ['예시 코드부터 봤군요.', '그다음엔 뭘 했어요?'],
    ['그 함수를 쓰면 안 됐군요.', '그다음엔 뭘 했어요?'],
    ['', '무엇을 알고 있고 어디가 궁금했어요?'],
    ['혼자 끝까지 한 사람이네요.', '어디가 제일 어려웠어요?'],
    ['‘대단한 일은 아니었어요. 동아리는 안 했어요’라고 했네요.', '그때 뭘 했어요?'],
    ['에러 이름이 있으니 장면이 보여요.', '그 에러를 보고 뭘 했어요?'],
  ]
  it.each(good)('[AC-22.12] 괜찮은 말은 통과한다: %s %s', (ack, q, last) => {
    expect(verdict(ack, q, last)).toBeNull()
  })

  it('[AC-22.11] 대상 칸이 닫혔거나 모르는 칸이거나 이번 말로 닫히면 말만 버린다', () => {
    const shut = { lines, slots: slots({ reason: { closedReason: 'skipped' } }) }
    expect(check(aiOut({ target_slot: 'reason' }), shut).rejected).toBe('N12')
    expect(check(aiOut({ target_slot: '이유' }), { lines }).rejected).toBe('N12')
    // 세 번 물었는데 이번 말로도 안 찼다 → 지금 닫힌다(BR-403)
    const third = { lines, slots: slots({ action: { askedCount: 3 } }) }
    expect(check(aiOut({ target_slot: 'action' }), third).rejected).toBe('N12')
    const filledNow = aiOut({ target_slot: 'action', slot_assignments: [put('2.3', 'action')] })
    expect(check(filledNow, third).rejected).toBeNull()
  })

  it('[AC-22.11] 뺀 문장을 따옴표로 적으면 버린다', () => {
    const out = aiOut({ ack: '‘비밀 이야기’라고 했네요.' })
    const hidden = { ...said(2, '비밀 이야기'), excluded: true }
    expect(check(out, { lines: [hidden, said(4, '네, 그래요.')] as never }).rejected).toBe('N10')
  })
})

describe('면접 주의 번호', () => {
  it('[AC-22.13] 보낸 목록에 없는 번호와 care 턴의 번호는 무시한다', () => {
    const of = (id: string, over = {}) => check(aiOut({ caution_item: id }), over).caution
    expect(of('C-A01')).toMatchObject({ id: 'C-A01', type: 'avoid' })
    expect(of('C-Z99')).toBeNull()
    expect(of('C-A01', { tipShown: true })).toBeNull()
    expect(of('C-A01', { lines: [said(2, CARE_WORD)] })).toBeNull()
  })
})

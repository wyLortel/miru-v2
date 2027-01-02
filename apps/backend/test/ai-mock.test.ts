// 가짜 교수님(스펙 23 AC-23.16) — 재료만 보고 늘 같은 답을 낸다. 학생 글은 합성만(D-048-4).
import { describe, expect, it } from 'vitest'
import { mockTurn } from '../src/aiGateway/mock'
import { OUTPUTS } from '../src/aiGateway/schemas'
import { catalog } from '../src/catalog/catalog'
import type { SlotKey } from '../src/catalog/types'
import { checkTurnOutput } from '../src/guard/guard'
import { buildTurnInput, type TurnInputArgs } from '../src/talk/context'
import { aliveOf, args, asked, QUESTION, said, slots } from './turn-rows'

const [S1, S2] = QUESTION.slots
const answer = (over: Partial<TurnInputArgs> = {}) => mockTurn(buildTurnInput(args(over))!.input)
const filled = { filled: true }

describe('가짜 교수님', () => {
  it('[AC-23.16] 이번 말의 조각을 바로 앞 물음의 칸에 배정하고 다음 빈 칸의 준비된 물음을 낸다', () => {
    expect(answer({ lines: [asked(0, S1.key), said(1, '하나.', '둘.')] })).toEqual({
      ack: '',
      question: S2.prepared[0],
      target_slot: S2.key,
      slot_assignments: [
        { part: '1.1', slot: S1.key },
        { part: '1.2', slot: S1.key },
      ],
      caution_item: null,
    })
  })

  it('[AC-23.16] 같은 재료면 늘 같은 답이고 물은 횟수가 오르면 다음 준비된 물음이다', () => {
    const over = { slots: slots({ [S2.key]: { askedCount: 1 } }) }
    expect(answer(over)).toEqual(answer(over))
    expect(answer(over).question).toBe(S2.prepared[1])
  })

  it('[AC-23.16] 바로 앞 물음의 칸이 닫혔으면 첫 열린 칸에 배정한다', () => {
    const closed = slots({ [S1.key]: { closedReason: 'skipped' } })
    const out = answer({ slots: closed, lines: [asked(0, S1.key), said(1, '말')] })
    expect(out.slot_assignments).toEqual([{ part: '1.1', slot: S2.key }])
  })

  it('[AC-23.16] 버튼만 누른 말은 배정이 없고 열린 칸이 없으면 대상 칸도 없다', () => {
    expect(answer({ lines: [asked(0, S1.key), said(1)] }).slot_assignments).toEqual([])
    const all = (o: object) =>
      slots(Object.fromEntries(QUESTION.slots.map((s) => [s.key, o])) as Record<SlotKey, object>)
    const none = answer({ slots: all({ closedReason: 'skipped' }), lines: [said(1, '말')] })
    expect([none.target_slot, none.slot_assignments]).toEqual([null, []])
    expect(answer({ slots: all(filled) }).target_slot).not.toBeNull()
  })

  it('[AC-23.16] 모든 문항의 모든 준비된 물음이 모양 검사와 말 검사를 지난다', () => {
    for (const question of catalog.listQuestions()) {
      for (const target of question.slots) {
        for (const askedCount of target.prepared.keys()) {
          const state = question.slots.map((s) => ({
            key: s.key,
            role: s.role,
            filled: s !== target,
            askedCount: s === target ? askedCount : 0,
            closedReason: null,
            confirmUsed: false,
          }))
          // 말이 짧으면 보기 물음만 허용되므로 길게 쓴다
          const text = '합성 문장입니다. 이것저것 해 보았습니다.'
          const a = args({ question, slots: state, lines: [said(1, text)] })
          const sent = buildTurnInput(a)!
          const output = OUTPUTS.turn.schema.parse(mockTurn(sent.input))
          expect(output.question).toBe(target.prepared[askedCount])
          const verdict = checkTurnOutput({
            output: { ...output, slot_assignments: [] },
            sent,
            slots: state,
            aliveNow: aliveOf(a),
            lastAiText: null,
            recapsSent: 0,
            midRecapSent: true,
          })
          expect([question.code, output.question, verdict.rejected]).toEqual([
            question.code,
            output.question,
            null,
          ])
        }
      }
    }
  })
})

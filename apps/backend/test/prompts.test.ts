// 스펙 42 — 교수님 지침 조립. 문장이 좋은지는 사람이 본다. 여기서는 "맞는 것만 들어가나"를 본다
import { describe, expect, it } from 'vitest'
import { OUTPUTS } from '../src/aiGateway/schemas'
import { catalog } from '../src/catalog/catalog'
import { findFault } from '../src/guard/utterance'
import { buildInstructions, MAX_INSTRUCTIONS, type PromptTurn } from '../src/prompts/build'
import { EXAMPLES, FIXED, GOALS, GUIDES, MODE_LINES, OUTPUT } from '../src/prompts/professor.v1'
import type { Mode } from '../src/talk/context'
import type { Phase } from '../src/turnPolicy/phase'
import type { AiTurnKind } from '../src/turnPolicy/types'

const QUESTIONS = catalog.listQuestions()
const byCode = (code: string) => QUESTIONS.find((q) => q.code === code)!
const PHASES: Phase[] = ['open', 'open_choices', 'process', 'reflect']
const MODES: Mode[] = ['normal', 'memory_help', 'rephrase', 'answer_request', 'how_to_say']
const KINDS: AiTurnKind[][] = [['choice'], ['confirm'], ['question', 'choice', 'confirm', 'invite']]
const build = (over: Partial<PromptTurn> = {}) =>
  buildInstructions({
    question: byCode('why_engineer'),
    phase: 'process',
    mode: 'normal',
    care: false,
    allowed: ['question'],
    turnNo: 0,
    ...over,
  })
const goalsIn = (text: string) =>
  Object.entries(GOALS)
    .filter(([, line]) => text.includes(line))
    .map(([key]) => key)
const examplesIn = (text: string) =>
  Object.entries(EXAMPLES)
    .filter(([, bank]) => bank.some((e) => text.includes(e)))
    .map(([key]) => key)

describe('지침 조립', () => {
  it('[AC-42.4] 목표 하나·예시 하나와 이번 턴의 허용 종류만 들어간다', () => {
    for (const phase of PHASES) {
      const text = build({ phase, allowed: ['question', 'confirm'] })
      expect([goalsIn(text), examplesIn(text)]).toEqual([[phase], [phase]])
      expect(text).toContain('이번 턴에 할 수 있는 것: 질문, 확인\n')
      expect(text.startsWith(FIXED) && text.endsWith(OUTPUT)).toBe(true)
    }
    // 과정 예시는 둘이라 번갈아 나온다
    const [first, second] = EXAMPLES.process
    expect(build({ turnNo: 2 })).toContain(first)
    expect(build({ turnNo: 3 })).toContain(second)
  })

  it('[AC-42.4] 미래형 문항은 어느 단계든 미래형 목표와 예시를 쓴다', () => {
    const question = QUESTIONS.find((q) => q.type === 'future_hope')!
    for (const phase of PHASES) {
      const text = build({ question, phase })
      expect([goalsIn(text), examplesIn(text)]).toEqual([['future'], ['future']])
    }
  })

  it('[AC-42.4] 모드에 맞는 지시와 예시가 들어간다', () => {
    const said = build({ mode: 'how_to_say' })
    expect([goalsIn(said), examplesIn(said)]).toEqual([['how_to_say'], ['how_to_say']])
    const asked = build({ mode: 'answer_request' })
    expect([goalsIn(asked), examplesIn(asked)]).toEqual([['process'], ['answer_request']])
    expect(asked).toContain(MODE_LINES.answer_request)
    for (const mode of ['memory_help', 'rephrase'] as const) {
      expect(build({ mode })).toContain(MODE_LINES[mode])
    }
    const choice = build({ allowed: ['choice'] })
    expect(choice).toContain(MODE_LINES.only_choice)
    expect(examplesIn(choice)).toEqual(['open_choices'])
  })

  it('[AC-42.5] care면 다른 목표·모드·예시·출발점이 하나도 없다', () => {
    for (const mode of MODES) {
      const text = build({ care: true, mode, question: byCode('why_japan') })
      expect([goalsIn(text), examplesIn(text)]).toEqual([['care'], []])
      for (const line of [...Object.values(MODE_LINES), ...Object.values(GUIDES)]) {
        expect(text).not.toContain(line)
      }
    }
  })

  it('[AC-42.6] 어떤 조합이든 글자 예산 안이다', () => {
    let longest = 0
    for (const question of QUESTIONS)
      for (const phase of PHASES)
        for (const mode of MODES)
          for (const allowed of KINDS)
            for (const turnNo of [0, 1])
              longest = Math.max(longest, build({ question, phase, mode, allowed, turnNo }).length)
    expect(longest).toBeLessThanOrEqual(MAX_INSTRUCTIONS)
  })
})

describe('교수님 방식 파일', () => {
  it('[AC-42.7] 출발점은 있는 문항에만 적혀 있다', () => {
    for (const code of Object.keys(GUIDES)) expect(byCode(code)).toBeDefined()
  })

  it('[AC-42.7] 예시의 답은 모양이 맞고, 보인 학생 말의 번호와 칸 키만 쓴다', () => {
    const keys = new Set(QUESTIONS.flatMap((q) => q.slots.map((s) => s.key as string)))
    for (const example of Object.values(EXAMPLES).flat()) {
      const [shown, json] = example.split('[출력]\n')
      const out = OUTPUTS.turn.schema.parse(JSON.parse(json))
      for (const { part, slot } of out.slot_assignments) {
        expect(shown).toContain(`[${part}]`)
        expect(keys).toContain(slot)
      }
      if (out.target_slot) expect(keys).toContain(out.target_slot)
    }
  })

  it('[AC-42.7] 어떤 조합이든 예시의 칸 키는 그 문항의 칸에 있다', () => {
    const wrong = new Set<string>()
    for (const question of QUESTIONS)
      for (const phase of PHASES)
        for (const mode of MODES)
          for (const allowed of KINDS)
            for (const turnNo of [0, 1]) {
              const text = build({ question, phase, mode, allowed, turnNo })
              const keys = [...text.matchAll(/"(?:target_slot|slot)":"(\w+)"/g)].map((m) => m[1])
              const known = question.slots.map((s) => s.key as string)
              for (const key of keys) if (!known.includes(key)) wrong.add(`${question.code} ${key}`)
            }
    expect([...wrong]).toEqual([])
  })

  it('[AC-42.7] 예시의 답은 말 검사를 지난다', () => {
    const faults = Object.entries(EXAMPLES).flatMap(([tag, bank]) =>
      bank.flatMap((example) => {
        const [shown, json] = example.split('[출력]\n')
        const out = OUTPUTS.turn.schema.parse(JSON.parse(json))
        const heard = { studentTexts: [shown], questionTitle: '', lastAiText: null }
        const fault = findFault(out.ack, out.question, heard)
        return fault ? [[tag, fault]] : []
      }),
    )
    // 원본의 예시 3은 한 물음에 물음표가 둘이라 우리 검사(N2)에 걸린다. 문장은 우영이 고친다 —
    // 고치면 이 줄이 빨개지니 빈 목록으로 바꾼다(스펙 42 정한 것 6)
    expect(faults).toEqual([['answer_request', 'N2']])
  })
})

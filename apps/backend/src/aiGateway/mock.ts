// 가짜 교수님(AI_MODE=mock). 재료 글만 보고 늘 같은 답을 낸다 — 시험과 화면 개발이 답을 미리 알 수 있게(#123).
// 허용되지 않은 질문도 그대로 낸다: 약속을 지키는 것은 AI가 아니라 코드임이 mock에서도 드러나게(DC-15)
import { catalog } from '../catalog/catalog'
import type { OpenAiFailure } from './openai'

const MAX_ASSIGNMENTS = 4 // schemas.ts의 상한과 같다

const FAILURES: ReadonlySet<string> = new Set<OpenAiFailure>([
  'timeout',
  'error',
  'auth_error',
  'provider_down',
  'shape',
])
const CAN_FAIL: ReadonlySet<string> = new Set(['development', 'test'])

// 늦음·멈춤 화면을 만들고 시험할 때만 쓴다. 요청이 아니라 환경 값으로 켜고,
// 허락한 환경이 아니면 값이 잘못 들어가도 꺼져 있다
export function mockFailure(env: { APP_ENV: string; AI_MOCK_FAIL?: string }) {
  const reason = env.AI_MOCK_FAIL
  if (!reason || !CAN_FAIL.has(env.APP_ENV) || !FAILURES.has(reason)) return null
  return { ok: false, reason: reason as OpenAiFailure } as const
}

// talk/context.ts가 만드는 재료 가운데 여기서 보는 칸
interface Seen {
  question?: {
    text: string
    slots: { key: string; state: 'open_empty' | 'open_filled'; asked?: number }[]
  }
  recent: { role: 'student' | 'ai'; parts?: { id: string }[]; target_slot?: string | null }[]
}

const DEFAULT = {
  ack: '',
  question: '그때 어떤 일이 있었어요?',
  target_slot: null as string | null,
  slot_assignments: [] as { part: string; slot: string }[],
  caution_item: null,
}

export function mockTurn(input: string) {
  const { question, recent } = JSON.parse(input) as Seen
  const open = question?.slots ?? []
  if (!question || open.length === 0) return DEFAULT

  const asked = recent.filter((l) => l.role === 'ai' && l.target_slot).at(-1)?.target_slot
  const answered = open.find((s) => s.key === asked) ?? open[0]
  const parts = recent.filter((l) => l.role === 'student').at(-1)?.parts ?? []

  // 방금 답한 칸 다음의 빈 칸. 빈 칸이 없으면 첫 열린 칸
  const empty = open.filter((s) => s.state === 'open_empty')
  const next =
    empty.find((s) => s.key !== answered.key || parts.length === 0) ?? empty[0] ?? open[0]
  const prepared = catalog
    .listQuestions()
    .find((q) => q.title === question.text)
    ?.slots.find((s) => s.key === next.key)?.prepared
  return {
    ...DEFAULT,
    question: prepared?.[(next.asked ?? 0) % prepared.length] ?? DEFAULT.question,
    target_slot: next.key,
    slot_assignments: parts
      .slice(0, MAX_ASSIGNMENTS)
      .map((p) => ({ part: p.id, slot: answered.key })),
  }
}

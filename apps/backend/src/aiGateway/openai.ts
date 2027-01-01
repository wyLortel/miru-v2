import { z } from 'zod'
import { OUTPUTS, type CallKind } from './schemas'

// OpenAI를 실제로 부르는 곳. gateway.ts만 쓴다(eslint가 막음) — 바로 부르면 동의·한도를 건너뛴다
const URL = 'https://api.openai.com/v1/responses'
// 모델은 루나 하나뿐이다(2027-01-01 우영). 환경 변수·요청·kind로 바꾸는 길을 만들지 않는다(AC-17.17)
const MODEL = {
  model: 'gpt-6-luna',
  // 빠뜨리면 기본값 medium이라 추론이 출력 상한을 먹어 답이 잘린다(DC-42)
  reasoning: { effort: 'none' },
  max_output_tokens: 600,
} as const
const TIMEOUT_MS = 4_000 // BR-304

export type OpenAiFailure = 'auth_error' | 'provider_down' | 'timeout' | 'error' | 'shape'
export type OpenAiReply = { ok: true; text: string } | { ok: false; reason: OpenAiFailure }

// 다시 보내도 안 될 429. 잠깐 몰린 429(slow_down 등)와 갈라야 학생에게 [다시 보내기]를 맞게 보여 준다
const OUT_OF_MONEY = new Set([
  'credit_balance_exhausted',
  'project_spend_limit_exceeded',
  'api_key_spend_limit_exceeded',
  'organization_spend_limit_exceeded',
  'organization_usage_limit_exceeded',
  'insufficient_quota',
])

const errorBody = z.object({
  error: z.object({ code: z.string().nullish(), type: z.string().nullish() }),
})
const responseBody = z.object({
  status: z.string(),
  output: z.array(
    z.object({
      type: z.string(),
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
    }),
  ),
})

function jsonSchemaOf(kind: CallKind) {
  const schema = z.toJSONSchema(OUTPUTS[kind].schema)
  delete schema.$schema // 모양이 아니라 규격 이름표라 보내지 않는다
  return schema
}

// 학생 번호를 인자로 받지 않는다 — 계정 정보가 본문에 들어갈 길이 없게(BR-607)
function requestBody(kind: CallKind, instructions: string, input: string) {
  return JSON.stringify({
    ...MODEL,
    store: false, // BR-608
    instructions,
    input,
    text: { format: { type: 'json_schema', name: kind, strict: true, schema: jsonSchemaOf(kind) } },
  })
}

// 실패 이유만 돌려준다. OpenAI 오류 메시지와 AI가 쓴 글에는 학생 말이 섞일 수 있다(I1, DC-21)
export async function callOpenAi(
  apiKey: string,
  req: { kind: CallKind; instructions: string; input: string },
): Promise<OpenAiReply> {
  // 본문을 다 읽을 때까지가 4초다. 머리말만 빨리 오고 본문이 늦는 경우도 끊는다
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  try {
    const res = await fetch(URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: requestBody(req.kind, req.instructions, req.input),
      redirect: 'manual', // 학생 글이 다른 주소로 따라가지 않게
      signal,
    })
    // 학생에게는 provider_down과 같지만, 열쇠 고장은 운영 점검이 따로 세어야 알아챈다(ai_auth_error)
    if (res.status === 401) return { ok: false, reason: 'auth_error' }
    if (res.status === 429) {
      const { code, type } = errorBody.parse(await res.json()).error
      const down = OUT_OF_MONEY.has(code ?? '') || OUT_OF_MONEY.has(type ?? '')
      return { ok: false, reason: down ? 'provider_down' : 'error' }
    }
    if (!res.ok) return { ok: false, reason: 'error' }

    const body = responseBody.parse(await res.json())
    if (body.status === 'incomplete') return { ok: false, reason: 'shape' }
    if (body.status !== 'completed') return { ok: false, reason: 'error' }
    const parts = body.output.flatMap((o) => o.content ?? [])
    // 거절(refusal)은 output_text가 없어 빈 글이 되고, gateway의 모양 검사에서 shape로 끝난다
    const text = parts.filter((p) => p.type === 'output_text').map((p) => p.text ?? '')
    return { ok: true, text: text.join('') }
  } catch {
    return { ok: false, reason: signal.aborted ? 'timeout' : 'error' }
  }
}

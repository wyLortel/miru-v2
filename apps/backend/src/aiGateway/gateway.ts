import { ConsentNeededError, consentState } from '../consent/consent'
import type { LimitHit } from '../limits/reopen'
import { reserveAiCall } from '../limits/usage'
import { countError } from '../ops/report-error'
import { aiCallsEnabled } from '../settings/settings'
import { mockFailure } from './mock'
import { callOpenAi, type OpenAiFailure } from './openai'
import { OUTPUTS, type CallKind, type OutputOf } from './schemas'
import { assertEligible, type TextSource } from './sources'

// 열쇠는 배포 필수 비밀값이 아니라서 없을 수 있다(스펙 17 정한 것 6)
// AI_MOCK_FAIL은 개발·시험에서 mock을 일부러 실패시킨다(스펙 32 AC-32.15)
export type GatewayEnv = Env & { OPENAI_API_KEY?: string; AI_MOCK_FAIL?: string }
export type GatewayCtx = { env: GatewayEnv; userId: string; now: number }
export type GatewayReq<K extends CallKind = CallKind> = {
  kind: K
  instructions: string
  input: string
  // input에 실린 학생 글의 줄. 하나라도 빠지면 부르지 않는다(스펙 22 AC-22.7)
  sources: readonly TextSource[]
}

export type GatewayFailure =
  | 'switch_off'
  | 'consent_unavailable'
  | 'limit_unavailable'
  | 'excluded' // 재료에 실린 글이 그 사이 빠지거나 지워졌다
  | 'sources_unavailable'
  | OpenAiFailure
export type GatewayResult<K extends CallKind = CallKind> =
  | { ok: true; output: OutputOf<K> }
  | { ok: false; reason: GatewayFailure }
  | { ok: false; reason: 'limit'; limit: LimitHit }

// 기다리던 동의 기록을 못 읽은 것('unavailable')과 옛 판('outdated')은 다르다:
// 앞은 잠깐의 고장이라 멈춤 안내, 뒤는 학생이 새 판을 봐야 풀리는 일이라 403
async function readConsent(db: D1Database, userId: string) {
  try {
    const version = await db
      .prepare('SELECT ai_consent_version FROM users WHERE id = ?')
      .bind(userId)
      .first<string>('ai_consent_version')
    return consentState(version)
  } catch {
    return 'unavailable'
  }
}

// 외부 AI로 나가는 유일한 길(I7·I12, BR-609). 확인에 하나라도 실패하면 외부 호출은 0번이다.
// 자동 재시도는 없다 — 4초를 넘기고 호출만 두 번 쓴다. 다시 보내기는 학생이 누른다(DC-42, D-075).
// 지금 판 동의가 없으면 ConsentNeededError를 던진다(→ 403)
export async function callAI<K extends CallKind>(
  { env, userId, now }: GatewayCtx,
  req: GatewayReq<K>,
): Promise<GatewayResult<K>> {
  if (!(await aiCallsEnabled(env.DB))) return { ok: false, reason: 'switch_off' }

  const consent = await readConsent(env.DB, userId)
  if (consent === 'unavailable') return { ok: false, reason: 'consent_unavailable' }
  if (consent !== 'current') throw new ConsentNeededError()

  // 한도보다 먼저: 부를 수 없는 호출이 학생의 한도를 쓰지 않게
  const mode: string = env.AI_MODE
  const apiKey = env.OPENAI_API_KEY
  if (mode !== 'mock' && !(mode === 'openai' && apiKey)) {
    // 세지 않으면 AI가 통째로 멈춰도 어제 호출이 0이라 아침 점검이 초록이다
    await countError(env.DB, 'AI_NOT_CONFIGURED', now)
    return { ok: false, reason: 'provider_down' }
  }

  try {
    const hit = await reserveAiCall(env.DB, userId, now)
    if (hit) return { ok: false, reason: 'limit', limit: hit }
  } catch {
    return { ok: false, reason: 'limit_unavailable' }
  }

  // 앞의 확인들이 시간을 쓰는 동안에도 학생이 글을 뺄 수 있어서 맨 마지막에 본다
  try {
    if (!(await assertEligible(env.DB, userId, req.sources)))
      return { ok: false, reason: 'excluded' }
  } catch {
    return { ok: false, reason: 'sources_unavailable' }
  }

  const { schema, mock } = OUTPUTS[req.kind]
  const reply =
    mode === 'mock'
      ? (mockFailure(env) ?? ({ ok: true, text: JSON.stringify(mock(req.input)) } as const))
      : await callOpenAi(apiKey!, req)
  // 아침 묶음에 고정 이유만 센다(스펙 34). countError는 던지지 않아 학생이 받는 안내는 그대로다
  const failed = async (reason: OpenAiFailure) => {
    await countError(env.DB, `AI_${reason.toUpperCase()}`, now)
    return { ok: false, reason } as const
  }
  if (!reply.ok) return failed(reply.reason)

  try {
    return { ok: true, output: schema.parse(JSON.parse(reply.text)) as OutputOf<K> }
  } catch {
    // JSON.parse 오류 메시지에는 AI가 쓴 글이 들어 있다 → 버리고 이유만
    return failed('shape')
  }
}

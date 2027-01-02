#!/usr/bin/env node
// 아침 점검(B-06)과 매달 훈련 — 스펙 34. `.github/workflows/ops-check.yml`이 부른다.
//   node scripts/ops/health-check.mjs check   → /ops/health를 보고, 나쁘면 Slack에 [장애]
//   node scripts/ops/health-check.mjs drill   → 서버를 부르지 않고 Slack에 [훈련]
// 공개 저장소라 실행 로그도 누구나 본다 → 로그에는 숫자·주소·받은 글을 쓰지 않는다. 내용은 Slack에만.
import { pathToFileURL } from 'node:url'

const TIMEOUT_MS = 10_000

const CODE = /^[A-Z][A-Z0-9_]{0,39}$/ // 서버 logging/log.ts의 결과 코드 모양
const isCount = (v) => Number.isInteger(v) && v >= 0

// 칸을 하나씩 확인한다. 서버가 실수로 글을 넣어도 숫자가 아니면 Slack까지 가지 못한다(BR-514)
const hasShape = (h) =>
  (h?.cleanup_age_min === null || isCount(h?.cleanup_age_min)) &&
  isCount(h.expired_talks) &&
  typeof h.canary_ok === 'boolean' &&
  isCount(h.ai_auth_errors_24h) &&
  (h.ai_enabled === 0 || h.ai_enabled === 1) &&
  ['calls', 'fail', 'fallback'].every((key) => isCount(h.ai_yesterday?.[key])) &&
  h.errors_24h !== null &&
  typeof h.errors_24h === 'object' &&
  Object.entries(h.errors_24h).every(([code, n]) => CODE.test(code) && isCount(n))

function healthUrl(base) {
  const url = URL.parse('/api/v2/ops/health', base)
  // 토큰이 암호화되지 않은 길로 나가지 않게(시험은 내 컴퓨터 안)
  return url?.protocol === 'https:' || url?.hostname === '127.0.0.1' ? url : null
}

export async function callHealth(base, token, timeoutMs = TIMEOUT_MS) {
  const url = healthUrl(base)
  if (!url || !token) return { code: 'NOT_CONFIGURED' }
  const signal = AbortSignal.timeout(timeoutMs)
  let text
  try {
    const res = await fetch(url, {
      headers: { 'x-ops-token': token },
      redirect: 'manual', // 토큰이 다른 주소로 따라가지 않게
      signal,
    })
    if (res.status === 401) return { code: 'UNAUTHORIZED' }
    if (res.status >= 500) return { code: 'HTTP_5XX' }
    if (res.status !== 200) return { code: 'HTTP_OTHER' }
    text = await res.text()
  } catch {
    return { code: signal.aborted ? 'TIMEOUT' : 'NO_RESPONSE' }
  }
  try {
    const health = JSON.parse(text)
    return hasShape(health) ? { code: 'OK', health } : { code: 'BAD_SHAPE' }
  } catch {
    return { code: 'BAD_SHAPE' }
  }
}

// 기준은 11 2-5절. AI 장애는 fallback이 아니라 fail에 잡힌다(D-075)
export function problemsOf(h) {
  const { calls, fail } = h.ai_yesterday
  return [
    h.cleanup_age_min === null && '자동 청소 멈춤 · 성공 기록 없음',
    h.cleanup_age_min > 180 &&
      `자동 청소 멈춤 · 마지막 성공 ${h.cleanup_age_min}분 전 (기준 180분)`,
    h.expired_talks > 0 && `지워야 할 대화가 남음 · ${h.expired_talks}개`,
    !h.canary_ok && '글 열쇠 확인 실패',
    h.ai_auth_errors_24h > 0 && `AI 열쇠 거절됨 · ${h.ai_auth_errors_24h}번`,
    h.ai_enabled === 0 && 'AI 비상 스위치 꺼짐',
    calls >= 10 && fail / calls > 0.5 && `AI 실패 많음 · 어제 ${calls}번 중 ${fail}번 (기준 절반)`,
  ]
    .filter(Boolean)
    .map((line) => `[장애] ${line}`)
}

// 아침 묶음. 오류가 있었다는 것만으로는 점검 실패가 아니다 — 큰 오류는 서버가 이미 바로 알렸다
export function errorSummary({ errors_24h: errors }) {
  const parts = Object.entries(errors).map(([code, n]) => `${code} ×${n}`)
  return parts.length ? [`지난 24시간: ${parts.join(', ')}`] : []
}

// 다시 보내지 않는다. 실패하면 실행이 빨개져 GitHub 메일이 뒷그물이 된다(IF-08).
// 오류 글에는 Webhook 주소가 들어 있을 수 있어 버린다
async function sendSlack(webhook, text) {
  try {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    return res.ok
  } catch {
    return false
  }
}

async function main(mode, env) {
  const notify = async (text) => {
    const sent = await sendSlack(env.SLACK_WEBHOOK_URL, text)
    console.log(sent ? 'Slack에 보냄' : 'Slack 전송 실패 → docs/ops/health-check.md')
    return sent
  }
  if (mode === 'drill') return notify('[훈련] 알림 시스템 정상 작동')

  const { code, health } = await callHealth(env.OPS_HEALTH_URL, env.OPS_HEALTH_TOKEN)
  const problems = health ? problemsOf(health) : [`[장애] 운영 점검 실패 · ${code}`]
  const lines = [...problems, ...(health ? errorSummary(health) : [])]
  const passed = problems.length === 0
  console.log(passed ? '점검 통과' : '점검 실패 — 내용은 Slack에')
  const sent = lines.length === 0 || (await notify(lines.join('\n')))
  return passed && sent
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  process.exitCode = (await main(process.argv[2], process.env)) ? 0 : 1

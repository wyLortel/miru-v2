import { isCode } from '../logging/log'
import { addError, claimAlert } from './ops.repo'
import { sendAlert } from './slack'

const ALERT_GAP_MS = 10 * 60_000
const D1_WAIT_MS = 2_000
const ALERT_ENVS = ['staging', 'production'] // 로컬·시험은 비밀값이 있어도 보내지 않는다

// 아침 묶음에 들어갈 수. 세다 실패해도 부른 쪽은 그대로 간다 — 오류를 세는 일이 오류를 만들지 않게
export async function countError(db: D1Database, code: string, now: number) {
  try {
    await addError(db, isCode(code) ? code : 'UNKNOWN', now)
  } catch {
    // D1이 고장이면 셀 곳이 없다
  }
}

// 이 isolate가 마지막으로 보낸 때. D1이 고장 나면 이것만으로 막는다 — 그때가 오류가 가장 많이 나는 때다.
// 요청의 값이 아니라 고정 코드와 시각뿐이라 모듈에 둔다(모듈1 B1의 예외)
const lastSent = new Map<string, number>()

// D1이 오류도 없이 매달려 있으면 알림까지 막힌다 → 정한 시간이 지나면 고장으로 본다
const orGiveUp = <T>(work: Promise<T>) =>
  Promise.race([
    work,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('d1 slow')), D1_WAIT_MS)),
  ])

async function myTurn(db: D1Database, code: string, now: number) {
  const before = lastSent.get(code)
  if (before !== undefined && now - before < ALERT_GAP_MS) return false
  lastSent.set(code, now) // 기다리기 전에 적는다: 같은 isolate의 다음 오류가 그 사이 지나가지 않게
  try {
    if (await orGiveUp(claimAlert(db, code, now, ALERT_GAP_MS))) return true
    lastSent.delete(code) // 다른 isolate가 먼저 보냈다. 다음 차례는 D1이 정한다
    return false
  } catch {
    return true
  }
}

type AlertEnv = Env & { SLACK_WEBHOOK_URL?: string }

// 5xx 하나: 세고, 차례면 바로 알린다. 던지지 않는다
export async function reportServerError(env: AlertEnv, code: string, now: number) {
  const counted = countError(env.DB, code, now)
  const webhook = env.SLACK_WEBHOOK_URL
  if (webhook && ALERT_ENVS.includes(env.APP_ENV)) {
    const safe = isCode(code) ? code : 'UNKNOWN'
    if (await myTurn(env.DB, safe, now)) await sendAlert(webhook, safe, env.APP_ENV)
  }
  await counted
}

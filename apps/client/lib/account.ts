// SC-14 탈퇴 확인 흐름 — docs/spec/12-account-screens.md, 서버는 docs/spec/10-account-delete.md(API-25)
// React와 떼어 두어 "언제 누를 수 있나 / 누르면 어디로 가나(또는 머무나)"를 브라우저 없이 시험한다.
import type { WriteResult } from './api'

// 확인 글자(09 SC-14 "탈퇴" 두 글자). 앞뒤 공백만 봐준다 — 휴대폰 자동 띄어쓰기로 막히지 않게(AC-12.8)
export const WITHDRAW_WORD = '탈퇴'

export function canWithdraw(text: string) {
  return text.trim() === WITHDRAW_WORD
}

// 오류 문구: 무슨 일 + 내 글은 어떻게 됐나 + 무엇을 하면 되나(design-system 5절)
export const WITHDRAW_FAILED = '탈퇴하지 못했어요. 글은 그대로 있어요. 다시 눌러 주세요.'

export type WithdrawOutcome =
  { kind: 'withdrawn' } | { kind: 'expired' } | { kind: 'failed'; message: string }

export type AccountDeps = {
  write: (path: string, opts: { method: 'DELETE'; csrfToken: string }) => Promise<WriteResult>
}

export async function withdraw(csrfToken: string, deps: AccountDeps): Promise<WithdrawOutcome> {
  // 본문 없음 — 누구를 지울지는 서버가 세션으로 정한다(BR-105)
  const result = await deps.write('/api/v2/me', { method: 'DELETE', csrfToken })
  if (result.ok) return { kind: 'withdrawn' }
  // 401: 세션이 먼저 끝났을 수 있다 → 지웠다고 말하지 않는다(AC-12.11, 2027-01-01 우영)
  if (result.reason === 'expired') return { kind: 'expired' }
  return { kind: 'failed', message: WITHDRAW_FAILED }
}

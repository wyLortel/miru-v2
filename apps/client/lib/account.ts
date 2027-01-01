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

export type SubmitDeps = AccountDeps & {
  // 204 뒤: 가드가 개인 화면을 내리고 알린다(AC-12.10)
  withdrawn: () => void
  // 401 뒤: 다시 확인 → 401이면 만료로(AC-12.11)
  recheck: () => void
}

export type SubmitResult =
  { kind: 'ignored' } | { kind: 'left' } | { kind: 'stay'; message: string }

// [탈퇴하고 모두 지우기] 한 번 누름. lock: 같은 틱에 두 번 눌러도 한 번만(상태는 다음 그리기에서야 바뀐다, AC-12.9).
// 확인 글자는 버튼의 aria-disabled와 여기서 두 번 본다(AC-12.8). onStart: 보내기 직전(화면이 버튼을 잠그고 오류 띠를 거둠)
export async function submitWithdraw(
  text: string,
  csrfToken: string,
  lock: { current: boolean },
  deps: SubmitDeps,
  onStart: () => void,
): Promise<SubmitResult> {
  if (lock.current || !canWithdraw(text)) return { kind: 'ignored' }
  lock.current = true
  onStart()
  const outcome = await withdraw(csrfToken, deps)
  if (outcome.kind === 'withdrawn') {
    deps.withdrawn()
    return { kind: 'left' }
  }
  if (outcome.kind === 'expired') {
    deps.recheck()
    return { kind: 'left' }
  }
  lock.current = false // 머문다 — 다시 누를 수 있다(AC-12.12)
  return { kind: 'stay', message: outcome.message }
}

export async function withdraw(csrfToken: string, deps: AccountDeps): Promise<WithdrawOutcome> {
  // 본문 없음 — 누구를 지울지는 서버가 세션으로 정한다(BR-105)
  const result = await deps.write('/api/v2/me', { method: 'DELETE', csrfToken })
  if (result.ok) return { kind: 'withdrawn' }
  // 401: 세션이 먼저 끝났을 수 있다 → 지웠다고 말하지 않는다(AC-12.11, 2027-01-01 우영)
  if (result.reason === 'expired') return { kind: 'expired' }
  return { kind: 'failed', message: WITHDRAW_FAILED }
}

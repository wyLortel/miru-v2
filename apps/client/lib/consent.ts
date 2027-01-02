// SC-03 가입 동의 흐름 — docs/spec/06-consent-screen.md, 서버 쪽은 docs/spec/04-signup-consent.md
// React와 떼어 두어 "어느 모양을 보이나 / 누르면 어디로 가나(또는 머무나)"를 브라우저 없이 시험한다.
import type { WriteResult } from './api'
import type { MeResult } from './auth-guard'

// 서버 apps/backend/src/consent/consent.ts와 같은 값이어야 한다(AC-2.6, 시험으로 고정).
// 동의서 본문(app/consent/consent-view.tsx, lib/ai-transfer.ts)이 바뀌면 서버·화면 판을 함께 올린다 → 모두 다시 동의(D-074-6).
export const CONSENT_VERSION = '2027-01-02'

// signup: 세션 없이 가입 대기 쿠키만 있는 처음 온 학생 — 위조 방지 값을 받을 세션이 없다(스펙 04 "정하지 않은 것")
// renew: 세션은 있고 동의서 판이 옛것인 학생(D-074-6)
export type ConsentForm = { mode: 'signup' } | { mode: 'renew'; csrfToken: string }

export type ConsentScreen =
  { kind: 'form'; form: ConsentForm } | { kind: 'go'; to: string } | { kind: 'check-failed' }

// null = /me 확인 실패(네트워크·5xx). 어느 모양인지 모르는 채 동의를 받지 않는다(AC-1.4)
export function formFromMe(result: MeResult | null): ConsentScreen {
  if (result === null) return { kind: 'check-failed' }
  // 가입 대기 쿠키는 HttpOnly라 화면이 볼 수 없다 → 있다고 보고 그리고, 없으면 누를 때 서버가 401(AC-2.2)
  if (result.status === 'unauthenticated') return { kind: 'form', form: { mode: 'signup' } }
  if (result.me.consent === 'current') return { kind: 'go', to: '/' }
  return { kind: 'form', form: { mode: 'renew', csrfToken: result.me.csrfToken } }
}

export type Outcome = { kind: 'go'; to: string } | { kind: 'failed'; message: string }

export type ConsentDeps = {
  write: (
    path: string,
    opts: { method: 'POST' | 'PUT'; csrfToken: string | null; body?: unknown },
  ) => Promise<WriteResult>
  // 다른 탭의 개인 화면도 내리게(AuthGate가 듣는다)
  broadcastLogout: () => void
}

// 스펙 06 "정한 것" 3 — 처음 가입은 09 D-074 블록, 새 판은 시안 sc03.html
export const SAVE_FAILED = {
  signup: '가입을 마치지 못했어요. 다시 시도해 주세요.',
  renew:
    '동의를 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요. 저장되기 전에는 아무 글도 AI로 보내지 않아요.',
} as const

// 나가기 실패 — 나간 척하지 않는다(AC-3.2). 새 판은 AuthGate의 로그아웃 실패 문구와 같게
export const LEAVE_FAILED = {
  signup: '나가지 못했어요. 가입은 아직 되지 않았어요. 다시 눌러 주세요.',
  renew: '로그아웃하지 못했어요. 아직 로그인된 상태예요. 다시 눌러 주세요.',
} as const

const csrfOf = (form: ConsentForm) => (form.mode === 'renew' ? form.csrfToken : null)

export async function agree(form: ConsentForm, deps: ConsentDeps): Promise<Outcome> {
  // 판 값만 보낸다 — 계정은 서버가 쿠키로 정한다(BR-105, 본문은 strict)
  const result = await deps.write('/api/v2/me/consent', {
    method: 'PUT',
    csrfToken: csrfOf(form),
    body: { version: CONSENT_VERSION },
  })
  if (result.ok) return { kind: 'go', to: '/' }
  if (result.reason === 'expired') {
    // 처음 가입의 401 = 가입 대기 10분 지남·쿠키 없음 → SC-01에서 다시(09 SC-03 상태)
    return {
      kind: 'go',
      // 새 판의 401 = 세션 만료 → SC-02 만료(OV-03, 스펙 08 AC-5.3)
      to: form.mode === 'signup' ? '/login?error=signup_expired' : '/logged-out?state=expired',
    }
  }
  return { kind: 'failed', message: SAVE_FAILED[form.mode] }
}

export async function leave(form: ConsentForm, deps: ConsentDeps): Promise<Outcome> {
  // 처음 가입: 로그아웃이 가입 대기 쿠키를 지운다(서버 04 AC-4.1). 새 판: 세션을 끊는다
  const result = await deps.write('/api/v2/auth/logout', {
    method: 'POST',
    csrfToken: csrfOf(form),
  })
  // 401 = 지울 쿠키·세션이 이미 없음 → 나간 것과 같다
  if (result.ok || result.reason === 'expired') {
    // 처음 가입은 계정이 없어 로그인 화면으로. 새 판은 로그아웃이라 SC-02(스펙 08 AC-5.3)
    if (form.mode === 'signup') return { kind: 'go', to: '/login' }
    deps.broadcastLogout()
    return { kind: 'go', to: '/logged-out' }
  }
  // 공용 PC: 가입 대기 쿠키가 남은 채 떠나면 다음 사람이 10분 안에 [동의하고 시작하기]로
  // 앞 사람의 Google 계정으로 가입할 수 있다 → 실패를 숨기지 않는다
  return { kind: 'failed', message: LEAVE_FAILED[form.mode] }
}

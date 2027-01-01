// 로그인 전에도 여는 화면(SC-15, D-066-1)이 누구에게 무엇을 보이나 — docs/spec/15-about-ask.md.
// AuthGate는 로그인하지 않은 사람을 내보내지만, 이 화면에는 학생 글이 없어 가릴 것이 없다.
// 대신 로그인한 학생에게는 로그아웃과 15분 시계를 똑같이 준다(공용 PC).
import { redirectTarget, type GuardState } from './auth-guard'

// unknown: 아직 모름·확인 실패. 글은 보이되 로그인한 척도, 안 한 척도 하지 않는다
export type Viewer = 'unknown' | 'guest' | 'member'

export function viewerOf(state: GuardState): Viewer {
  // 다시 확인하는 동안에도 me가 남아 있다 → 헤더가 깜빡이지 않고 [로그아웃]도 사라지지 않는다
  if (state.me) return 'member'
  return state.phase === 'signed-out' ? 'guest' : 'unknown'
}

// 가드는 탭에 하나라 로그아웃한 이유가 남는다. 이 화면에서 로그인한 상태를 본 적이 있을 때만 보낸다 —
// 안 그러면 로그아웃한 뒤 이 화면을 연 사람이 SC-02로 계속 밀린다
export function publicRedirect(state: GuardState, sawMember: boolean): string | null {
  if (!sawMember || state.phase !== 'signed-out' || state.reason === 'none') return null
  return redirectTarget(state)
}

// 로그아웃 중·실패는 숨기지 않는다: 실패를 모르고 자리를 뜨면 로그인이 남는다
export function coversPublic(state: GuardState): boolean {
  return state.phase === 'logging-out' || state.phase === 'logout-failed'
}

// 모를 때의 '/'는 안전하다 — 로그인하지 않았으면 AuthGate가 로그인 화면으로 보낸다
export function startLink(viewer: Viewer): { label: string; href: string } {
  return viewer === 'guest'
    ? { label: '로그인하고 시작하기', href: '/login' }
    : { label: '첫 질문 시작하기', href: '/' }
}

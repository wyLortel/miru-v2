// SC-02 로그아웃 완료 — docs/spec/08-login-logout-screens.md
// 상태(?state=)마다 문구를 고르고, 아직 로그인된 채 이 화면에 왔으면 완료라고 말하지 않게 한다(AC-4.1).
import type { MeResult } from './auth-guard'

export type LoggedOutCopy = { title: string; lines: string[]; relogin: boolean }

// 자동·만료는 "가렸다" 줄을 더한다(시안 sc02.html). 가렸다고만 말한다 — 복사해 둔 글까지 지웠다고 하지 않는다(09 SC-02)
const HID = '화면의 글과 입력 중이던 내용은 모두 가렸어요.'

const DIRECT: LoggedOutCopy = {
  title: '로그아웃했어요',
  lines: ['화면의 글과 입력 중이던 내용을 모두 가렸어요.'],
  relogin: true,
}

const BY_STATE = new Map<string, LoggedOutCopy>([
  // OV-01 15분(타이머는 OV-01 이슈)
  [
    'auto',
    {
      title: '자동으로 로그아웃했어요',
      lines: ['15분 동안 활동이 없어 자동으로 로그아웃했어요.', HID],
      relogin: true,
    },
  ],
  // OV-03 401 세션 만료
  [
    'expired',
    { title: '로그인이 끝났어요', lines: ['로그인이 끝나서 화면을 가렸어요.', HID], relogin: true },
  ],
  // 탈퇴 뒤(#116이 여기로 보낸다). 계정이 없으니 다시 로그인을 권하지 않는다
  ['withdrawn', { title: '탈퇴했어요', lines: ['모든 글과 계정을 지웠어요.'], relogin: false }],
])

// 모르는 값은 직접 로그아웃(AC-3.8). Map이라 ?state=constructor 같은 이름도 모르는 값이다
export function loggedOutCopy(state: string | null): LoggedOutCopy {
  return (state && BY_STATE.get(state)) || DIRECT
}

export type AfterMe = { kind: 'show' } | { kind: 'go'; to: string }

// 공용 PC: 다시 로그인한 뒤 뒤로 가기로 여기 오면 로그인된 채 "로그아웃했어요"를 보게 된다 → 보내 버린다(AC-4.1).
// 확인 실패(null)는 보인다 — 이 화면에는 학생 글이 없고, 정상 흐름에서는 로그아웃이 성공한 뒤에만 온다(AC-4.2)
export function afterMe(result: MeResult | null): AfterMe {
  if (result?.status === 'authenticated') return { kind: 'go', to: '/' }
  return { kind: 'show' }
}

export const GOOGLE_LOGOUT_URL = 'https://accounts.google.com/Logout'

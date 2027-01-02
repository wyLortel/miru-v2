// SC-01 로그인 상태 — docs/spec/08-login-logout-screens.md
// 서버(apps/backend/src/auth/google.ts)가 /login?error=코드로 보낸 코드를 시안의 띠로 바꾼다(not_invited만 창, 스펙 30).
// React와 떼어 두어 "어느 코드에 어느 띠"를 브라우저 없이 시험한다.

// error = 빨간 띠, warn = 노란 안내 창(스펙 30). title은 창의 제목이라 warn에만 있다
export type LoginNotice =
  { tone: 'error'; body: string } | { tone: 'warn'; title: string; body: string }

// 09 SC-01 취소·실패. 모르는 코드도 이것(스펙 08 "정한 것" 4 — 코드별 문구를 따로 두지 않는다)
const FAILED: LoginNotice = { tone: 'error', body: '로그인하지 못했어요. 다시 시도해 주세요.' }

// Map: ?error=toString 같은 객체 기본 속성 이름이 와도 모르는 코드로 본다
const NOTICES = new Map<string, LoginNotice>([
  // 09 SC-01 Google 응답 없음(UC-01 X2) — 다른 로그인 길이 없어 "잠시 뒤"만 말한다
  [
    'google_not_configured',
    { tone: 'error', body: '지금은 Google 로그인이 안 돼요. 잠시 뒤 다시 와 주세요.' },
  ],
  // D-048 허용 목록에 없는 계정 — 09 SC-01 문구 그대로, 노란 안내 창(잘못이 아니라 안내)
  [
    'not_invited',
    {
      tone: 'warn',
      title: '아직 테스트 참여자만 쓸 수 있어요.',
      body: '참여하고 싶으면 만드는 사람에게 말해 주세요.',
    },
  ],
  // SC-03 가입 대기 10분이 지나 동의가 401(스펙 06 AC-4.2). 문구는 AI 제안(원본에 없음)
  [
    'signup_expired',
    { tone: 'error', body: '가입 확인 시간이 지났어요. 처음부터 다시 로그인해 주세요.' },
  ],
  // 가입 서명 키가 없을 때(#109). 다시 눌러도 같으니 재시도를 권하지 않는다
  [
    'signup_not_ready',
    {
      tone: 'error',
      body: '아직 새 계정을 만들 수 없어요. 이미 쓰던 Google 계정으로 로그인해 주세요.',
    },
  ],
])

export function loginNotice(code: string | null): LoginNotice | null {
  if (!code) return null
  return NOTICES.get(code) ?? FAILED
}

// 테스트 참여자 아님 → 다른 계정으로. 가는 곳은 같다(서버가 늘 prompt=select_account, AC-2.3)
export function startLabel(code: string | null): string {
  return code === 'not_invited' ? '다른 Google 계정으로 시작하기' : 'Google로 시작하기'
}

export const GOOGLE_LOGIN_PATH = '/api/v2/auth/google'

// SC-02 로그아웃 완료 시험 — docs/spec/08-login-logout-screens.md
// 상태마다 어떤 문구·버튼을 보이는지, 아직 로그인돼 있으면 완료 문구 없이 보내는지 브라우저 없이 본다.
import { describe, expect, it } from 'vitest'

import { afterMe, loggedOutCopy } from './logged-out'

const HID = '화면의 글과 입력 중이던 내용은 모두 가렸어요.'

describe('SC-02 상태', () => {
  it('[AC-3.1] 상태 없음은 로그아웃했어요와 가렸다는 말만 하고 지웠다고 하지 않는다', () => {
    const c = loggedOutCopy(null)
    expect(c).toEqual({
      title: '로그아웃했어요',
      lines: ['화면의 글과 입력 중이던 내용을 모두 가렸어요.'],
      relogin: true,
    })
    // 복사해 둔 글까지 지웠다고 하지 않는다(09 SC-02)
    expect(c.lines.join('')).not.toMatch(/지웠/)
  })

  it('[AC-3.2] auto는 15분 자동 로그아웃 문구와 가렸다는 줄이다', () => {
    expect(loggedOutCopy('auto')).toEqual({
      title: '자동으로 로그아웃했어요',
      lines: ['15분 동안 활동이 없어 자동으로 로그아웃했어요.', HID],
      relogin: true,
    })
  })

  it('[AC-3.3] expired는 로그인이 끝났다는 문구와 가렸다는 줄이다', () => {
    expect(loggedOutCopy('expired')).toEqual({
      title: '로그인이 끝났어요',
      lines: ['로그인이 끝나서 화면을 가렸어요.', HID],
      relogin: true,
    })
  })

  it('[AC-3.4] withdrawn은 모든 글과 계정을 지웠다고 하고 다시 로그인 버튼이 없다', () => {
    expect(loggedOutCopy('withdrawn')).toEqual({
      title: '탈퇴했어요',
      lines: ['모든 글과 계정을 지웠어요.'],
      relogin: false,
    })
  })

  it('[AC-3.8] 모르는 state는 직접 로그아웃 문구다', () => {
    for (const s of ['', 'AUTO', 'constructor', 'x']) {
      expect(loggedOutCopy(s)).toEqual(loggedOutCopy(null))
    }
  })
})

describe('거짓 완료 막기', () => {
  it('[AC-4.1] /me가 200이면 완료 문구 없이 /로 보낸다', () => {
    for (const consent of ['current', 'outdated'] as const) {
      expect(
        afterMe({ status: 'authenticated', me: { loggedIn: true, consent, csrfToken: 'c' } }),
      ).toEqual({ kind: 'go', to: '/' })
    }
  })

  it('[AC-4.2] /me가 401이거나 확인이 실패하면 문구를 보인다', () => {
    expect(afterMe({ status: 'unauthenticated' })).toEqual({ kind: 'show' })
    expect(afterMe(null)).toEqual({ kind: 'show' })
  })
})

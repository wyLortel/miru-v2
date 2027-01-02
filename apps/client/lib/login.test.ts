// SC-01 로그인 상태 시험 — docs/spec/08-login-logout-screens.md
// 서버가 /login?error=코드로 보낸 코드에 어떤 띠와 어떤 주 버튼 글을 보이는지 브라우저 없이 본다.
import { describe, expect, it } from 'vitest'

import { loginNotice, startLabel } from './login'

const FAIL = '로그인하지 못했어요. 다시 시도해 주세요.'

describe('SC-01 상태', () => {
  it('[AC-2.1] 취소·요청 만료·확인 실패·모르는 코드는 로그인하지 못했다는 빨간 띠다', () => {
    for (const code of [
      'google_cancelled',
      'google_invalid_state',
      'google_verification_failed',
      'something_new',
      // 객체 기본 속성 이름이 와도 모르는 코드로 본다
      'toString',
    ]) {
      expect(loginNotice(code)).toEqual({ tone: 'error', body: FAIL })
      expect(startLabel(code)).toBe('Google로 시작하기')
    }
    expect(loginNotice(null)).toBeNull()
  })

  it('[AC-2.2] google_not_configured는 Google 로그인이 안 된다는 빨간 띠다', () => {
    expect(loginNotice('google_not_configured')).toEqual({
      tone: 'error',
      body: '지금은 Google 로그인이 안 돼요. 잠시 뒤 다시 와 주세요.',
    })
  })

  it('[AC-2.3] not_invited는 노란 안내이고 주 버튼이 다른 Google 계정으로 시작하기다', () => {
    expect(loginNotice('not_invited')).toEqual({
      tone: 'warn',
      title: '아직 테스트 참여자만 쓸 수 있어요.',
      body: '참여하고 싶으면 만드는 사람에게 말해 주세요.',
    })
    expect(startLabel('not_invited')).toBe('다른 Google 계정으로 시작하기')
  })

  it('[AC-2.4] signup_expired·signup_not_ready는 지금 문구 그대로다', () => {
    expect(loginNotice('signup_expired')).toEqual({
      tone: 'error',
      body: '가입 확인 시간이 지났어요. 처음부터 다시 로그인해 주세요.',
    })
    expect(loginNotice('signup_not_ready')).toEqual({
      tone: 'error',
      body: '아직 새 계정을 만들 수 없어요. 이미 쓰던 Google 계정으로 로그인해 주세요.',
    })
  })
})

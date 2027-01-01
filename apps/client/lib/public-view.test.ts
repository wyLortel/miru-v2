import { describe, expect, it } from 'vitest'

import type { GuardState, Me, Phase } from './auth-guard'
import { coversPublic, publicRedirect, startLink, viewerOf } from './public-view'

const me: Me = { loggedIn: true, consent: 'current', csrfToken: 'test' }
const at = (phase: Phase, over: Partial<GuardState> = {}): GuardState => ({
  phase,
  me: null,
  reason: 'none',
  ...over,
})

describe('로그인 전에도 여는 화면 (docs/spec/15-about-ask.md)', () => {
  it('[AC-15.1] 처음부터 로그인하지 않은 사람은 어디로도 보내지 않는다', () => {
    const state = at('signed-out')
    expect(viewerOf(state)).toBe('guest')
    expect(publicRedirect(state, false)).toBeNull()
    // 이유 없이 끝난 상태라면 본 적이 있어도 로그인 화면으로 밀지 않는다
    expect(publicRedirect(state, true)).toBeNull()
  })

  it('[AC-15.2] 로그인 전이면 시작 버튼은 "로그인하고 시작하기"이고 /login으로 간다', () => {
    expect(startLink('guest')).toEqual({ label: '로그인하고 시작하기', href: '/login' })
  })

  it('[AC-15.3] 로그인했으면 "첫 질문 시작하기"이고 /로 간다', () => {
    expect(viewerOf(at('ready', { me }))).toBe('member')
    // 옛 동의서 판이어도 로그인한 사람이다 — 로그아웃할 수 있어야 한다(공용 PC)
    expect(viewerOf(at('ready', { me: { ...me, consent: 'outdated' } }))).toBe('member')
    expect(startLink('member')).toEqual({ label: '첫 질문 시작하기', href: '/' })
  })

  it('[AC-15.3] 로그인한 학생은 다시 확인하는 동안과 확인 실패에도 로그아웃을 잃지 않는다', () => {
    expect(viewerOf(at('checking', { me }))).toBe('member')
    expect(viewerOf(at('error', { me }))).toBe('member')
  })

  it('[AC-15.4] 로그인을 한 번도 확인하지 못했으면 모름이고 시작 버튼은 /로 간다', () => {
    expect(viewerOf(at('checking'))).toBe('unknown')
    expect(viewerOf(at('error'))).toBe('unknown')
    expect(startLink('unknown')).toEqual({ label: '첫 질문 시작하기', href: '/' })
  })

  it('[AC-15.5] 보던 중에 로그인이 끝났을 때만 SC-02로 보낸다', () => {
    const ended = [
      ['logged-out', '/logged-out'],
      ['expired', '/logged-out?state=expired'],
      ['auto', '/logged-out?state=auto'],
      ['withdrawn', '/logged-out?state=withdrawn'],
    ] as const
    for (const [reason, to] of ended) {
      const state = at('signed-out', { reason })
      expect(publicRedirect(state, true)).toBe(to)
      // 로그아웃을 마친 뒤 이 화면을 새로 연 사람 — 가드에 옛 이유가 남아 있어도 그대로 읽는다
      expect(publicRedirect(state, false)).toBeNull()
    }
    expect(publicRedirect(at('ready', { me }), true)).toBeNull()
    expect(publicRedirect(at('checking', { reason: 'logged-out' }), true)).toBeNull()
  })

  it('[AC-15.5] 로그아웃 중이거나 실패했을 때만 글 대신 가드 안내를 보인다', () => {
    expect(coversPublic(at('logging-out', { me }))).toBe(true)
    expect(coversPublic(at('logout-failed', { me }))).toBe(true)
    for (const p of ['checking', 'ready', 'error', 'signed-out', 'hidden'] as const)
      expect(coversPublic(at(p)), p).toBe(false)
  })
})

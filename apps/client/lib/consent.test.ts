// SC-03 가입 동의 흐름 시험 — docs/spec/06-consent-screen.md
// 화면이 어느 모양을 보이고, 누르면 어디로 가는지(또는 머무는지)를 브라우저 없이 본다.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import type { WriteResult } from './api'
import {
  agree,
  CONSENT_VERSION,
  formFromMe,
  leave,
  SAVE_FAILED,
  type ConsentDeps,
  type ConsentForm,
} from './consent'

const SIGNUP: ConsentForm = { mode: 'signup' }
const RENEW: ConsentForm = { mode: 'renew', csrfToken: 'csrf-1' }

type Call = { path: string; method: string; csrfToken: string | null; body?: unknown }

function deps(result: WriteResult) {
  const calls: Call[] = []
  const broadcastLogout = vi.fn()
  const d: ConsentDeps = {
    write: async (path, opts) => {
      calls.push({ path, ...opts })
      return result
    },
    broadcastLogout,
  }
  return { d, calls, broadcastLogout }
}

const OK: WriteResult = { ok: true, response: new Response(null, { status: 204 }) }
const EXPIRED: WriteResult = { ok: false, reason: 'expired' }
const FAILED: WriteResult = { ok: false, reason: 'failed' }

describe('어느 모양을 보이나', () => {
  it('[AC-1.1] /me가 401이면 처음 가입 모양이다', () => {
    expect(formFromMe({ status: 'unauthenticated' })).toEqual({ kind: 'form', form: SIGNUP })
  })

  it('[AC-1.2] /me가 outdated면 새 판 모양이다', () => {
    const me = { loggedIn: true, consent: 'outdated', csrfToken: 'csrf-1' } as const
    expect(formFromMe({ status: 'authenticated', me })).toEqual({ kind: 'form', form: RENEW })
  })

  it('[AC-1.3] /me가 current면 동의를 묻지 않고 /로 간다', () => {
    const me = { loggedIn: true, consent: 'current', csrfToken: 'csrf-1' } as const
    expect(formFromMe({ status: 'authenticated', me })).toEqual({ kind: 'go', to: '/' })
  })

  it('[AC-1.4] /me 확인이 실패하면 동의 버튼 없이 다시 확인 모양이다', () => {
    expect(formFromMe(null)).toEqual({ kind: 'check-failed' })
  })
})

describe('동의하기', () => {
  it('[AC-2.1] 처음 가입 동의는 위조 방지 값 없이 판만 보내고 성공하면 /로 간다', async () => {
    const t = deps(OK)
    expect(await agree(SIGNUP, t.d)).toEqual({ kind: 'go', to: '/' })
    expect(t.calls).toEqual([
      {
        path: '/api/v2/me/consent',
        method: 'PUT',
        csrfToken: null,
        body: { version: CONSENT_VERSION },
      },
    ])
  })

  it('[AC-2.2] 처음 가입 동의가 401이면 signup_expired로 로그인 화면에 간다', async () => {
    const t = deps(EXPIRED)
    expect(await agree(SIGNUP, t.d)).toEqual({ kind: 'go', to: '/login?error=signup_expired' })
  })

  it('[AC-2.3] 새 판 동의는 위조 방지 값을 붙이고 401이면 SC-02 만료로 간다', async () => {
    const ok = deps(OK)
    expect(await agree(RENEW, ok.d)).toEqual({ kind: 'go', to: '/' })
    expect(ok.calls[0]).toMatchObject({ method: 'PUT', csrfToken: 'csrf-1' })

    const expired = deps(EXPIRED)
    expect(await agree(RENEW, expired.d)).toEqual({
      kind: 'go',
      to: '/logged-out?state=expired', // 스펙 08 AC-5.3(OV-03)
    })
  })

  it('[AC-2.4] 동의가 실패하면 머물고 모양마다 다른 실패 문구를 보인다', async () => {
    for (const result of [FAILED, { ok: false, reason: 'forbidden' } as const]) {
      expect(await agree(SIGNUP, deps(result).d)).toEqual({
        kind: 'failed',
        message: SAVE_FAILED.signup,
      })
      expect(await agree(RENEW, deps(result).d)).toEqual({
        kind: 'failed',
        message: SAVE_FAILED.renew,
      })
    }
    expect(SAVE_FAILED.signup).toBe('가입을 마치지 못했어요. 다시 시도해 주세요.')
    expect(SAVE_FAILED.renew).toBe(
      '동의를 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요. 저장되기 전에는 아무 글도 AI로 보내지 않아요.',
    )
  })

  it('[AC-2.6] 화면의 동의서 판은 서버 CONSENT_VERSION과 같다', () => {
    // 서버 코드를 가져오지 않고(화면 ↔ 서버 경계) 글자로 읽어 비교한다
    const server = readFileSync(
      join(import.meta.dirname, '../../backend/src/consent/consent.ts'),
      'utf8',
    )
    const m = server.match(/export const CONSENT_VERSION = '([^']+)'/)
    expect(m?.[1]).toBe(CONSENT_VERSION)
  })
})

describe('나가기', () => {
  it('[AC-3.1] 동의하지 않고 나가기는 로그아웃을 보내고 204나 401이면 /login으로 간다', async () => {
    for (const result of [OK, EXPIRED]) {
      const t = deps(result)
      expect(await leave(SIGNUP, t.d)).toEqual({ kind: 'go', to: '/login' })
      expect(t.calls).toEqual([{ path: '/api/v2/auth/logout', method: 'POST', csrfToken: null }])
    }
  })

  it('[AC-3.2] 나가기 요청이 실패하면 /login으로 가지 않고 머문다', async () => {
    for (const form of [SIGNUP, RENEW]) {
      for (const result of [FAILED, { ok: false, reason: 'forbidden' } as const]) {
        const t = deps(result)
        const outcome = await leave(form, t.d)
        expect(outcome.kind).toBe('failed')
        expect(t.broadcastLogout).not.toHaveBeenCalled()
      }
    }
  })

  it('[AC-3.3] 새 판 로그아웃은 위조 방지 값을 붙이고 다른 탭에 알린 뒤 SC-02로 간다', async () => {
    const t = deps(OK)
    expect(await leave(RENEW, t.d)).toEqual({ kind: 'go', to: '/logged-out' }) // 스펙 08 AC-5.3
    expect(t.calls).toEqual([{ path: '/api/v2/auth/logout', method: 'POST', csrfToken: 'csrf-1' }])
    expect(t.broadcastLogout).toHaveBeenCalledOnce()
  })
})

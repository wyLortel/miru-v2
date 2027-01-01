// SC-14 탈퇴 확인 흐름 시험 — docs/spec/12-account-screens.md
import { describe, expect, it } from 'vitest'

import type { WriteResult } from './api'
import { canWithdraw, withdraw, WITHDRAW_FAILED, type AccountDeps } from './account'

function fakeWrite(result: WriteResult) {
  const calls: { path: string; method: string; csrfToken: string | null; body?: unknown }[] = []
  const deps: AccountDeps = {
    write: async (path, opts) => {
      calls.push({ path, ...opts })
      return result
    },
  }
  return { deps, calls }
}

const ok: WriteResult = { ok: true, response: new Response(null, { status: 204 }) }

describe('탈퇴 확인 (SC-14)', () => {
  it('[AC-12.8] "탈퇴"를 정확히 쓰기 전에는 버튼이 꺼져 있고 눌러도 보내지 않는다', () => {
    expect(canWithdraw('탈퇴')).toBe(true)
    expect(canWithdraw('  탈퇴 ')).toBe(true) // 앞뒤 공백은 뺀다
    for (const text of ['', '탈', '탈퇴하기', '탈 퇴', '退会', 'ㅌㅌ']) {
      expect(canWithdraw(text), text).toBe(false)
    }
  })

  it('[AC-12.10] 탈퇴 204면 한 번만 DELETE /me를 보내고 withdrawn이다', async () => {
    const t = fakeWrite(ok)
    expect(await withdraw('csrf-1', t.deps)).toEqual({ kind: 'withdrawn' })
    // 본문 없음, 위조 방지 값(JSON 헤더는 apiWrite가 늘 붙인다 — api.test)
    expect(t.calls).toEqual([{ path: '/api/v2/me', method: 'DELETE', csrfToken: 'csrf-1' }])
  })

  it('[AC-12.11] 탈퇴 401이면 지웠다고 말하지 않고 만료로 간다', async () => {
    const t = fakeWrite({ ok: false, reason: 'expired' })
    expect(await withdraw('csrf-1', t.deps)).toEqual({ kind: 'expired' })
  })

  it('[AC-12.12] 그 밖의 실패면 머물고 오류 띠를 보인다', async () => {
    for (const reason of ['forbidden', 'failed'] as const) {
      const t = fakeWrite({ ok: false, reason })
      expect(await withdraw('csrf-1', t.deps)).toEqual({ kind: 'failed', message: WITHDRAW_FAILED })
    }
    expect(WITHDRAW_FAILED).toBe('탈퇴하지 못했어요. 글은 그대로 있어요. 다시 눌러 주세요.')
  })
})

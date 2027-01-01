// 쓰기 도우미 시험 (#105) — 서버는 JSON이 아닌 쓰기를 415로 막는다(BR-110).
// 본문 없는 로그아웃이 헤더 없이 나가면 학생은 로그아웃하지 못한다.
import { afterEach, describe, expect, it, vi } from 'vitest'

import { apiWrite, CSRF_HEADER } from './api'

afterEach(() => {
  vi.unstubAllGlobals()
})

function captureFetch() {
  const calls: RequestInit[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_path: string, init: RequestInit) => {
      calls.push(init)
      return new Response(null, { status: 204 })
    }),
  )
  return calls
}

describe('apiWrite', () => {
  it('[BR-110] 본문이 없는 쓰기에도 JSON 헤더와 위조 방지 값을 붙인다', async () => {
    const calls = captureFetch()

    await apiWrite('/api/v2/auth/logout', { method: 'POST', csrfToken: 'csrf-1' })
    await apiWrite('/api/v2/x', { method: 'PUT', csrfToken: 'csrf-1', body: { a: 1 } })

    for (const init of calls) {
      const headers = init.headers as Record<string, string>
      expect(headers['content-type']).toBe('application/json')
      expect(headers[CSRF_HEADER]).toBe('csrf-1')
    }
    expect(calls[0].body).toBeUndefined()
  })
})

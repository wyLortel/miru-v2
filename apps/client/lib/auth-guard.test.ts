import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

import {
  AuthGuard,
  type AuthMessage,
  type LogoutResult,
  type Me,
  type MeResult,
  redirectTarget,
} from './auth-guard'

const A: Me = { loggedIn: true, consent: 'current', csrfToken: 'session-a' }
const B: Me = { loggedIn: true, consent: 'current', csrfToken: 'session-b' }
const authed = (me: Me): MeResult => ({ status: 'authenticated', me })
const signedOut: MeResult = { status: 'unauthenticated' }

// 응답 시점을 테스트가 정하는 가짜 /me
function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function setup() {
  const calls: { result: ReturnType<typeof deferred<MeResult>>; signal: AbortSignal }[] = []
  const sent: AuthMessage[] = []
  const resetData = vi.fn()
  let logoutResult: LogoutResult = 'ok'

  const guard = new AuthGuard({
    fetchMe(signal) {
      const result = deferred<MeResult>()
      calls.push({ result, signal })
      return result.promise
    },
    postLogout: async () => logoutResult,
    broadcast: (m) => sent.push(m),
    resetData,
  })

  // n번째 /me 요청에 응답하고 처리될 때까지 기다림
  async function answer(n: number, value: MeResult | Error) {
    if (value instanceof Error) calls[n].result.reject(value)
    else calls[n].result.resolve(value)
    await new Promise((r) => setTimeout(r, 0))
  }

  async function signIn(me: Me) {
    const p = guard.verify()
    await answer(calls.length - 1, authed(me))
    await p
  }

  const visible = () => guard.getState().phase === 'ready' && guard.getState().me !== null

  return {
    guard,
    calls,
    sent,
    resetData,
    answer,
    signIn,
    visible,
    setLogout: (r: LogoutResult) => (logoutResult = r),
  }
}

describe('처음 열 때', () => {
  it('본인 확인 전에는 가리고, 확인되면 연다', async () => {
    const t = setup()
    expect(t.visible()).toBe(false)

    const p = t.guard.verify()
    expect(t.guard.getState().phase).toBe('checking')
    expect(t.visible()).toBe(false)

    await t.answer(0, authed(A))
    await p
    expect(t.visible()).toBe(true)
    expect(t.guard.getState().me).toEqual(A)
  })
})

describe('탭 숨김·복귀, 뒤로 가기 복원', () => {
  it('숨겨지면 바로 가리고, 돌아와 확인되면 같은 접속의 입력은 유지한 채 연다', async () => {
    const t = setup()
    await t.signIn(A)

    t.guard.hide()
    expect(t.visible()).toBe(false)
    expect(t.guard.getState().me).toEqual(A) // 같은 사람이면 입력 유지

    void t.guard.verify()
    expect(t.visible()).toBe(false) // 확인 중에도 가림
    await t.answer(1, authed(A))
    expect(t.visible()).toBe(true)
    expect(t.resetData).not.toHaveBeenCalled()
  })

  it('A 로그아웃 후 B가 로그인한 상태로 복원되면 A의 화면은 버리고 B로 새로 시작한다', async () => {
    const t = setup()
    await t.signIn(A)
    t.guard.hide()

    void t.guard.verify()
    await t.answer(1, authed(B))

    expect(t.guard.getState().me).toEqual(B) // 접속이 바뀌어 화면을 새로 만듦(이전 입력 버림)
    expect(t.resetData).toHaveBeenCalledOnce() // A의 임시 데이터 삭제
    expect(t.sent).toContainEqual({ type: 'session-changed' })
  })

  it('복귀 때 /me가 실패하거나 네트워크가 끊기면 계속 가리고 다시 확인할 수 있다', async () => {
    const t = setup()
    await t.signIn(A)
    t.guard.hide()

    void t.guard.verify()
    await t.answer(1, new Error('network'))
    expect(t.guard.getState().phase).toBe('error')
    expect(t.visible()).toBe(false)

    // 다시 확인 버튼
    void t.guard.verify()
    await t.answer(2, authed(A))
    expect(t.visible()).toBe(true)
  })

  it('복귀 때 접속이 끊겼으면(401) 화면을 내리고 만료로 안내한다', async () => {
    const t = setup()
    await t.signIn(A)
    t.guard.hide()

    void t.guard.verify()
    await t.answer(1, signedOut)

    expect(t.guard.getState()).toEqual({ phase: 'signed-out', me: null, reason: 'expired' })
    expect(t.resetData).toHaveBeenCalled()
    expect(t.sent).toContainEqual({ type: 'logout' })
  })
})

describe('이전 계정의 늦은 응답', () => {
  it('먼저 보낸 확인(A)이 나중에 도착해도 버린다', async () => {
    const t = setup()
    void t.guard.verify() // 0번: A 시절 요청 (지연)
    void t.guard.verify() // 1번: B 로그인 후 요청

    expect(t.calls[0].signal.aborted).toBe(true) // 이전 요청은 취소
    await t.answer(1, authed(B))
    await t.answer(0, authed(A)) // 늦게 도착

    expect(t.guard.getState().me).toEqual(B)
    expect(t.visible()).toBe(true)
  })

  it('가린 뒤 도착한 응답으로는 화면을 열지 않는다', async () => {
    const t = setup()
    await t.signIn(A)

    void t.guard.verify()
    t.guard.hide() // 확인 중에 탭을 떠남
    await t.answer(1, authed(A))

    expect(t.guard.getState().phase).toBe('hidden')
    expect(t.visible()).toBe(false)
  })

  it('A의 개인 자료 요청이 B 로그인 뒤에 끝나도 B의 자료 자리에 들어가지 않는다', async () => {
    const queryClient = new QueryClient()
    const t = setup()
    await t.signIn(A)

    // A 접속으로 개인 자료 요청 (지연)
    const slow = deferred<string>()
    let aborted = false
    const pending = queryClient
      .fetchQuery({
        queryKey: ['private', A.csrfToken, 'draft'],
        queryFn: ({ signal }) => {
          signal.addEventListener('abort', () => (aborted = true))
          return slow.promise
        },
      })
      .catch(() => 'cancelled')

    // 접속이 B로 바뀌면 이전 자료 요청 취소 + 삭제 (AuthGate의 resetData와 같은 동작)
    t.resetData.mockImplementation(() => {
      void queryClient.cancelQueries({ queryKey: ['private'] })
      queryClient.removeQueries({ queryKey: ['private'] })
    })
    void t.guard.verify()
    await t.answer(1, authed(B))

    slow.resolve('A 전용')
    await pending

    expect(aborted).toBe(true)
    expect(queryClient.getQueryData(['private', A.csrfToken, 'draft'])).toBeUndefined()
    expect(queryClient.getQueryData(['private', B.csrfToken, 'draft'])).toBeUndefined()
  })
})

describe('다른 탭', () => {
  it('다른 탭에서 로그아웃하면 이 탭도 즉시 가리고 이전 입력을 버린다', async () => {
    const t = setup()
    await t.signIn(A)

    t.guard.receive({ type: 'logout' })

    // 서버 응답을 기다리기 전에 이미 화면이 내려감
    expect(t.guard.getState().me).toBeNull()
    expect(t.visible()).toBe(false)
    expect(t.resetData).toHaveBeenCalled()

    await t.answer(1, signedOut)
    expect(t.guard.getState().phase).toBe('signed-out')
  })

  it('다른 탭에서 접속이 바뀌었다는 알림을 받으면 가리고 다시 확인한다', async () => {
    const t = setup()
    await t.signIn(A)

    t.guard.receive({ type: 'session-changed' })
    expect(t.visible()).toBe(false)

    await t.answer(1, authed(B))
    expect(t.guard.getState().me).toEqual(B)
  })

  it('같은 접속이면 다시 알리지 않는다 (탭끼리 알림이 반복되지 않음)', async () => {
    const t = setup()
    await t.signIn(A)
    const before = t.sent.length

    t.guard.receive({ type: 'session-changed' })
    await t.answer(1, authed(A))

    expect(t.sent.length).toBe(before)
  })
})

describe('로그아웃', () => {
  it('누르는 즉시 가리고, 성공하면 화면과 데이터를 지우고 다른 탭에 알린다', async () => {
    const t = setup()
    await t.signIn(A)

    const p = t.guard.logout()
    expect(t.guard.getState().phase).toBe('logging-out')
    expect(t.visible()).toBe(false)
    await p

    expect(t.guard.getState()).toEqual({ phase: 'signed-out', me: null, reason: 'logged-out' })
    expect(t.resetData).toHaveBeenCalled()
    expect(t.sent).toContainEqual({ type: 'logout' })
  })

  it('실패하면 완료로 표시하지 않고 가린 채 다시 시도할 수 있다', async () => {
    const t = setup()
    await t.signIn(A)
    t.setLogout('failed')

    await t.guard.logout()

    expect(t.guard.getState().phase).toBe('logout-failed')
    expect(t.visible()).toBe(false)
    expect(t.sent).not.toContainEqual({ type: 'logout' })
  })
})

describe('동의서 판이 바뀐 학생 (docs/spec/06-consent-screen.md)', () => {
  it('[AC-4.1] outdated 학생은 본인 확인이 끝나도 개인 화면을 열지 않고 동의 화면으로 보낸다', async () => {
    const t = setup()
    await t.signIn(A)
    expect(t.visible()).toBe(true)

    // 쓰는 중 판이 올라감(예: 배포) → 다음 확인에서 outdated
    const p = t.guard.verify()
    await t.answer(1, authed({ ...A, consent: 'outdated' }))
    await p

    expect(t.guard.getState().phase).toBe('needs-consent')
    // 개인 화면을 아예 그리지 않는다 — 숨긴 채 그려 두면 안쪽 화면이 개인 자료를 불러온다
    expect(t.guard.getState().me).toBeNull()
    expect(t.visible()).toBe(false)
    expect(t.resetData).toHaveBeenCalled()
  })
})

describe('AuthGate가 어디로 보내나 (docs/spec/06-consent-screen.md)', () => {
  it('[AC-4.1] AuthGate는 needs-consent면 /consent로 보낸다', async () => {
    const t = setup()
    const p = t.guard.verify()
    await t.answer(0, authed({ ...A, consent: 'outdated' }))
    await p
    expect(redirectTarget(t.guard.getState())).toBe('/consent')
  })

  it("[AC-2.3] 새 판 동의 뒤 '/'에 돌아오면 /consent로 다시 보내지 않는다", async () => {
    const t = setup()
    const first = t.guard.verify()
    await t.answer(0, authed({ ...A, consent: 'outdated' }))
    await first
    // 동의 화면에서 동의하고 '/'로 돌아와 AuthGate가 다시 붙는다 → 확인부터(탭의 가드는 needs-consent를 들고 있다)
    const again = t.guard.verify()
    expect(redirectTarget(t.guard.getState())).toBeNull()
    await t.answer(1, authed(A))
    await again
    expect(redirectTarget(t.guard.getState())).toBeNull()
    expect(t.visible()).toBe(true)
  })
})

describe('로그아웃·만료 뒤 어디로 보내나 (docs/spec/08-login-logout-screens.md)', () => {
  it('[AC-5.1] 로그아웃이 성공하면 /logged-out으로 보낸다', async () => {
    for (const r of ['ok', 'expired'] as const) {
      const t = setup()
      await t.signIn(A)
      t.setLogout(r)
      await t.guard.logout()
      expect(redirectTarget(t.guard.getState())).toBe('/logged-out')
    }
    // 실패하면 완료로 보내지 않는다(#111)
    const f = setup()
    await f.signIn(A)
    f.setLogout('failed')
    await f.guard.logout()
    expect(redirectTarget(f.guard.getState())).toBeNull()
  })

  it('[AC-5.2] 쓰던 중 401이면 /logged-out?state=expired로, 처음부터 로그인 안 했으면 /login으로 보낸다', async () => {
    const t = setup()
    await t.signIn(A)
    const p = t.guard.verify()
    await t.answer(1, signedOut)
    await p
    expect(redirectTarget(t.guard.getState())).toBe('/logged-out?state=expired')

    const fresh = setup()
    const q = fresh.guard.verify()
    await fresh.answer(0, signedOut)
    await q
    expect(redirectTarget(fresh.guard.getState())).toBe('/login')
  })
})

describe('다른 탭의 로그아웃 (docs/spec/08-login-logout-screens.md)', () => {
  it('[AC-5.4] 다른 탭 로그아웃 알림을 받은 탭도 /logged-out으로 보낸다', async () => {
    const t = setup()
    await t.signIn(A)
    t.guard.receive({ type: 'logout' })
    // 알림을 받자마자 가리고 입력을 버린다(행선지는 확인 뒤에 정한다)
    expect(t.visible()).toBe(false)
    expect(redirectTarget(t.guard.getState())).toBeNull()
    await t.answer(1, signedOut)
    expect(redirectTarget(t.guard.getState())).toBe('/logged-out')
  })
})

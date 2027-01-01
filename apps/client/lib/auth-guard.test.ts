import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

import {
  AuthGuard,
  type AuthMessage,
  type LogoutResult,
  type Me,
  type MeResult,
  canShow,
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
  // 로그아웃 요청마다 넘긴 위조 방지 값(스펙 09 — 자동 로그아웃이 서버에 알렸는지 본다)
  const logoutCalls: string[] = []
  const logoutAllCalls: string[] = []
  // 서버 응답을 붙잡아 둘 때(스펙 09 AC-3.2). null이면 바로 logoutResult
  let logoutHold: Promise<LogoutResult> | null = null
  // 15분 시계가 끝났나(스펙 09). 기본은 안 끝남 — 옛 시험은 시계와 무관하다
  let idleExpired = false

  const guard = new AuthGuard({
    fetchMe(signal) {
      const result = deferred<MeResult>()
      calls.push({ result, signal })
      return result.promise
    },
    postLogout: async (csrfToken) => {
      logoutCalls.push(csrfToken)
      return logoutHold ?? logoutResult
    },
    // 모든 기기 로그아웃(API-04, 스펙 12 AC-12.3) — 이 기기 로그아웃과 따로 센다
    postLogoutAll: async (csrfToken) => {
      logoutAllCalls.push(csrfToken)
      return logoutResult
    },
    broadcast: (m) => sent.push(m),
    resetData,
    idleExpired: () => idleExpired,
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
    logoutCalls,
    logoutAllCalls,
    holdLogout: (p: Promise<LogoutResult>) => (logoutHold = p),
    setIdleExpired: (v: boolean) => (idleExpired = v),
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

describe('15분 자동 로그아웃 (docs/spec/09-idle-logout.md)', () => {
  it('[AC-3.1] 15분이 되면 개인 화면을 지우고 알리고 로그아웃 요청 후 SC-02 자동 로그아웃 상태로 보낸다', async () => {
    const t = setup()
    await t.signIn(A)

    t.guard.autoLogout()

    expect(t.guard.getState()).toEqual({ phase: 'signed-out', me: null, reason: 'auto' })
    expect(t.visible()).toBe(false)
    expect(t.resetData).toHaveBeenCalled()
    expect(t.sent).toContainEqual({ type: 'logout', reason: 'auto' })
    expect(t.logoutCalls).toEqual([A.csrfToken])
    expect(redirectTarget(t.guard.getState())).toBe('/logged-out?state=auto')
  })

  it('[AC-3.2] 자동 로그아웃은 서버 응답을 기다리지 않는다', async () => {
    const t = setup()
    await t.signIn(A)
    const server = deferred<LogoutResult>()
    t.holdLogout(server.promise) // 서버가 답하지 않음

    t.guard.autoLogout()
    // 응답 전인데 이미 지우고 보낼 곳이 정해졌다
    expect(t.guard.getState().me).toBeNull()
    expect(redirectTarget(t.guard.getState())).toBe('/logged-out?state=auto')

    // 늦게 실패가 와도 "로그아웃하지 못했어요"로 되돌리지 않는다(자리를 뜬 사람은 못 본다)
    server.resolve('failed')
    await new Promise((r) => setTimeout(r, 0))
    expect(t.guard.getState()).toEqual({ phase: 'signed-out', me: null, reason: 'auto' })
  })

  it('[AC-3.3] 로그아웃 뒤 늦게 온 응답은 화면에 그리지 않는다', async () => {
    const t = setup()
    await t.signIn(A)
    t.guard.hide()
    void t.guard.verify() // 탭에 돌아와 확인 중(응답 지연)

    t.guard.autoLogout()
    expect(t.calls[1].signal.aborted).toBe(true)
    await t.answer(1, authed(A)) // 로그아웃 뒤 도착

    expect(t.guard.getState()).toEqual({ phase: 'signed-out', me: null, reason: 'auto' })
    expect(t.visible()).toBe(false)
  })

  it('[AC-3.4] 다른 탭의 자동 로그아웃 알림을 받으면 가리고 401이면 SC-02 자동 로그아웃 상태로 보낸다', async () => {
    const t = setup()
    await t.signIn(A)

    t.guard.receive({ type: 'logout', reason: 'auto' })
    expect(t.visible()).toBe(false)
    expect(t.guard.getState().me).toBeNull()
    expect(t.resetData).toHaveBeenCalled()

    await t.answer(1, signedOut)
    expect(redirectTarget(t.guard.getState())).toBe('/logged-out?state=auto')
  })

  it('[AC-4.1] 열 때 마지막 활동이 15분을 넘었으면 글을 요청하지 않고 로그아웃한다', async () => {
    const t = setup()
    t.setIdleExpired(true)

    const p = t.guard.verify()
    // 위조 방지 값을 받으려고 /me만 부른다(학생 글 없음)
    expect(t.calls).toHaveLength(1)
    await t.answer(0, authed(A))
    await p

    // 개인 화면을 한 번도 만들지 않았다 → 안쪽 화면의 개인 자료 요청이 0번
    expect(t.guard.getState()).toEqual({ phase: 'signed-out', me: null, reason: 'auto' })
    expect(t.visible()).toBe(false)
    expect(t.logoutCalls).toEqual([A.csrfToken])
    expect(t.sent).toContainEqual({ type: 'logout', reason: 'auto' })
    expect(t.sent).not.toContainEqual({ type: 'session-changed' })
    expect(redirectTarget(t.guard.getState())).toBe('/logged-out?state=auto')
  })

  it('[AC-4.2] 열 때 시계가 끝났고 로그인도 안 돼 있으면 /login으로 보낸다', async () => {
    const t = setup()
    t.setIdleExpired(true)

    const p = t.guard.verify()
    await t.answer(0, signedOut)
    await p

    expect(t.logoutCalls).toEqual([])
    expect(redirectTarget(t.guard.getState())).toBe('/login')
  })

  it('[AC-4.3] 뒤로 가기로 돌아오면 다시 확인하고 15분이 지났으면 로그아웃한다', async () => {
    const t = setup()
    await t.signIn(A)
    t.guard.hide() // pagehide — 뒤로 가기 캐시에 넣기 전에 가림
    t.setIdleExpired(true) // 16분 뒤 뒤로 가기로 돌아옴

    const p = t.guard.verify() // pageshow(persisted)
    expect(t.visible()).toBe(false)
    await t.answer(1, authed(A))
    await p

    expect(t.guard.getState()).toEqual({ phase: 'signed-out', me: null, reason: 'auto' })
    expect(t.resetData).toHaveBeenCalled()
    expect(t.logoutCalls).toEqual([A.csrfToken])
    expect(redirectTarget(t.guard.getState())).toBe('/logged-out?state=auto')
  })

  it('[AC-4.1] 확인 중에 15분이 지나면 늦게 온 본인 확인으로 개인 화면을 열지 않는다', async () => {
    const t = setup()
    const p = t.guard.verify() // 14분 59초 — 아직 안 끝남
    t.setIdleExpired(true) // /me를 기다리는 사이 15분
    t.guard.autoLogout() // 감시자가 부름(아직 me 없음)
    await t.answer(0, authed(A))
    await p

    expect(t.visible()).toBe(false)
    expect(t.guard.getState()).toEqual({ phase: 'signed-out', me: null, reason: 'auto' })
    expect(t.logoutCalls).toEqual([A.csrfToken])
  })

  it('[AC-3.1] 직접 로그아웃 응답 전에 자동 로그아웃되면 늦은 결과로 상태를 되돌리지 않는다', async () => {
    for (const late of ['failed', 'ok'] as const) {
      const t = setup()
      await t.signIn(A)
      const server = deferred<LogoutResult>()
      t.holdLogout(server.promise)

      const manual = t.guard.logout() // [로그아웃]을 누르고 응답 대기
      t.guard.autoLogout() // 그 사이 15분
      server.resolve(late)
      await manual

      expect(t.guard.getState()).toEqual({ phase: 'signed-out', me: null, reason: 'auto' })
      expect(redirectTarget(t.guard.getState())).toBe('/logged-out?state=auto')
    }
  })

  it('[AC-3.4] 자동 로그아웃 알림을 받은 탭은 같은 알림을 다시 보내지 않는다', async () => {
    const t = setup()
    await t.signIn(A)
    t.setIdleExpired(true)

    t.guard.receive({ type: 'logout', reason: 'auto' })
    await t.answer(1, authed(A)) // 보낸 탭의 로그아웃이 서버에 아직 안 닿음

    // 서버에는 한 번 더 알리지만(세션을 끊는 쪽으로 넘어짐), 다른 탭에 알림을 되돌려 보내지 않는다(탭끼리 핑퐁 방지)
    expect(t.logoutCalls).toEqual([A.csrfToken])
    expect(t.sent).not.toContainEqual({ type: 'logout', reason: 'auto' })
    expect(redirectTarget(t.guard.getState())).toBe('/logged-out?state=auto')
  })
})

describe('내 계정·탈퇴 (docs/spec/12-account-screens.md)', () => {
  it('[AC-12.3] 모든 기기 로그아웃은 가린 채 logout-all을 보내고, 성공·401이면 알리고 SC-02로, 실패면 같은 것을 다시 시도한다', async () => {
    for (const result of ['ok', 'expired'] as const) {
      const t = setup()
      await t.signIn(A)
      t.setLogout(result)

      const p = t.guard.logoutAll()
      expect(t.guard.getState().phase).toBe('logging-out') // 누르는 즉시 가림
      await p

      expect(t.logoutAllCalls).toEqual([A.csrfToken])
      expect(t.logoutCalls).toEqual([]) // 이 기기 로그아웃으로 바뀌지 않음
      expect(t.guard.getState()).toEqual({ phase: 'signed-out', me: null, reason: 'logged-out' })
      expect(redirectTarget(t.guard.getState())).toBe('/logged-out')
      expect(t.sent).toContainEqual({ type: 'logout' })
    }

    // 실패 → 완료로 보내지 않고, [다시 시도]는 모든 기기 로그아웃을 다시 보낸다
    const t = setup()
    await t.signIn(A)
    t.setLogout('failed')
    await t.guard.logoutAll()
    expect(t.guard.getState().phase).toBe('logout-failed')
    expect(t.sent).not.toContainEqual({ type: 'logout' })

    t.setLogout('ok')
    await t.guard.retryLogout()
    expect(t.logoutAllCalls).toEqual([A.csrfToken, A.csrfToken])
    expect(t.logoutCalls).toEqual([])
    expect(t.guard.getState().phase).toBe('signed-out')
  })

  it('[AC-12.3] 헤더 로그아웃의 [다시 시도]는 이 기기 로그아웃만 다시 보낸다', async () => {
    const t = setup()
    await t.signIn(A)
    t.setLogout('failed')
    await t.guard.logout()

    t.setLogout('ok')
    await t.guard.retryLogout()
    expect(t.logoutCalls).toEqual([A.csrfToken, A.csrfToken])
    expect(t.logoutAllCalls).toEqual([])
  })

  it('[AC-12.6] 옛 판 허용 화면에서만 옛 판 학생을 연다', async () => {
    const t = setup()
    t.guard.allowOutdatedConsent(true) // SC-14
    const p = t.guard.verify()
    await t.answer(0, authed({ ...A, consent: 'outdated' }))
    await p
    expect(t.visible()).toBe(true)

    // 다른 화면으로 가면(허용 끔) 같은 학생을 SC-03으로 보낸다
    t.guard.allowOutdatedConsent(false)
    const q = t.guard.verify()
    await t.answer(1, authed({ ...A, consent: 'outdated' }))
    await q
    expect(t.guard.getState().phase).toBe('needs-consent')
    expect(redirectTarget(t.guard.getState())).toBe('/consent')
  })

  it('[AC-12.10] 탈퇴 204면 개인 화면을 내리고 알린 뒤 withdrawn으로 간다', async () => {
    const t = setup()
    await t.signIn(A)

    t.guard.withdrawn()

    expect(t.guard.getState()).toEqual({ phase: 'signed-out', me: null, reason: 'withdrawn' })
    expect(t.resetData).toHaveBeenCalled()
    expect(redirectTarget(t.guard.getState())).toBe('/logged-out?state=withdrawn')
    expect(t.sent).toContainEqual({ type: 'logout', reason: 'withdrawn' })

    // 알림을 받은 다른 탭도 확인 결과 401이면 탈퇴 문구로 간다
    const other = setup()
    await other.signIn(A)
    other.guard.receive({ type: 'logout', reason: 'withdrawn' })
    await other.answer(1, signedOut)
    expect(redirectTarget(other.guard.getState())).toBe('/logged-out?state=withdrawn')
  })

  it('[AC-12.11] 탈퇴 401 뒤 다시 확인하면 지웠다고 하지 않고 만료로 간다', async () => {
    const t = setup()
    await t.signIn(A)

    const p = t.guard.verify() // 화면이 401을 받으면 부르는 것
    await t.answer(1, signedOut)
    await p

    expect(redirectTarget(t.guard.getState())).toBe('/logged-out?state=expired')
  })
})

describe('옛 판으로 열어 둔 탭 (#121 리뷰 [1])', () => {
  it('[AC-2.3] 옛 판으로 열려 있던 탭도 새 판에 동의한 뒤에는 개인 화면을 연다', async () => {
    const t = setup()
    t.guard.allowOutdatedConsent(true) // SC-14·SC-15
    await t.signIn({ ...A, consent: 'outdated' })
    // 다른 탭에서 동의 → 세션(csrfToken)은 그대로이고 판만 바뀐다
    t.guard.allowOutdatedConsent(false)
    await t.signIn(A)
    expect(t.guard.getState()).toMatchObject({ phase: 'ready', me: { consent: 'current' } })
    expect(canShow(t.guard.getState(), false)).toBe(true)
  })
})

describe('옛 판 허용이 새지 않게 (스펙 12 AC-12.6, #116 리뷰 [1])', () => {
  it('[AC-12.6] 옛 판 학생은 허용 화면이 아니면 확인 전 첫 그림에서도 개인 화면을 그리지 않는다', () => {
    const ready = {
      phase: 'ready' as const,
      me: { ...A, consent: 'outdated' as const },
      reason: 'none' as const,
    }
    // SC-14에서 확인을 마친 상태가 남은 채 다른 화면의 AuthGate가 첫 그림을 그릴 때
    expect(canShow(ready, false)).toBe(false)
    expect(canShow(ready, true)).toBe(true)
    expect(canShow({ ...ready, me: A }, false)).toBe(true)
    expect(canShow({ ...ready, phase: 'checking' }, true)).toBe(false)
    expect(canShow({ ...ready, me: null }, true)).toBe(false)
  })
})

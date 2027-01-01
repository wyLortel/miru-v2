'use client'

import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'

import { Button } from '@/components/ui/button'
import { apiWrite } from '@/lib/api'
import {
  AuthGuard,
  INITIAL_STATE,
  type AuthMessage,
  type Me,
  type MeResult,
  redirectTarget,
} from '@/lib/auth-guard'
import { isIdleExpired, IdleWatcher, type IdleStatus } from '@/lib/idle'

import { IdleWarningView } from './idle-warning'

const CHANNEL_NAME = 'miru-auth'
// 개인 자료는 모두 이 키 아래에 두고, 접속이 바뀌면 통째로 지움
const PRIVATE_KEY = 'private'

async function fetchMe(signal: AbortSignal): Promise<MeResult> {
  const res = await fetch('/api/v2/me', { cache: 'no-store', signal })
  if (res.status === 401) return { status: 'unauthenticated' }
  if (!res.ok) throw new Error(`me ${res.status}`)
  return { status: 'authenticated', me: (await res.json()) as Me }
}

// 탭 하나에 하나만 (같은 탭의 화면들이 같은 상태를 봄)
let guard: AuthGuard | null = null
let channel: BroadcastChannel | null = null

function getGuard(queryClient: QueryClient) {
  if (guard) return guard
  channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME)
  const g = new AuthGuard({
    fetchMe,
    async postLogout(csrfToken) {
      const result = await apiWrite('/api/v2/logout', { method: 'POST', csrfToken })
      if (result.ok) return 'ok'
      return result.reason === 'expired' ? 'expired' : 'failed'
    },
    broadcast: (message) => channel?.postMessage(message),
    resetData() {
      // 진행 중인 이전 계정 요청 취소 + 받아 둔 자료 삭제
      void queryClient.cancelQueries({ queryKey: [PRIVATE_KEY] })
      queryClient.removeQueries({ queryKey: [PRIVATE_KEY] })
    },
    // 15분 시계(스펙 09). localStorage를 못 쓰는 곳은 lib/idle이 끝난 시계로 본다
    idleExpired: () =>
      typeof localStorage === 'undefined' ? true : isIdleExpired(localStorage, Date.now()),
  })
  channel?.addEventListener('message', (e: MessageEvent<AuthMessage>) => g.receive(e.data))
  guard = g
  return g
}

// AuthGate 밖(SC-03 새 판 [로그아웃])에서 로그아웃했을 때 다른 탭의 개인 화면도 내리게 알린다.
// 이 탭의 가드(있으면)도 같은 이름의 채널로 받아 자료를 지우고 다시 확인한다
export function broadcastLogout() {
  if (typeof BroadcastChannel === 'undefined') return
  const ch = new BroadcastChannel(CHANNEL_NAME)
  ch.postMessage({ type: 'logout' } satisfies AuthMessage)
  ch.close()
}

type AuthContextValue = { me: Me; logout: () => void }
const AuthContext = createContext<AuthContextValue | null>(null)

// AuthGate 안쪽 화면에서 로그인 정보와 로그아웃을 꺼내 씀
export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth는 AuthGate 안에서만 사용할 수 있어요')
  return value
}

// 개인 자료 조회: 키에 현재 접속을 넣어 이전 계정의 늦은 응답이 새 계정 화면에 섞이지 않게 함
export function usePrivateQuery<T>(
  key: readonly unknown[],
  fetcher: (signal: AbortSignal) => Promise<T>,
) {
  const { me } = useAuth()
  return useQuery({
    queryKey: [PRIVATE_KEY, me.csrfToken, ...key],
    queryFn: ({ signal }) => fetcher(signal),
    retry: false,
  })
}

// OV-01 15분 무활동(스펙 09). 활동을 감시자에 넘기고, 15분이면 가드가 자동 로그아웃한다.
// 키·클릭·터치 = strong(경고도 닫음), 마우스 움직임·스크롤 = weak(경고 전에만, "정한 것" 3)
function useIdleWatch(g: AuthGuard) {
  const [status, setStatus] = useState<IdleStatus>({ phase: 'active' })
  const watcher = useRef<IdleWatcher | null>(null)

  useEffect(() => {
    const w = new IdleWatcher({
      storage: localStorage,
      now: Date.now,
      onStatus: setStatus,
      onExpire: () => g.autoLogout(),
    })
    watcher.current = w
    const strong = () => w.activity('strong')
    const weak = () => w.activity('weak')
    // capture: 안쪽 화면이 이벤트 전파를 막아도 센다. scroll은 버블링하지 않아 capture로만 window에 온다
    const opts = { capture: true, passive: true }
    const events: [string, () => void][] = [
      ['keydown', strong],
      ['pointerdown', strong],
      ['pointermove', weak],
      ['wheel', weak],
      ['scroll', weak],
    ]
    events.forEach(([name, fn]) => window.addEventListener(name, fn, opts))
    w.start()
    return () => {
      w.stop()
      events.forEach(([name, fn]) => window.removeEventListener(name, fn, opts))
      watcher.current = null
    }
  }, [g])

  return { status, keepGoing: () => watcher.current?.activity('strong') }
}

// 로그인이 확인될 때까지 개인 화면을 가림
// 탭이 숨겨지거나 페이지를 떠날 때도 가리고, 돌아오면 가린 채로 다시 확인
export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const g = getGuard(queryClient)
  const state = useSyncExternalStore(g.subscribe, g.getState, () => INITIAL_STATE)
  const idle = useIdleWatch(g)

  useEffect(() => {
    // 처음 열 때, 뒤로 가기로 다시 그려질 때 모두 확인부터
    void g.verify()

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushSync(() => g.hide())
      } else {
        void g.verify()
      }
    }
    // 브라우저가 화면을 저장(뒤로 가기 캐시)하기 전에 가린 화면으로 바꿔 둠
    const onPageHide = () => flushSync(() => g.hide())
    // 뒤로 가기 캐시에서 복원되면 가린 채로 다시 확인
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void g.verify()
    }

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onPageShow)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
    }
  }, [g])

  // 로그인 필요 → 로그인 화면으로. 쓰던 중 만료됐으면 안내 문구와 함께
  // 로그인 필요 → 로그인 화면, 동의서 판이 옛것 → SC-03 새 판 동의(D-074-6, docs/spec/06 AC-4.1).
  // 위 effect의 verify()가 먼저 상태를 바꿨을 수 있어 g.getState()로 다시 읽는다(리뷰 [1])
  useEffect(() => {
    const to = redirectTarget(g.getState())
    if (to) router.replace(to)
  }, [state.phase, state.reason, router, g])

  const { phase, me } = state
  const visible = phase === 'ready' && me !== null
  // 13분 경고: 뒤의 개인 화면은 흐리게 가리고 누를 수 없게(SC-DC3, 스펙 09 AC-2.2)
  const warning = visible && idle.status.phase === 'warning'

  return (
    <>
      {!visible && <GateMessage phase={phase} guard={g} />}
      {me && (
        // 같은 접속이면 숨겨도 입력 유지, 접속이 바뀌면 key가 달라져 화면을 새로 만듦(이전 입력 버림)
        <div key={me.csrfToken} hidden={!visible} inert={!visible || warning}>
          <AuthContext.Provider value={{ me, logout: g.logout }}>{children}</AuthContext.Provider>
        </div>
      )}
      <IdleWarningView
        open={warning}
        remainingMs={idle.status.phase === 'warning' ? idle.status.remainingMs : 0}
        onContinue={idle.keepGoing}
      />
    </>
  )
}

function GateMessage({ phase, guard: g }: { phase: string; guard: AuthGuard }) {
  let content: ReactNode
  switch (phase) {
    case 'error':
      content = (
        <>
          로그인 상태를 확인하지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.
          <Button variant="outline" size="sm" onClick={() => void g.verify()}>
            다시 확인
          </Button>
        </>
      )
      break
    case 'logging-out':
      content = '로그아웃하고 있어요…'
      break
    case 'logout-failed':
      content = (
        <>
          로그아웃하지 못했어요. 아직 로그인된 상태예요.
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void g.logout()}>
              다시 시도
            </Button>
            <Button variant="outline" size="sm" onClick={g.cancelLogout}>
              돌아가기
            </Button>
          </div>
        </>
      )
      break
    case 'signed-out':
      // 로그아웃·만료는 SC-02, 처음 온 사람은 SC-01로 간다 — 행선지를 말하지 않는다(#113 리뷰 [4])
      content = '화면을 가렸어요. 이동하고 있어요…'
      break
    case 'needs-consent':
      content = '동의 내용이 바뀌었어요. 동의 화면으로 이동할게요.'
      break
    default:
      content = '로그인 상태를 확인하고 있어요…'
  }

  return (
    <main
      aria-live="polite"
      className="mx-auto flex w-full max-w-2xl flex-col items-start gap-4 px-6 py-16 text-fg-3"
    >
      {content}
    </main>
  )
}

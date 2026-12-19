'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { apiWrite } from '@/lib/api'

// 서버가 돌려주는 값: 로그인 상태, 동의 여부, 쓰기 요청용 위조 방지 값
// (세션 번호는 HttpOnly 쿠키에만 있어 화면 코드는 못 읽음)
type Me = { loggedIn: true; aiConsent: boolean; csrfToken: string }
type MeResult = { status: 'authenticated'; me: Me } | { status: 'unauthenticated' }

async function fetchMe(): Promise<MeResult> {
  const res = await fetch('/api/v2/me', { cache: 'no-store' })
  if (res.status === 401) return { status: 'unauthenticated' }
  if (!res.ok) throw new Error(`me ${res.status}`)
  return { status: 'authenticated', me: (await res.json()) as Me }
}

type LogoutState = 'idle' | 'pending' | 'failed'

type AuthContextValue = { me: Me; logout: () => void }
const AuthContext = createContext<AuthContextValue | null>(null)

// AuthGate 안쪽 화면에서 로그인 정보와 로그아웃을 꺼내 씀
export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth는 AuthGate 안에서만 사용할 수 있어요')
  return value
}

// 로그인이 확인될 때까지 개인 화면을 가림: 확인 중 → 로그인 필요 / 본인 확인 완료
export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['me'],
    queryFn: fetchMe,
    retry: false,
    staleTime: 0,
  })
  const [logoutState, setLogoutState] = useState<LogoutState>('idle')

  // 한 번이라도 본인 확인이 됐다가 401이 오면 = 접속이 만료/취소된 것
  const wasAuthenticated = useRef(false)
  useEffect(() => {
    if (data?.status === 'authenticated') wasAuthenticated.current = true
  }, [data])

  const needsLogin = data?.status === 'unauthenticated'

  // 쿠키 없음·만료·취소(401)면 로그인 화면으로. 쓰던 중 만료됐으면 안내 문구와 함께
  useEffect(() => {
    if (!needsLogin) return
    router.replace(wasAuthenticated.current ? '/login?error=session_expired' : '/login')
  }, [needsLogin, router])

  async function logout() {
    if (data?.status !== 'authenticated') return
    // 누르는 즉시 개인 화면부터 가림
    setLogoutState('pending')
    const result = await apiWrite('/api/v2/logout', {
      method: 'POST',
      csrfToken: data.me.csrfToken,
    })

    // 401 = 이미 서버에서 끊긴 접속 → 로그아웃된 것과 같음
    if (result.ok || result.reason === 'expired') {
      wasAuthenticated.current = false
      queryClient.removeQueries({ queryKey: ['me'] })
      router.replace('/login')
      return
    }
    // 실패하면 완료로 표시하지 않음
    setLogoutState('failed')
  }

  if (logoutState === 'pending') {
    return <GateMessage>로그아웃하고 있어요…</GateMessage>
  }

  if (logoutState === 'failed') {
    return (
      <GateMessage>
        로그아웃하지 못했어요. 아직 로그인된 상태예요.
        <div className="flex gap-2">
          <Button size="sm" onClick={() => logout()}>
            다시 시도
          </Button>
          <Button variant="outline" size="sm" onClick={() => setLogoutState('idle')}>
            돌아가기
          </Button>
        </div>
      </GateMessage>
    )
  }

  if (isPending) {
    return <GateMessage>로그인 상태를 확인하고 있어요…</GateMessage>
  }

  if (isError) {
    return (
      <GateMessage>
        로그인 상태를 확인하지 못했어요.
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          다시 시도
        </Button>
      </GateMessage>
    )
  }

  if (needsLogin) {
    return <GateMessage>로그인이 필요해요. 로그인 화면으로 이동할게요.</GateMessage>
  }

  return <AuthContext.Provider value={{ me: data.me, logout }}>{children}</AuthContext.Provider>
}

function GateMessage({ children }: { children: ReactNode }) {
  return (
    <main
      aria-live="polite"
      className="mx-auto flex w-full max-w-2xl flex-col items-start gap-4 px-6 py-16 text-zinc-600"
    >
      {children}
    </main>
  )
}

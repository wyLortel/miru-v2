'use client'

import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useEffect, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'

// 서버가 돌려주는 값은 로그인 상태와 동의 여부뿐 (세션 번호는 쿠키에만 있고 화면 코드는 못 읽음)
type Me = { loggedIn: true; aiConsent: boolean }
type MeResult = { status: 'authenticated'; me: Me } | { status: 'unauthenticated' }

async function fetchMe(): Promise<MeResult> {
  const res = await fetch('/api/v2/me', { cache: 'no-store' })
  if (res.status === 401) return { status: 'unauthenticated' }
  if (!res.ok) throw new Error(`me ${res.status}`)
  return { status: 'authenticated', me: (await res.json()) as Me }
}

// 로그인이 확인될 때까지 개인 화면을 가림: 확인 중 → 로그인 필요 / 본인 확인 완료
export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter()
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['me'],
    queryFn: fetchMe,
    retry: false,
    staleTime: 0,
  })

  const needsLogin = data?.status === 'unauthenticated'

  // 쿠키 없음·만료·취소(401)면 로그인 화면으로
  useEffect(() => {
    if (needsLogin) router.replace('/login')
  }, [needsLogin, router])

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

  return <>{children}</>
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

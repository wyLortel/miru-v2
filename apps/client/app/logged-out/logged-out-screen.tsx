'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'

import type { Me, MeResult } from '@/lib/auth-guard'
import { afterMe } from '@/lib/logged-out'

import { LoggedOutView } from './logged-out-view'

// null = 확인 실패(네트워크·5xx)
async function fetchMe(signal: AbortSignal): Promise<MeResult | null> {
  try {
    const res = await fetch('/api/v2/me', { cache: 'no-store', signal })
    if (res.status === 401) return { status: 'unauthenticated' }
    if (!res.ok) return null
    return { status: 'authenticated', me: (await res.json()) as Me }
  } catch {
    return null
  }
}

// SC-02 — AuthGate 밖(로그인 전 껍데기). 열릴 때와 뒤로 가기로 돌아올 때마다 /me를 본다:
// 아직 로그인돼 있으면 "로그아웃했어요"를 보이지 않고 '/'로(스펙 08 AC-4.1, 공용 PC)
export function LoggedOutScreen() {
  const router = useRouter()
  const state = useSearchParams().get('state')
  const [shown, setShown] = useState(false)

  useEffect(() => {
    let controller = new AbortController()
    const check = () => {
      setShown(false)
      void fetchMe(controller.signal).then((result) => {
        if (controller.signal.aborted) return
        const next = afterMe(result)
        if (next.kind === 'go') router.replace(next.to)
        else setShown(true)
      })
    }
    // 뒤로 가기 캐시에서 복원되면 effect가 다시 돌지 않는다 → 직접 다시 본다
    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return
      controller.abort()
      controller = new AbortController()
      check()
    }
    // 뒤로 가기 캐시에 넣기 전에 문구를 거둔다 — 안 그러면 다시 로그인한 뒤 뒤로 가기로 올 때
    // 저장된 "로그아웃했어요"가 /me 확인보다 먼저 보인다(AuthGate의 pagehide와 같은 방식, #113 리뷰 [1])
    const onPageHide = () => flushSync(() => setShown(false))
    check()
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      controller.abort()
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [router])

  if (!shown) {
    return (
      <p aria-live="polite" className="mx-auto max-w-110 px-6 py-16 text-center text-fg-3">
        확인하고 있어요…
      </p>
    )
  }
  return <LoggedOutView state={state} />
}

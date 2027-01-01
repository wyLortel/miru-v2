'use client'

import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'

import { startIdleClockNow } from '@/lib/idle'

import { LoginView } from './login-view'

// 정적 내보내기(D-070-2)에서는 요청 때만 아는 주소 쿼리를 서버에서 읽을 수 없다 → 브라우저에서 읽는다.
// useSearchParams를 쓰는 곳은 page의 Suspense 안에 있어야 빌드가 나머지 화면을 미리 그릴 수 있다.
export function LoginScreen() {
  // 같은 이름이 여러 번 와도(?error=a&error=b) get은 첫 번째만 준다
  const code = useSearchParams().get('error')
  const [busy, setBusy] = useState(false)

  // 뒤로 가기 캐시에서 돌아오면 로딩이 남아 버튼을 못 누른다 → 풀어 준다(AC-2.5)
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(false)
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  // 누를 때 15분 시계를 새로 건다 — 로그아웃한 브라우저의 값은 오래됐거나 지워져 있어 안 걸면 로그인 직후 `/`에서 곧장 자동 로그아웃된다(스펙 09 AC-1.4)
  const start = () => {
    startIdleClockNow()
    setBusy(true)
  }
  return <LoginView code={code} busy={busy} onStart={start} />
}

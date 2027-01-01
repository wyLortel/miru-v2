import { Suspense } from 'react'

import { GuestShell } from '@/_components/app-shell'

import { LoggedOutScreen } from './logged-out-screen'

export const metadata = { title: '로그아웃 · MIRU' }

// SC-02 로그아웃 완료 — docs/spec/08-login-logout-screens.md. 헤더는 로그인 전 모양(로고만, 09 SC-02).
// 주소는 스펙 08 "정한 것" 1. 상태는 ?state=auto|withdrawn|expired
export default function LoggedOutPage() {
  return (
    <GuestShell>
      <Suspense fallback={null}>
        <LoggedOutScreen />
      </Suspense>
    </GuestShell>
  )
}

import { Suspense } from 'react'

import { GuestShell } from '@/_components/app-shell'

import { LoginScreen } from './login-screen'
import { LoginView } from './login-view'

export const metadata = { title: '로그인 · MIRU' }

// SC-01 로그인 — docs/spec/08-login-logout-screens.md. 로그인 전 껍데기(로고만, 스펙 01 AC-1.4)
export default function LoginPage() {
  return (
    <GuestShell>
      {/* 빌드 때는 쿼리를 모르므로 기본 모양을 미리 그려 둔다(쿼리를 읽으면 띠가 더해진다) */}
      <Suspense fallback={<LoginView code={null} busy={false} />}>
        <LoginScreen />
      </Suspense>
    </GuestShell>
  )
}

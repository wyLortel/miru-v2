import { Suspense } from 'react'

import { GuestShell } from '../../_components/app-shell'
import { Button } from '../../components/ui/button'
import { LoginError } from './login-error'

const GOOGLE_LOGIN_PATH = '/api/v2/auth/google'

export default function LoginPage() {
  return (
    <GuestShell>
      <div className="mx-auto flex w-full max-w-sm flex-col gap-6 px-6 py-24">
        <header className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold">MIRU 시작하기</h1>
          <p className="text-fg-3">Google 계정으로 로그인하면 내가 쓴 글을 이어서 볼 수 있어요.</p>
        </header>

        <Suspense fallback={null}>
          <LoginError />
        </Suspense>

        <Button asChild size="lg" className="w-full">
          <a href={GOOGLE_LOGIN_PATH}>Google로 시작하기</a>
        </Button>
      </div>
    </GuestShell>
  )
}

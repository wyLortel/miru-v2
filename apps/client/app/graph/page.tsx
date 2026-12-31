import { AppShell } from '@/_components/app-shell'
import { AuthGate } from '@/_components/auth-gate'
import { ComingSoon } from '@/_components/coming-soon'

export const metadata = { title: '모티베이션 그래프 · MIRU' }

// 빈 자리 페이지(#104, docs/spec/01-app-shell.md AC-5.1). 본문은 이 화면의 이슈에서 만든다.
export default function Page() {
  return (
    <AuthGate>
      <AppShell>
        <ComingSoon title="모티베이션 그래프" />
      </AppShell>
    </AuthGate>
  )
}

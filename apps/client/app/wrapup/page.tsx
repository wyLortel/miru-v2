import { AppShell } from '@/_components/app-shell'
import { AuthGate } from '@/_components/auth-gate'

import { WrapupScreen } from './wrapup-screen'

export const metadata = { title: '정리 확인 · MIRU' }

// SC-07 정리 확인 — docs/spec/43-wrapup-screen.md. 학생 글이 보이는 화면이라 AuthGate 안에 둔다
export default function Page() {
  return (
    <AuthGate>
      <AppShell>
        <WrapupScreen />
      </AppShell>
    </AuthGate>
  )
}

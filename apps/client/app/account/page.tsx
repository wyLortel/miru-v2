import { AppShell } from '@/_components/app-shell'
import { AuthGate } from '@/_components/auth-gate'

import { AccountScreen } from './account-screen'

export const metadata = { title: '내 계정 · MIRU' }

// SC-13 내 계정 — docs/spec/12-account-screens.md
export default function Page() {
  return (
    <AuthGate>
      <AppShell>
        <AccountScreen />
      </AppShell>
    </AuthGate>
  )
}

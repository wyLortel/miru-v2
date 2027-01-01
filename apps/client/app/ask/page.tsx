import { AppShell } from '@/_components/app-shell'
import { AuthGate } from '@/_components/auth-gate'
import { CONTACT_EMAIL } from '@/lib/contact'

import { AskView } from './ask-view'

export const metadata = { title: '1:1 문의 · MIRU' }

// SC-16. 로그인해야 열린다 — 메일 주소가 정해질 때까지(스펙 01 "정하지 않은 것", 우영 2026-12-31)
export default function Page() {
  return (
    <AuthGate>
      <AppShell>
        <AskView email={CONTACT_EMAIL} />
      </AppShell>
    </AuthGate>
  )
}

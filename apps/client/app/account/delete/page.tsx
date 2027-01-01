import { AppShell } from '@/_components/app-shell'
import { AuthGate } from '@/_components/auth-gate'

import { DeleteScreen } from './delete-screen'

export const metadata = { title: '탈퇴 확인 · MIRU' }

// SC-14 탈퇴 확인 — docs/spec/12-account-screens.md.
// 옛 판 동의 학생도 연다(SC-03 새 판 [탈퇴하기], 스펙 06 정한 것 2 · AC-12.6). 다른 화면은 그대로 SC-03으로 보낸다.
export default function Page() {
  return (
    <AuthGate allowOutdatedConsent>
      <AppShell>
        <DeleteScreen />
      </AppShell>
    </AuthGate>
  )
}

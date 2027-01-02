import { AppShell } from '@/_components/app-shell'
import { AuthGate } from '@/_components/auth-gate'

import { RoadmapScreen } from './roadmap-screen'

export const metadata = { title: '로드맵 · MIRU' }

// SC-05 로드맵 — docs/spec/19-roadmap.md. 내 진행 상태가 보이는 화면이라 AuthGate 안에 둔다
export default function Page() {
  return (
    <AuthGate>
      <AppShell>
        <RoadmapScreen />
      </AppShell>
    </AuthGate>
  )
}

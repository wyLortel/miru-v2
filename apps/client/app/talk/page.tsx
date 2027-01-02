import type { Viewport } from 'next'

import { AppShell } from '@/_components/app-shell'
import { AuthGate } from '@/_components/auth-gate'

import { TalkScreen } from './talk-screen'

export const metadata = { title: '이야기하기 · MIRU' }
// 휴대폰 키보드가 열리면 화면이 함께 줄어 입력창이 키보드 위에 남는다(시안 sc06.html)
export const viewport: Viewport = { interactiveWidget: 'resizes-content' }

// SC-06 대화 — docs/spec/37-talk-screen.md. 학생 글이 보이는 화면이라 AuthGate 안에 둔다
export default function Page() {
  return (
    <AuthGate>
      <AppShell focus>
        <TalkScreen />
      </AppShell>
    </AuthGate>
  )
}

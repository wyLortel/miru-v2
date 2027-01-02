import { AppShell } from '@/_components/app-shell'
import { AuthGate } from '@/_components/auth-gate'

import { QuestionListScreen } from './question-list-screen'

// SC-04 질문 리스트 — 로그인한 학생의 첫 화면. 본인 확인이 끝나야 개인 영역을 보여 준다
export default function Home() {
  return (
    <AuthGate>
      <AppShell>
        <QuestionListScreen />
      </AppShell>
    </AuthGate>
  )
}

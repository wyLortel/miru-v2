import { AppShell } from '@/_components/app-shell'
import { AuthGate } from '@/_components/auth-gate'
import { ComingSoon } from '@/_components/coming-soon'

export const metadata = { title: '자기분석이란? · MIRU' }

// 빈 자리 페이지(#104, AC-5.1). SC-15는 로그인 전에도 여는 안내 페이지지만, 그 화면을 만들기 전까지는
// 메뉴에서 누른 로그인한 학생이 로그아웃·메뉴를 잃지 않게 로그인한 껍데기에 둔다(리뷰 [2]). 손님용 헤더는 SC-15에서.
export default function Page() {
  return (
    <AuthGate>
      <AppShell>
        <ComingSoon title="자기분석이란?" />
      </AppShell>
    </AuthGate>
  )
}

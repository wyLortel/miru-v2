import { GuestShell } from '@/_components/app-shell'
import { ComingSoon } from '@/_components/coming-soon'

export const metadata = { title: '자기분석이란? · MIRU' }

// 빈 자리 페이지(#104, AC-5.1). 로그인 전에도 여는 화면이라 로그인 전 헤더를 쓴다(AC-1.4). 로그인 상태 헤더는 SC-15에서 정한다.
export default function Page() {
  return (
    <GuestShell>
      <ComingSoon title="자기분석이란?" />
    </GuestShell>
  )
}

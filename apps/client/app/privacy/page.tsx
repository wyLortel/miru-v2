import { GuestShell } from '@/_components/app-shell'
import { ComingSoon } from '@/_components/coming-soon'

export const metadata = { title: '개인정보 처리방침 · MIRU' }

// 빈 자리 페이지(#104, AC-5.1). 로그인 전에도 여는 화면이라 로그인 전 헤더를 쓴다(AC-1.4).
export default function Page() {
  return (
    <GuestShell>
      <ComingSoon title="개인정보 처리방침" />
    </GuestShell>
  )
}

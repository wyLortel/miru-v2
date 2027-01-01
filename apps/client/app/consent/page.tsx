import { GuestShell, Page } from '@/_components/app-shell'

import { ConsentScreen } from './consent-screen'

export const metadata = { title: '가입 동의 · MIRU' }

// SC-03 가입 동의(처음 · 새 판) — docs/spec/06-consent-screen.md. 주소는 스펙 04 "정한 것" 2.
// 약속 화면: 로그인 전 껍데기(로고만), 손그림 없음.
export default function ConsentPage() {
  return (
    <GuestShell>
      <Page width="narrow">
        <ConsentScreen />
      </Page>
    </GuestShell>
  )
}

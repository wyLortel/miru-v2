import { AppShell, Page } from '@/_components/app-shell'
import { AuthGate } from '@/_components/auth-gate'

import { ConsentView } from '../../consent/consent-view'

export const metadata = { title: '동의한 내용 · MIRU' }

// 내 계정의 [무엇을 보내는지 보기] — 시안 sc03 `view`, docs/spec/12-account-screens.md AC-12.4·12.5.
// SC-03과 같은 본문을 읽기만 한다(본문은 consent-view 한 곳). 서버에 아무것도 쓰지 않는다.
export default function ConsentReadPage() {
  return (
    <AuthGate>
      <AppShell>
        <Page width="narrow">
          <ConsentView mode="view" />
        </Page>
      </AppShell>
    </AuthGate>
  )
}

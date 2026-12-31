import { AppShell, Page } from '../_components/app-shell'
import { AuthGate } from '../_components/auth-gate'
import { PrivateMemo } from '../_components/private-memo'
import { SentencePicker } from '../_components/sentence-picker'

export default function Home() {
  return (
    // 본인 확인이 끝나야 개인 영역을 보여 줌
    <AuthGate>
      {/* 질문 리스트(SC-04) 본문은 그 이슈에서. 지금은 #103까지의 시험 화면을 껍데기(#104) 안에 둔다 */}
      <AppShell>
        <Page width="narrow" className="flex flex-col gap-8">
          {/* 로그인한 채 사람만 바뀌면 자동으로 알 수 없어서 직접 안내. [로그아웃]은 헤더에 있다 */}
          <p className="text-sm text-fg-mute">
            공용 PC라면 다 쓴 뒤 로그아웃하고 브라우저(게스트 창)를 닫아 주세요.
          </p>

          <header className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold">12. 팀에 기여한 경험을 말씀해 주세요.</h1>
            <p className="text-fg-3">남길 문장을 골라 보세요.</p>
          </header>

          {/* 가상 질문: 학생이 쓴 글과 구분되도록 회색 박스로 표시 */}
          <section className="rounded-lg bg-surface-muted px-4 py-3">
            <p className="text-sm text-fg-mute">가상 질문</p>
            <p className="mt-1">팀에서 어떤 역할을 직접 맡았나요?</p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-medium text-fg-mute">내가 쓴 문장</h2>
            <SentencePicker />
          </section>

          <PrivateMemo />
        </Page>
      </AppShell>
    </AuthGate>
  )
}

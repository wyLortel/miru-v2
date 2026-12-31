import { Page } from './app-shell'

// 아직 만들지 않은 메뉴 화면의 빈 자리(AC-5.1). 학생 글을 읽지도 보이지도 않는다.
export function ComingSoon({ title }: { title: string }) {
  return (
    <Page width="narrow">
      <h1 className="text-fs-24 font-bold text-fg">{title}</h1>
      <p className="mt-3 text-fs-15 text-fg-3">
        이 화면은 준비하고 있어요. 위 메뉴에서 다른 화면으로 갈 수 있어요.
      </p>
    </Page>
  )
}

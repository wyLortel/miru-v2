import { expect, fn, userEvent, within } from 'storybook/test'

import preview from '../.storybook/preview'

import { AppShellView, Page } from './app-shell'
import { IdleWarningView } from './idle-warning'

// OV-01 자동 로그아웃 경고 견본 — docs/spec/09-idle-logout.md. 시안 app.js ov01()·캡처 08-05와 나란히 본다.
// 실제 화면에서는 AuthGate가 13분에 띄우고, 뒤의 개인 화면에 inert를 건다(여기서는 가짜 본문).
function Behind() {
  return (
    <AppShellView onLogout={fn()}>
      <Page>
        <h1 className="text-fs-24 font-bold text-fg">12. 팀에 기여한 경험을 말씀해 주세요.</h1>
        <p className="mt-3 text-fs-15 text-fg-3">
          합성 견본 글: 축제에서 주점 운영을 맡아 재료 주문표를 새로 만들었어요.
        </p>
      </Page>
    </AppShellView>
  )
}

const meta = preview.meta({
  title: 'Overlays/OV-01 Idle warning',
  component: IdleWarningView,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/' } },
  },
  args: { open: true, remainingMs: 112_000, onContinue: fn() },
  render: (args) => (
    <>
      <Behind />
      <IdleWarningView {...args} />
    </>
  ),
})

export const Warning = meta.story({
  name: '[AC-2.1] 경고 창은 제목·설명·남은 시간·계속하기 하나다',
  play: async ({ args }) => {
    // 창은 body에 따로 그려진다(포털)
    const body = within(document.body)
    const dialog = await body.findByRole('alertdialog', { name: '2분 뒤 자동으로 로그아웃돼요' })
    const d = within(dialog)
    await expect(
      d.getByText(
        '13분 동안 활동이 없어서 화면의 글을 흐리게 가렸어요. 계속 쓰려면 아래 버튼을 눌러 주세요.',
      ),
    ).toBeVisible()
    // AC-2.5: 남은 시간은 글자로
    await expect(dialog).toHaveTextContent('남은 시간 1분 52초')
    const buttons = d.getAllByRole('button')
    await expect(buttons).toHaveLength(1)
    await expect(buttons[0]).toHaveAccessibleName('계속하기')
    await expect(buttons[0].getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
    // 창이 뜨면 [계속하기]에 포커스 — Enter 한 번으로 이어 쓴다
    await expect(buttons[0]).toHaveFocus()

    await userEvent.click(buttons[0])
    await expect(args.onContinue).toHaveBeenCalled()
  },
})

export const Blurred = meta.story({
  name: '[AC-2.2] 경고 뒤 화면은 흐리고 누를 수 없다',
  play: async () => {
    const body = within(document.body)
    await body.findByRole('alertdialog')
    const scrim = document.querySelector<HTMLElement>('[data-testid="idle-scrim"]')
    await expect(scrim).not.toBeNull()
    // 흐림이 걸려 있다(못 쓰는 브라우저는 흰 바탕으로 덮는다 — 컴포넌트 주석)
    await expect(getComputedStyle(scrim!).backdropFilter).toMatch(/blur/)
    // 화면 전체를 덮어 뒤를 누를 수 없다
    const r = scrim!.getBoundingClientRect()
    await expect(r.width).toBeGreaterThanOrEqual(window.innerWidth)
    await expect(r.height).toBeGreaterThanOrEqual(window.innerHeight)
    // 뒤의 본문은 보조 기술에서도 가려진다(Radix가 창 밖을 aria-hidden)
    await expect(body.queryByRole('heading', { name: /팀에 기여한 경험/ })).toBeNull()
  },
})

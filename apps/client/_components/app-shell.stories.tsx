import { expect, fn, userEvent, within } from 'storybook/test'

import preview from '../.storybook/preview'

import { AppShellView, GuestShell, Page } from './app-shell'
import { Steps } from './steps'

// 공통 껍데기 견본 — docs/spec/01-app-shell.md. 로그인 없이 모양을 보려고 그리기 부품(AppShellView)을 쓴다.
// harness:screen이 이 스토리(iframe)를 시안 sc04.html과 나란히 찍는다.

function Sample() {
  return (
    <Page>
      <div className="mb-5">
        <Steps current={2} />
      </div>
      <h1 className="text-fs-24 font-bold text-fg">본문 자리</h1>
      <p className="mt-3 text-fs-15 text-fg-3">
        본문은 넓은 쪽 1080px까지 펼쳐지고, 좁은 폭에서는 좌우 여백이 16px로 줄어요.
      </p>
    </Page>
  )
}

const meta = preview.meta({
  title: 'Shell/AppShell',
  component: AppShellView,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/' } },
  },
  args: { onLogout: fn(), children: <Sample /> },
})

export const LoggedIn = meta.story({})

export const GraphActive = meta.story({
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: '/graph' } } },
})

export const Guest = meta.story({
  render: () => (
    <GuestShell>
      <Sample />
    </GuestShell>
  ),
})

// AC-1.6·1.7: 좁은 폭의 메뉴 창 — Esc로 닫히고 포커스가 [메뉴 열기]로 돌아간다
export const MobileMenu = meta.story({
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const open = canvas.getByRole('button', { name: '메뉴 열기' })
    await userEvent.click(open)
    const dialog = await body.findByRole('dialog', { name: '메뉴' })
    await expect(
      within(dialog)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['자기분석', '모티베이션 그래프', '로드맵', '자기분석이란?', '1:1 문의', '내 계정'])
    await userEvent.keyboard('{Escape}')
    await expect(body.queryByRole('dialog')).toBeNull()
    await expect(open).toHaveFocus()
    // AC-1.3: [로그아웃]은 링크가 아니라 바로 로그아웃하는 버튼
    await userEvent.click(canvas.getByRole('button', { name: '로그아웃' }))
    await expect(args.onLogout).toHaveBeenCalledTimes(1)
  },
})

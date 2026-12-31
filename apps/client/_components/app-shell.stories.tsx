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
  name: '[AC-1.2] /graph에서는 모티베이션 그래프 하나만 지금 화면이다',
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: '/graph' } } },
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole('navigation', { name: '주 메뉴' })
    const current = nav.querySelectorAll('[aria-current="page"]')
    await expect(current).toHaveLength(1)
    await expect(current[0]).toHaveTextContent('모티베이션 그래프')
  },
})

export const Guest = meta.story({
  name: '[AC-1.4] 로그인 전 헤더에는 로고만 있다',
  render: () => (
    <GuestShell>
      <Sample />
    </GuestShell>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('navigation', { name: '주 메뉴' })).toBeNull()
    await expect(canvas.queryByRole('button', { name: '로그아웃' })).toBeNull()
    await expect(canvas.queryByRole('link', { name: /내 계정/ })).toBeNull()
    await expect(canvas.queryByRole('button', { name: '메뉴 열기' })).toBeNull()
  },
})

const mobile = { viewport: { value: 'mobile1', isRotated: false } }
async function openMenu(canvasElement: HTMLElement) {
  const open = within(canvasElement).getByRole('button', { name: '메뉴 열기' })
  await userEvent.click(open)
  const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
    name: '메뉴',
  })
  return { open, dialog }
}

export const MobileMenu = meta.story({
  name: '[AC-1.7] 메뉴 창은 첫 메뉴에 포커스를 두고, Esc로 닫으면 메뉴 열기로 돌아간다',
  globals: mobile,
  play: async ({ canvasElement }) => {
    const { open, dialog } = await openMenu(canvasElement)
    await expect(
      within(dialog)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['자기분석', '모티베이션 그래프', '로드맵', '자기분석이란?', '1:1 문의', '내 계정'])
    // 열자마자 Enter로 로그아웃되지 않게 — 첫 포커스는 첫 메뉴(시안 modal()의 첫 항목)
    await expect(within(dialog).getByRole('link', { name: '자기분석' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    await expect(within(canvasElement.ownerDocument.body).queryByRole('dialog')).toBeNull()
    await expect(open).toHaveFocus()
  },
})

export const MobileMenuLinkCloses = meta.story({
  name: '[AC-1.6] 메뉴 창의 메뉴를 누르면 창이 닫힌다',
  globals: mobile,
  play: async ({ canvasElement }) => {
    const { dialog } = await openMenu(canvasElement)
    // 지금 화면(/)과 같은 메뉴를 눌러도 창은 닫혀야 한다
    await userEvent.click(within(dialog).getByRole('link', { name: '자기분석' }))
    await expect(within(canvasElement.ownerDocument.body).queryByRole('dialog')).toBeNull()
  },
})

export const MobileMenuLogout = meta.story({
  name: '[AC-1.3] 메뉴 창에서 로그아웃을 누르면 창이 먼저 닫히고 로그아웃한다',
  globals: mobile,
  play: async ({ canvasElement, args }) => {
    const { dialog } = await openMenu(canvasElement)
    await userEvent.click(within(dialog).getByRole('button', { name: '로그아웃' }))
    // 창은 body에 따로 그려져 AuthGate의 가리기를 받지 않는다 → 로그아웃 전에 닫는다
    await expect(within(canvasElement.ownerDocument.body).queryByRole('dialog')).toBeNull()
    await expect(args.onLogout).toHaveBeenCalledTimes(1)
  },
})

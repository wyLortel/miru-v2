import { expect, fn, userEvent, within } from 'storybook/test'

import preview from '../.storybook/preview'

import { AccountView } from '../app/account/account-view'
import { ACCOUNT_CONSENT_HREF, ACCOUNT_DELETE_HREF } from '../lib/nav'
import { AppShellView } from './app-shell'

// SC-13 내 계정 견본 — docs/spec/12-account-screens.md. harness:screen이 이 스토리(iframe)를
// 시안 sc13.html과 나란히 찍는다. 실제 화면(/account)은 AuthGate 안에서 같은 부품을 그린다.
const meta = preview.meta({
  title: 'Screens/SC-13 Account',
  component: AccountView,
  // 헤더가 실제 화면처럼 켜지게 주소를 준다(스토리북 기본은 '/' → "자기분석"이 켜져 보인다)
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/account' } },
  },
  args: { onLogoutAll: fn() },
  render: (args) => (
    <AppShellView onLogout={fn()}>
      <AccountView {...args} />
    </AppShellView>
  ),
})

export const Default = meta.story({
  name: '[AC-12.1] 내 계정은 손글씨 제목 아래 동의 줄과 모든 기기 로그아웃 줄, 그 아래 탈퇴 입구를 보인다',
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    const title = c.getByRole('heading', { level: 1, name: '내 계정' })
    await expect(title).toHaveClass('hw-title')
    await expect(c.getByText('AI 이용 동의')).toBeVisible()
    await expect(
      c.getByText('가입할 때 동의했어요. 교수님(AI)이 내 말에 맞춰 물어봐요.'),
    ).toBeVisible()
    await expect(c.getByRole('link', { name: '무엇을 보내는지 보기' })).toHaveAttribute(
      'href',
      ACCOUNT_CONSENT_HREF,
    )
    await expect(c.getByRole('link', { name: '탈퇴와 전체 삭제' })).toHaveAttribute(
      'href',
      ACCOUNT_DELETE_HREF,
    )
    // AC-12.3: 버튼은 가드의 모든 기기 로그아웃을 부른다(가리기·요청은 auth-guard.test)
    await userEvent.click(c.getByRole('button', { name: '모든 기기에서 로그아웃' }))
    await expect(args.onLogoutAll).toHaveBeenCalledOnce()
  },
})

export const NoSwitch = meta.story({
  name: '[AC-12.2] 내 계정에는 동의 스위치가 없다',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.queryByRole('switch')).toBeNull()
    await expect(c.queryByRole('checkbox')).toBeNull()
    // 빨간(위험) 버튼도 없다 — 빨강은 SC-14의 버튼 하나뿐(09 화면 규칙 3)
    await expect(canvasElement.querySelector('[data-variant="destructive"]')).toBeNull()
  },
})

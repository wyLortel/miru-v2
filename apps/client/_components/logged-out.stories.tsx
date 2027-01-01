import { expect, within } from 'storybook/test'

import preview from '../.storybook/preview'

import { LoggedOutView } from '../app/logged-out/logged-out-view'
import { GuestShell } from './app-shell'

// SC-02 로그아웃 완료 견본 — docs/spec/08-login-logout-screens.md. harness:screen이 이 스토리(iframe)를
// 시안 sc02.html과 나란히 찍는다. 실제 화면(/logged-out)은 /me가 401일 때만 이 모양을 보인다(AC-4.1).
const meta = preview.meta({
  title: 'Screens/SC-02 Logged out',
  component: LoggedOutView,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: { state: null },
  render: (args) => (
    <GuestShell>
      <LoggedOutView {...args} />
    </GuestShell>
  ),
})

const PUBLIC_PC = '공용 PC라면 Google에서도 로그아웃하고 게스트 창을 닫아 주세요.'

// AC-3.5·3.6: 모든 상태의 공통 — 공용 PC 띠와 Google 로그아웃(새 창), 다시 로그인은 있거나 없거나
async function common(canvasElement: HTMLElement, relogin: boolean) {
  const c = within(canvasElement)
  await expect(c.getByText(PUBLIC_PC)).toBeVisible()
  await expect(c.getByText('MIRU에서 나가도 Google 로그인은 브라우저에 남아 있어요.')).toBeVisible()
  const out = c.getByRole('link', { name: 'Google에서 로그아웃' })
  await expect(out).toHaveAttribute('href', 'https://accounts.google.com/Logout')
  await expect(out).toHaveAttribute('target', '_blank')
  const again = c.queryByRole('link', { name: 'Google로 다시 로그인' })
  if (relogin) await expect(again).toHaveAttribute('href', '/api/v2/auth/google')
  else await expect(again).toBeNull()
  // AC-3.7: 로그인 전 헤더
  await expect(c.queryByRole('navigation', { name: '주 메뉴' })).toBeNull()
}

export const Direct = meta.story({
  name: '[AC-3.1] 직접 로그아웃은 가렸다고만 말하고 Google 로그아웃을 권한다',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { level: 1, name: '로그아웃했어요' })).toBeVisible()
    await expect(c.getByText('화면의 글과 입력 중이던 내용을 모두 가렸어요.')).toBeVisible()
    await common(canvasElement, true)
  },
})

export const Auto = meta.story({
  name: '[AC-3.2] 자동 로그아웃은 15분 문구와 가렸다는 줄이다',
  args: { state: 'auto' },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(
      c.getByRole('heading', { level: 1, name: '자동으로 로그아웃했어요' }),
    ).toBeVisible()
    await expect(c.getByText('15분 동안 활동이 없어 자동으로 로그아웃했어요.')).toBeVisible()
    await expect(c.getByText('화면의 글과 입력 중이던 내용은 모두 가렸어요.')).toBeVisible()
    await common(canvasElement, true)
  },
})

export const Expired = meta.story({
  name: '[AC-3.3] 세션 만료는 로그인이 끝났다는 문구다',
  args: { state: 'expired' },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { level: 1, name: '로그인이 끝났어요' })).toBeVisible()
    await expect(c.getByText('로그인이 끝나서 화면을 가렸어요.')).toBeVisible()
    await common(canvasElement, true)
  },
})

export const Withdrawn = meta.story({
  name: '[AC-3.4] 탈퇴 뒤에는 다시 로그인 버튼이 없다',
  args: { state: 'withdrawn' },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { level: 1, name: '탈퇴했어요' })).toBeVisible()
    await expect(c.getByText('모든 글과 계정을 지웠어요.')).toBeVisible()
    await common(canvasElement, false)
  },
})

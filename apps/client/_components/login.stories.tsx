import { useState } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import preview from '../.storybook/preview'

import { LoginView } from '../app/login/login-view'
import { GuestShell } from './app-shell'

// SC-01 로그인 견본 — docs/spec/08-login-logout-screens.md. harness:screen이 이 스토리(iframe)를
// 시안 sc01.html과 나란히 찍는다. 실제 화면(/login)은 ?error= 쿼리로 코드를 고른다.
const meta = preview.meta({
  title: 'Screens/SC-01 Login',
  component: LoginView,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: { code: null, busy: false, onStart: fn() },
  render: (args) => (
    <GuestShell>
      <LoginView {...args} />
    </GuestShell>
  ),
})

export const Default = meta.story({
  name: '[AC-1.1] 기본 모양은 그림·손글씨 제목·주 버튼 하나·공용 PC 안내다',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { level: 1 })).toHaveTextContent('MIRU와 자기분석 시작하기')
    // AC-1.3: 주 버튼 하나, Google 로그인으로 가는 링크, 44px 이상
    const start = c.getByRole('link', { name: 'Google로 시작하기' })
    await expect(start).toHaveAttribute('href', '/api/v2/auth/google')
    await expect(start.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
    await expect(c.queryAllByRole('button')).toHaveLength(0)
    // AC-1.2
    await expect(c.getByText('학교 PC라면 게스트 창에서 열어 주세요.')).toBeVisible()
    // 둘째 줄은 뺐다(스펙 08 "정한 것" 5)
    await expect(c.queryByText(/비밀번호는 만들지 않아요/)).toBeNull()
    // 그림은 장식
    await expect(canvasElement.querySelector('img')).toHaveAttribute('alt', '')
    await expect(c.queryByRole('alert')).toBeNull()
    // AC-1.4: 로그인 전 헤더 — 메뉴·로그아웃 없음
    await expect(c.queryByRole('navigation', { name: '주 메뉴' })).toBeNull()
  },
})

export const Failed = meta.story({
  name: '[AC-2.1] 취소·실패는 로그인하지 못했다는 빨간 띠다',
  args: { code: 'google_cancelled' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      '로그인하지 못했어요. 다시 시도해 주세요.',
    )
  },
})

export const GoogleDown = meta.story({
  name: '[AC-2.2] Google 응답 없음은 잠시 뒤 다시 오라는 빨간 띠다',
  args: { code: 'google_not_configured' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      '지금은 Google 로그인이 안 돼요. 잠시 뒤 다시 와 주세요.',
    )
  },
})

// 안내 창은 body에 따로 그려진다(포털) — docs/spec/30-not-invited-dialog.md
const findNotice = () =>
  within(document.body).findByRole('alertdialog', { name: '아직 테스트 참여자만 쓸 수 있어요.' })
const expectNoDialog = () =>
  waitFor(() => expect(within(document.body).queryByRole('alertdialog')).toBeNull())

export const NotInvited = meta.story({
  name: '[AC-1.1] 테스트 참여자가 아닌 계정이면 안내 창이 열린다',
  args: { code: 'not_invited' },
  play: async ({ canvasElement }) => {
    const dialog = await findNotice()
    const d = within(dialog)
    await expect(dialog).toHaveAccessibleDescription('참여하고 싶으면 만드는 사람에게 말해 주세요.')
    // AC-1.2·1.6: 주 버튼은 Google로 가는 링크, 둘 다 44px 이상
    const start = d.getByRole('link', { name: '다른 Google 계정으로 시작하기' })
    await expect(start).toHaveAttribute('href', '/api/v2/auth/google')
    const close = d.getByRole('button', { name: '닫기' })
    for (const el of [start, close]) {
      await expect(el.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
    }
    // AC-1.3: 포커스는 창 안, 뒤 화면은 보조 기술에서 가려진다
    await waitFor(() => expect(close).toHaveFocus())
    const c = within(canvasElement)
    await expect(c.queryByRole('link', { name: '다른 Google 계정으로 시작하기' })).toBeNull()
    // 띠 "대신" 창이다
    await expect(canvasElement.querySelector('[role="alert"]')).toBeNull()
  },
})

export const NotInvitedEsc = meta.story({
  name: '[AC-1.4] 안내 창은 Esc로 닫히고 포커스가 시작 버튼으로 돌아온다',
  args: { code: 'not_invited' },
  play: async ({ canvasElement, args }) => {
    await findNotice()
    await userEvent.keyboard('{Escape}')
    await expectNoDialog()
    const start = within(canvasElement).getByRole('link', { name: '다른 Google 계정으로 시작하기' })
    await waitFor(() => expect(start).toHaveFocus())
    await expect(args.onStart).not.toHaveBeenCalled()
  },
})

export const NotInvitedClose = meta.story({
  name: '[AC-1.4] 안내 창은 닫기 버튼으로도 닫히고 포커스가 시작 버튼으로 돌아온다',
  args: { code: 'not_invited' },
  play: async ({ canvasElement, args }) => {
    const dialog = await findNotice()
    await userEvent.click(within(dialog).getByRole('button', { name: '닫기' }))
    await expectNoDialog()
    const start = within(canvasElement).getByRole('link', { name: '다른 Google 계정으로 시작하기' })
    await waitFor(() => expect(start).toHaveFocus())
    await expect(args.onStart).not.toHaveBeenCalled()
  },
})

export const NotInvitedStart = meta.story({
  name: '[AC-1.2] 안내 창에서 다른 계정으로 시작하면 창이 닫히고 시작 버튼이 로딩이 된다',
  args: { code: 'not_invited' },
  // 실제 화면(LoginScreen)처럼 누르면 busy가 된다
  render: function Render(args) {
    const [busy, setBusy] = useState(false)
    const onStart = () => {
      args.onStart?.()
      setBusy(true)
    }
    return (
      <GuestShell>
        <LoginView code={args.code} busy={busy} onStart={onStart} />
      </GuestShell>
    )
  },
  play: async ({ canvasElement, args }) => {
    const dialog = await findNotice()
    const start = within(dialog).getByRole('link', { name: '다른 Google 계정으로 시작하기' })
    // 시험 화면이 Google 주소로 떠나지 않게 이동만 막는다
    // (그 앞에서 우리 코드가 이동을 막지 않았는지도 본다 — 막으면 로딩만 돌고 Google로 못 간다)
    let blockedByUs = true
    window.addEventListener(
      'click',
      (e) => {
        blockedByUs = e.defaultPrevented
        e.preventDefault()
      },
      { once: true },
    )
    await userEvent.click(start)
    await expect(args.onStart).toHaveBeenCalledTimes(1)
    await expect(blockedByUs).toBe(false)
    await expectNoDialog()
    const btn = within(canvasElement).getByRole('button', { name: '다른 Google 계정으로 시작하기' })
    await expect(btn).toHaveAttribute('aria-busy', 'true')
    await waitFor(() => expect(btn).toHaveFocus())
  },
})

export const OtherCodes = meta.story({
  name: '[AC-1.5] 다른 오류 코드는 창 없이 띠 그대로다',
  args: { code: 'signup_expired' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      '가입 확인 시간이 지났어요. 처음부터 다시 로그인해 주세요.',
    )
    await expect(within(document.body).queryByRole('alertdialog')).toBeNull()
  },
})

export const Busy = meta.story({
  name: '[AC-2.5] 로딩 중에는 버튼이 aria-busy이고 눌러도 아무 일 없다',
  args: { busy: true },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.queryByRole('link', { name: 'Google로 시작하기' })).toBeNull()
    const btn = c.getByRole('button', { name: 'Google로 시작하기' })
    await expect(btn).toHaveAttribute('aria-busy', 'true')
    await expect(btn).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(btn)
    await expect(args.onStart).not.toHaveBeenCalled()
    await expect(c.getByRole('status')).toHaveTextContent('Google로 이동하고 있어요…')
  },
})

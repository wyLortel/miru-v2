import { expect, fn, userEvent, within } from 'storybook/test'

import preview from '../.storybook/preview'

import { ConsentView, WITHDRAW_HREF } from '../app/consent/consent-view'
import { LoginView } from '../app/login/login-view'
import { SAVE_FAILED } from '../lib/consent'
import { AppShellView, GuestShell, Page } from './app-shell'

// SC-03 가입 동의 견본 — docs/spec/06-consent-screen.md. harness:screen이 이 스토리(iframe)를
// 시안 sc03.html(?state=renew)과 나란히 찍는다. 실제 화면(/consent)은 /me 답으로 모양을 고른다.

const meta = preview.meta({
  title: 'Screens/SC-03 Consent',
  component: ConsentView,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: { mode: 'signup', busy: false, error: null, onAgree: fn(), onLeave: fn() },
  render: (args) => (
    <GuestShell>
      <Page width="narrow">
        <ConsentView {...args} />
      </Page>
    </GuestShell>
  ),
})

export const Signup = meta.story({
  name: '[AC-1.5] 처음 가입 모양은 시안 문구와 버튼 둘을 보인다',
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(
      c.getByRole('heading', { level: 1, name: 'MIRU는 교수님(AI)과 이야기하는 서비스예요' }),
    ).toBeVisible()
    await expect(c.getByText('힘든 이야기가 나오면 도움받을 곳을 알려 드려요.')).toBeVisible()
    await expect(c.getByText(/우영 1명이에요/)).toBeVisible()
    await expect(
      c.getByText('동의하지 않으면 MIRU를 쓸 수 없어요. 계정도 만들지 않아요.'),
    ).toBeVisible()
    await expect(c.queryByText('동의 내용이 바뀌었어요.')).toBeNull()
    await expect(c.queryByRole('link', { name: '탈퇴하기' })).toBeNull()

    await userEvent.click(c.getByRole('button', { name: '동의하고 시작하기' }))
    await expect(args.onAgree).toHaveBeenCalledOnce()
    await userEvent.click(c.getByRole('button', { name: '동의하지 않고 나가기' }))
    await expect(args.onLeave).toHaveBeenCalledOnce()
  },
})

export const Renew = meta.story({
  name: '[AC-1.2] 새 판 모양은 안내와 버튼 셋, 탈퇴는 /account/delete 링크다',
  args: { mode: 'renew' },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('status')).toHaveTextContent('동의 내용이 바뀌었어요.')
    await expect(c.getByRole('button', { name: '동의하고 계속하기' })).toBeVisible()
    await expect(c.getByRole('button', { name: '로그아웃' })).toBeVisible()
    // AC-3.4
    await expect(c.getByRole('link', { name: '탈퇴하기' })).toHaveAttribute('href', WITHDRAW_HREF)
    // 스펙 06 "정한 것" 1 — 새 판 학생에게 "계정도 만들지 않아요"는 사실이 아니다
    await expect(c.getByText('동의하지 않으면 MIRU를 쓸 수 없어요.')).toBeVisible()
    await expect(c.queryByText(/계정도 만들지 않아요/)).toBeNull()
  },
})

export const Busy = meta.story({
  name: '[AC-2.5] 보내는 중에는 버튼이 aria-disabled다',
  args: { mode: 'renew', busy: true },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    for (const name of ['동의하고 계속하기', '로그아웃']) {
      const b = c.getByRole('button', { name })
      await expect(b).toHaveAttribute('aria-disabled', 'true')
      await userEvent.click(b)
    }
    await expect(args.onAgree).not.toHaveBeenCalled()
    await expect(args.onLeave).not.toHaveBeenCalled()
    await expect(c.getByRole('link', { name: '탈퇴하기' })).toHaveAttribute('aria-disabled', 'true')
  },
})

export const SaveFailed = meta.story({
  name: '[AC-2.4] 저장 실패는 그 자리에 안내를 보인다',
  args: { error: SAVE_FAILED.signup },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('alert')).toHaveTextContent(SAVE_FAILED.signup)
    await expect(c.getByRole('button', { name: '동의하고 시작하기' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    )
  },
})

export const SignupExpired = meta.story({
  name: '[AC-4.2] 로그인 화면은 signup_expired에 다시 로그인하라고 안내한다',
  // 로그인 화면 보기 부품이 바뀌어(#113) 쿼리 대신 코드를 바로 넘긴다
  render: () => <LoginView code="signup_expired" busy={false} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      '가입 확인 시간이 지났어요. 처음부터 다시 로그인해 주세요.',
    )
  },
})

// 내 계정의 [무엇을 보내는지 보기](시안 sc03 `view`) — docs/spec/12-account-screens.md. 로그인한 껍데기 안
export const ReadOnly = meta.story({
  name: '[AC-12.4] 동의서 보기는 같은 본문에 돌아가기 버튼 하나뿐이다',
  args: { mode: 'view' },
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: '/account/consent' } } },
  render: (args) => (
    <AppShellView onLogout={fn()}>
      <Page width="narrow">
        <ConsentView {...args} />
      </Page>
    </AppShellView>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('가입할 때 동의한 내용이에요')).toBeVisible()
    await expect(
      c.getByRole('heading', { level: 1, name: 'MIRU는 교수님(AI)과 이야기하는 서비스예요' }),
    ).toBeVisible()
    await expect(c.getByText(/우영 1명이에요/)).toBeVisible()
    await expect(c.getByRole('link', { name: '내 계정으로 돌아가기' })).toHaveAttribute(
      'href',
      '/account',
    )
    await expect(c.queryByText(/동의하지 않으면 MIRU를 쓸 수 없어요/)).toBeNull()
  },
})

export const ReadOnlyNoWrite = meta.story({
  name: '[AC-12.5] 동의서 보기에는 동의·거절 버튼이 없다',
  args: { mode: 'view' },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    // 본문 안에는 누를 버튼이 없다 — 쓰기 요청을 보낼 길이 없다(링크 하나뿐)
    const section = c.getByRole('region', { name: 'MIRU는 교수님(AI)과 이야기하는 서비스예요' })
    await expect(within(section).queryAllByRole('button')).toHaveLength(0)
    await expect(within(section).getAllByRole('link')).toHaveLength(1)
    await expect(args.onAgree).not.toHaveBeenCalled()
    await expect(args.onLeave).not.toHaveBeenCalled()
  },
})

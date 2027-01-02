import { useState } from 'react'
import { expect, fn, userEvent, within } from 'storybook/test'

import preview from '../.storybook/preview'

import { DeleteView } from '../app/account/delete/delete-view'
import { WITHDRAW_FAILED } from '../lib/account'
import { ACCOUNT_HREF } from '../lib/nav'
import { AppShellView } from './app-shell'

// SC-14 탈퇴 확인 견본 — docs/spec/12-account-screens.md. harness:screen이 이 스토리(iframe)를
// 시안 sc14.html(?state=typed)과 나란히 찍는다. 입력은 스토리 안에서 실제로 쳐 본다.
function Stateful(props: {
  initial: string
  busy: boolean
  error: string | null
  onWithdraw: () => void
}) {
  const [text, setText] = useState(props.initial)
  return (
    <DeleteView
      text={text}
      onText={setText}
      busy={props.busy}
      error={props.error}
      onWithdraw={props.onWithdraw}
    />
  )
}

const meta = preview.meta({
  title: 'Screens/SC-14 Withdraw',
  component: Stateful,
  // 헤더가 실제 화면처럼 켜지게 주소를 준다(스토리북 기본은 '/' → "자기분석"이 켜져 보인다)
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/account/delete' } },
  },
  args: { initial: '', busy: false, error: null, onWithdraw: fn() },
  render: (args) => (
    <AppShellView onLogout={fn()}>
      <Stateful {...args} />
    </AppShellView>
  ),
})

const BUTTON = '탈퇴하고 모두 지우기'

export const Default = meta.story({
  name: '[AC-12.7] 탈퇴 확인은 지우는 것과 세 시계를 보인다',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { level: 1, name: '탈퇴하면 모두 지워요' })).toBeVisible()
    for (const t of [
      '모든 문항의 내 답변',
      '칸에 담긴 말, 이어 하던 대화',
      '면접 연습 대화, 모티베이션 그래프(점·장면·공통점), AI 이용 동의 기록',
      '로그인 기록과 계정',
    ]) {
      await expect(c.getByText(t)).toBeVisible()
    }
    await expect(c.getByText('되돌릴 수 없어요.')).toBeVisible()
    await expect(c.getByText(/MIRU에서는 바로 지워요\./)).toHaveTextContent(
      'MIRU에서는 바로 지워요. 지운 글도 복구용 DB 기록에 7일(유료 요금제면 30일), AI에 보낸 글은 AI 회사의 감시 기록에 보낸 때부터 보통 최대 30일 남을 수 있어요. 법이나 안전 때문에 더 오래 남는 예외가 있어요.',
    )
    // 약속 화면: 손글씨 제목 없음(키트 4-1)
    await expect(canvasElement.querySelector('.hw-title')).toBeNull()
  },
})

export const Typing = meta.story({
  name: '[AC-12.8] "탈퇴"를 정확히 쓰기 전에는 버튼이 꺼져 있고 눌러도 보내지 않는다',
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    const button = c.getByRole('button', { name: BUTTON })
    const input = c.getByLabelText(/확인하려면/)
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(button)

    await userEvent.type(input, '탈퇴하기')
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(button)
    await expect(args.onWithdraw).not.toHaveBeenCalled()

    await userEvent.clear(input)
    await userEvent.type(input, '탈퇴')
    await expect(button).toHaveAttribute('aria-disabled', 'false')
    await userEvent.click(button)
    await expect(args.onWithdraw).toHaveBeenCalledOnce()
    // 빨간 버튼은 이것 하나(09 화면 규칙 3)
    await expect(canvasElement.querySelectorAll('[data-variant="destructive"]')).toHaveLength(1)
  },
})

export const Sending = meta.story({
  name: '[AC-12.9] 보내는 동안 다시 눌러도 한 번만 보낸다',
  args: { initial: '탈퇴', busy: true },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    const button = c.getByRole('button', { name: BUTTON })
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(button)
    await userEvent.keyboard('{Enter}')
    await expect(args.onWithdraw).not.toHaveBeenCalled()
  },
})

export const Failed = meta.story({
  name: '[AC-12.12] 그 밖의 실패면 머물고 오류 띠를 보인다',
  args: { initial: '탈퇴', error: WITHDRAW_FAILED },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('alert')).toHaveTextContent(WITHDRAW_FAILED)
    // 입력칸 글은 그대로, 다시 누를 수 있다
    await expect(c.getByLabelText(/확인하려면/)).toHaveValue('탈퇴')
    await expect(c.getByRole('button', { name: BUTTON })).toHaveAttribute('aria-disabled', 'false')
  },
})

export const Cancel = meta.story({
  name: '[AC-12.13] 취소와 내 계정으로는 /account로 간다',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('link', { name: '취소' })).toHaveAttribute('href', ACCOUNT_HREF)
    await expect(c.getByRole('link', { name: '내 계정으로' })).toHaveAttribute('href', ACCOUNT_HREF)
  },
})

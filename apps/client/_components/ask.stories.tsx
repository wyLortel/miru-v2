import { expect, fn, within } from 'storybook/test'

import { AskView } from '@/app/ask/ask-view'

import preview from '../.storybook/preview'

import { AppShellView } from './app-shell'

// SC-16 — docs/spec/15-about-ask.md. Default = 지금 모양(받는 곳 아직 없음), WithEmail = 정한 뒤 모양.
const meta = preview.meta({
  title: 'Screens/SC-16 1:1 문의',
  component: AskView,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/ask' } },
  },
  args: { email: null },
  render: (args) => (
    <AppShellView onLogout={fn()}>
      <AskView {...args} />
    </AppShellView>
  ),
})

export const Default = meta.story({
  name: '[AC-15.15] 받는 곳이 없으면 그렇다고 말하고 메일 쓰기는 꺼져 있다',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('아직 정하지 않았어요')).toBeInTheDocument()
    await expect(c.getByRole('button', { name: '메일 쓰기' })).toBeDisabled()
    await expect(canvasElement.querySelector('a[href^="mailto:"]')).toBeNull()
  },
})

export const WithEmail = meta.story({
  name: '[AC-15.13] 받는 곳이 있으면 그곳만 담은 메일 링크이고, 입력 칸은 없다',
  args: { email: 'help@example.test' },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('link', { name: '메일 쓰기' })).toHaveAttribute(
      'href',
      'mailto:help@example.test',
    )
    await expect(canvasElement.querySelectorAll('input, textarea, form')).toHaveLength(0)
  },
})

export const Notice = meta.story({
  name: '[AC-15.12] 글을 붙이지 말 것과 요청 번호만 적을 것을 안내한다',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText(/내 답변이나 대화 글은 메일에 붙이지 말아/)).toBeInTheDocument()
    await expect(c.getByText('요청 번호')).toBeInTheDocument()
  },
})

export const NoConsentSwitch = meta.story({
  name: '[AC-15.14] 동의를 켜고 끌 수 있다고 말하지 않는다',
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent).not.toMatch(/동의 켜고|끄기/)
    await expect(within(canvasElement).getAllByRole('link', { name: '내 계정' })).toHaveLength(2)
  },
})

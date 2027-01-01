import { expect, within } from 'storybook/test'

import preview from '../.storybook/preview'

import { LoginError } from '../app/login/login-error'

// 로그인 화면 오류 안내 견본 — 서버가 /login?error=코드로 보낸다
const meta = preview.meta({
  title: 'Screens/SC-01 Login error',
  component: LoginError,
  parameters: { nextjs: { appDirectory: true } },
})

export const NotInvited = meta.story({
  name: '[AC-4.1] 허용 목록에 없는 계정에 테스트 참여자 안내를 보인다',
  parameters: {
    nextjs: { appDirectory: true, navigation: { query: { error: 'not_invited' } } },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      '아직 테스트 참여자만 쓸 수 있어요. 참여하고 싶으면 만드는 사람에게 말해 주세요.',
    )
  },
})

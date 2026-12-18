import preview from '../../.storybook/preview'

import { Button } from './button'

const meta = preview.meta({
  title: 'UI/Button',
  component: Button,
  args: { children: '여기까지 정리하기' },
})

export const Default = meta.story({})

export const Outline = meta.story({
  args: { variant: 'outline', children: '대화로 돌아가기' },
})

export const Destructive = meta.story({
  args: { variant: 'destructive', size: 'sm', children: '빼기' },
})

export const Disabled = meta.story({
  args: { disabled: true },
})

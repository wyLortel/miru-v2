'use client'

import { Check, Eye, EyeOff } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import type { Hidden } from '@/lib/talk-tab'

// 대화 가리기 — docs/spec/45-hide-talk.md, D-078. 옆 사람이 화면을 읽지 못하게 한다

export const hides = (hidden: Hidden | null, who: 'me' | 'ai') => hidden === 'all' || hidden === who

// 흐림만으로는 글자 모양이 비칠 수 있어 덮개를 얹는다. inert라 읽기·고르기·초점·찾기에서도 빠진다(AC-45.7).
// 전환 움직임은 일부러 없다 — 흐려지는 동안 글이 읽힌다
export function Cover({
  on,
  inline = false,
  className,
  children,
}: {
  on: boolean
  inline?: boolean // 문장 가운데의 낱말
  className?: string
  children: ReactNode
}) {
  if (!on) return children
  const Tag = inline ? 'span' : 'div'
  return (
    <Tag
      className={cn(
        'relative min-w-20 overflow-hidden rounded-md',
        inline && 'inline-block max-w-full align-bottom',
        className,
      )}
    >
      <Tag aria-hidden="true" inert className={cn('blur-md select-none', inline && 'block')}>
        {children}
      </Tag>
      <span
        aria-hidden="true"
        className="absolute inset-0 grid place-items-center bg-(--c-gray-100)/85 text-fs-13 font-medium whitespace-nowrap text-fg-2"
      >
        가렸어요
      </span>
      <span className="sr-only">가린 말</span>
    </Tag>
  )
}

const CHOICES: { value: Hidden; label: string; note?: string }[] = [
  // AI가 따옴표 없이 풀어 쓴 이야기는 가려낼 수 없다(2027-01-02 우영)
  { value: 'me', label: '내 말', note: '교수님 말에는 내 이야기가 남을 수 있어요.' },
  { value: 'ai', label: 'AI 말' },
  { value: 'all', label: '전부' },
]
const item =
  'flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-fs-14 font-semibold outline-none data-highlighted:bg-primary-50 data-highlighted:text-primary-700'

export function HideMenu({
  hidden,
  onHide,
  container,
}: {
  hidden: Hidden | null
  onHide: (hidden: Hidden | null) => void
  container: HTMLElement | null // 로그인 가드가 가리는 곳 안(AC-37.15)
}) {
  const name = hidden ? '대화 펼치기' : '대화 가리기'
  const Icon = hidden ? EyeOff : Eye
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={name}
          title={name}
          className={cn('size-11', hidden && 'bg-primary-50 text-primary-700')}
        >
          <Icon aria-hidden="true" className="size-5" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal container={container}>
        <DropdownMenu.Content
          align="end"
          collisionPadding={8}
          className="z-60 w-65 max-w-[calc(100vw-var(--sp-4))] rounded-banner border border-line bg-popover p-1 shadow-modal"
        >
          {hidden && (
            <>
              <DropdownMenu.Item onSelect={() => onHide(null)} className={item}>
                <Eye aria-hidden="true" className="size-4 flex-none" />
                다시 보기
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="my-1 h-px bg-line" />
            </>
          )}
          <DropdownMenu.Label className="px-3 py-2 text-fs-13 text-fg-3">
            무엇을 가릴까요?
          </DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={hidden ?? ''}
            onValueChange={(value) => onHide(value as Hidden)}
          >
            {CHOICES.map(({ value, label, note }) => (
              <DropdownMenu.RadioItem key={value} value={value} className={item}>
                <span className="size-4 flex-none">
                  <DropdownMenu.ItemIndicator>
                    <Check aria-hidden="true" className="size-4" />
                  </DropdownMenu.ItemIndicator>
                </span>
                <span>
                  {label}
                  {note && <span className="block text-fs-13 font-normal text-fg-3">{note}</span>}
                </span>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'

import { cn } from '@/lib/cn'
import { blockWhenAriaDisabled } from '@/lib/aria-disabled'

// 키트 4절 버튼. 포커스 모양은 globals.css의 전역 :focus-visible(3px 파랑 실선 + 2px 띄움) 하나로 통일한다.
// 줄바꿈 허용 + 최소 높이(키트 2절 낱말 끊기, D-039 310px) — 긴 동사형 버튼도 좁은 칸에서 가로로 넘치지 않게.
const buttonVariants = cva(
  "group/button inline-flex max-w-full shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-center font-semibold whitespace-normal transition-colors duration-(--dur-1) select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:border-disabled-bg disabled:bg-disabled-bg disabled:text-disabled-fg aria-disabled:cursor-not-allowed aria-disabled:border-disabled-bg aria-disabled:bg-disabled-bg aria-disabled:text-disabled-fg aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      // 주(파랑, 화면에 하나) · 보조(흰+테두리) · 옅은 파랑 · 글자 · 위험(탈퇴 하나에만) · 도움 칩(D-001)
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary-700 active:bg-primary-800',
        outline:
          'border-line-strong bg-background text-fg hover:border-disabled-fg hover:bg-muted aria-expanded:bg-muted',
        secondary:
          'border-primary-100 bg-secondary text-secondary-foreground hover:bg-primary-100 aria-expanded:bg-primary-100',
        ghost: 'text-fg-2 hover:bg-muted aria-expanded:bg-muted',
        destructive: 'bg-danger text-primary-foreground hover:bg-danger-ink',
        link: 'text-primary-700 underline-offset-4 hover:bg-primary-50 hover:underline',
        chip: 'rounded-full border-line-strong bg-background font-medium text-fg-2 hover:border-disabled-fg hover:bg-muted disabled:bg-muted aria-disabled:bg-muted',
      },
      // 키트 3절: PC 40 · 작은 32 · 큰 48(모서리 12) · 칩 36, 모바일(768 미만)은 모두 터치 44 이상
      // 글자: PC 14(작은 13·큰 15), 모바일 15(작은 14) — app.css .btn
      size: {
        default:
          'min-h-10 gap-1.5 px-4 text-fs-14 max-md:min-h-11 max-md:text-fs-15 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3',
        xs: "min-h-8 gap-1 px-2 text-fs-13 max-md:min-h-11 max-md:text-fs-14 [&_svg:not([class*='size-'])]:size-3",
        sm: "min-h-8 gap-1 px-2.5 text-fs-13 max-md:min-h-11 max-md:text-fs-14 [&_svg:not([class*='size-'])]:size-3.5",
        lg: 'min-h-12 gap-1.5 rounded-banner px-5.5 text-fs-15',
        chip: 'min-h-9 gap-1 px-3.5 text-fs-14 max-md:min-h-11',
        icon: 'size-10 max-md:size-11',
        'icon-xs': "size-8 max-md:size-11 [&_svg:not([class*='size-'])]:size-3",
        'icon-sm': 'size-8 max-md:size-11',
        'icon-lg': 'size-12',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  onClick,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : 'button'

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      // aria-disabled는 포커스를 남기면서(키트 4절) 키보드 Enter·Space 클릭까지 막는다 — 생각 중 두 번 보내기 방지
      onClick={blockWhenAriaDisabled(props['aria-disabled'], onClick)}
      {...props}
    />
  )
}

export { Button, buttonVariants }

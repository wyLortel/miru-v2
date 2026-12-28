import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from 'cn'
import { Slot } from 'radix-ui'

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-fs-14 font-semibold whitespace-nowrap transition-colors duration-(--dur-1) select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:bg-muted disabled:text-fg-mute disabled:border-transparent aria-disabled:pointer-events-none aria-disabled:bg-muted aria-disabled:text-fg-mute aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      // 키트 4절 버튼 변형: 주(파랑, 화면에 하나) · 보조(흰+테두리) · 옅은 파랑 · 글자 · 위험(탈퇴 하나에만)
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary-700 active:bg-primary-800',
        outline:
          'border-line-strong bg-background text-fg hover:border-fg-mute hover:bg-muted aria-expanded:bg-muted',
        secondary:
          'border-primary-100 bg-secondary text-secondary-foreground hover:bg-primary-100 aria-expanded:bg-primary-100',
        ghost: 'text-fg-2 hover:bg-muted aria-expanded:bg-muted',
        destructive: 'bg-danger text-primary-foreground hover:bg-danger/90',
        link: 'text-primary-700 underline-offset-4 hover:bg-primary-50 hover:underline',
      },
      // 키트 3절: PC 40 · 작은 32 · 큰 48, 모바일(768 미만)은 모두 터치 44 이상
      size: {
        default:
          'h-10 gap-1.5 px-4 max-md:min-h-11 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3',
        xs: "h-8 gap-1 px-2 text-fs-13 max-md:min-h-11 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1 px-2.5 text-fs-13 max-md:min-h-11 [&_svg:not([class*='size-'])]:size-3.5",
        lg: 'h-12 gap-1.5 rounded-banner px-5.5 text-fs-15 max-md:min-h-12',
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
      {...props}
    />
  )
}

export { Button, buttonVariants }

import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

// 메뉴 첫 화면의 움직이지 않는 손그림 — 시안 app.js mk.c·mk.cs·wave·check, hand.css(D-068). 모두 장식이라 aria-hidden.
const pen = 'fill-none stroke-primary-600 [stroke-linecap:round] [stroke-linejoin:round]'

const CIRCLE = [
  'M30 11 C 82 1, 168 5, 191 24 C 207 40, 184 60, 128 64 C 78 68, 20 61, 9 43 C 0 27, 22 11, 66 7 C 98 4, 126 6, 142 9',
  'M152 6 C 182 12, 202 30, 189 47 C 176 63, 118 70, 68 64 C 28 59, 3 47, 8 31 C 13 17, 42 7, 92 5',
]
const STAR =
  'M12 2.8 L13.9 9.4 L21 9.6 L15.3 13.7 L17.6 20.6 L12 16.4 L6.3 20.7 L8.6 13.8 L3 9.5 L10.1 9.3 Z'

// stars: 메뉴 첫 화면 제목에만(키트 4-1)
export function HandCircle({
  children,
  stars = false,
  className,
}: {
  children: ReactNode
  stars?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'relative z-0 inline-block whitespace-nowrap',
        stars && 'mr-[0.55em] ml-[0.14em]',
        className,
      )}
    >
      {children}
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 200 70"
        preserveAspectRatio="none"
        className={cn(
          'pointer-events-none absolute -z-10 max-w-none overflow-visible',
          pen,
          stars
            ? '-top-[10%] -left-[12%] h-[124%] w-[126%] [stroke-width:2.4]'
            : '-top-[18%] -left-[11%] h-[138%] w-[124%] [stroke-width:1.4]',
        )}
      >
        {CIRCLE.map((d) => (
          <path key={d} vectorEffect="non-scaling-stroke" d={d} />
        ))}
      </svg>
      {stars &&
        [
          '-right-[0.46em] -top-[0.04em] size-[0.3em]',
          '-right-[0.62em] top-[0.34em] size-[0.2em]',
        ].map((at) => (
          <svg
            key={at}
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 24 24"
            className={cn(
              'pointer-events-none absolute max-w-none overflow-visible [stroke-width:1.6]',
              pen,
              at,
            )}
          >
            <path vectorEffect="non-scaling-stroke" d={STAR} />
          </svg>
        ))}
    </span>
  )
}

export function HandWave({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={cn('block h-3 w-full opacity-55', pen, className)}
    >
      <pattern id="hand-wave" width="96" height="12" patternUnits="userSpaceOnUse">
        <path
          strokeWidth="1.4"
          d="M0 6 C 10 0.5, 17 1, 25 6 S 40 11.5, 49 6 C 58 1.5, 65 1, 73 6 S 88 10.5, 96 6"
        />
      </pattern>
      <rect width="100%" height="12" fill="url(#hand-wave)" stroke="none" />
    </svg>
  )
}

export function HandArrow({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 40 30"
      className={cn('h-7.5 w-10 flex-none [stroke-width:2]', pen, className)}
    >
      <path d="M4 4 C 16 4, 26 10, 28 24" />
      <path d="M21 19 L28 25 L33 17" />
    </svg>
  )
}

export function HandCheck({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className={cn('size-6 flex-none [stroke-width:2]', pen, className)}
    >
      <path d="M12.6 3.1C7.4 2.8 3.2 6.6 3.1 11.7c-.1 4.9 3.8 8.9 8.8 9.1 4.9.2 9-3.7 9.1-8.6.1-2.7-1-5-2.9-6.6" />
      <path d="M7.8 12.3l3 3.1 6.4-7.1" />
    </svg>
  )
}

// 집중 화면(SC-06~12) 문항 제목 밑의 짧은 한 획 — 시안 hand.css .q-head h1::after(D-068-4)
export function HandStroke({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 64 10"
      className={cn('block h-2.5 w-16 [stroke-width:2.4]', pen, className)}
    >
      <path d="M2 6 C 14 2, 26 2, 38 5 S 56 8, 62 4" />
    </svg>
  )
}

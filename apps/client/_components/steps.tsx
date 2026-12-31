import { Fragment } from 'react'

import { cn } from '@/lib/cn'
import { stepStates } from '@/lib/nav'

// 단계 표시 — docs/spec/01-app-shell.md AC-4.x, 시안 app.js steps() · app.css .steps
// 768 미만에서는 지금 단계 이름만 글자로 보인다(AC-4.3). 다른 단계 이름은 화면 읽기 프로그램에는 남긴다.
export function Steps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol
      aria-label="단계"
      className="flex items-center gap-2 text-fs-14 max-md:gap-1 max-md:text-fs-13"
    >
      {stepStates(current).map((s, i) => (
        <Fragment key={s.n}>
          {i > 0 && (
            <li aria-hidden="true" className="h-px w-7 bg-line-strong max-md:w-2.5 max-xs:hidden" />
          )}
          <li
            aria-current={s.state === 'current' ? 'step' : undefined}
            className={cn(
              'flex items-center gap-1.5 whitespace-nowrap text-fg-mute',
              s.state === 'current' && 'font-bold text-fg',
            )}
          >
            <b
              className={cn(
                'grid size-5.5 place-items-center rounded-full text-fs-12',
                s.state === 'current' && 'bg-primary-600 text-primary-foreground',
                s.state === 'done' && 'bg-primary-50 text-primary-700',
                s.state === 'todo' && 'bg-(--c-gray-100) text-fg-3',
              )}
            >
              {s.state === 'done' ? (
                <>
                  <span aria-hidden="true">✓</span>
                  <span className="sr-only">{s.n} 지난 단계</span>
                </>
              ) : (
                s.n
              )}
            </b>
            <span className={cn(s.state !== 'current' && 'max-md:sr-only')}>{s.label}</span>
          </li>
        </Fragment>
      ))}
    </ol>
  )
}

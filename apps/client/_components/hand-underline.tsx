import type { ReactNode } from 'react'

// 손그림 겹밑줄 — 시안 app.js mk.u · hand.css .mk-u. 모음·설정 화면 제목에서 낱말 하나에만 쓴다(키트 4-1).
// 그림은 장식이라 읽는 도구에는 글자만 간다(aria-hidden). 선 굵기는 글자 크기와 상관없이 같게(non-scaling-stroke)
export function HandUnderline({ children }: { children: ReactNode }) {
  return (
    <span className="relative z-0 inline-block whitespace-nowrap">
      {children}
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 200 20"
        preserveAspectRatio="none"
        className="pointer-events-none absolute -bottom-[0.02em] -left-[4%] -z-10 h-[0.28em] w-[108%] max-w-none overflow-visible fill-none stroke-primary-600 [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2.6]"
      >
        <path
          vectorEffect="non-scaling-stroke"
          d="M3 6 C 50 2, 110 1.5, 150 4 C 172 5, 188 6, 197 3"
        />
        <path
          vectorEffect="non-scaling-stroke"
          d="M14 15 C 62 11, 120 12, 160 13 C 176 13, 186 14, 193 11.5"
        />
      </svg>
    </span>
  )
}

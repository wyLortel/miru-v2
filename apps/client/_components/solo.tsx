import type { ReactNode } from 'react'

// 한가운데 좁은 1열 — 시안 app.css .page.center + .solo(로그인·로그아웃 완료). 폭 440, 가운데 맞춤.
// 세로: 헤더·푸터를 뺀 높이의 가운데(시안 min-height: 100vh - 헤더 - 140px)
export function Solo({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[calc(100vh-var(--hd-h)-8.75rem)] flex-col items-center justify-center px-6 py-10 text-center max-md:min-h-[calc(100vh-var(--hd-h-m)-8.75rem)] max-md:px-4">
      <div className="mx-auto w-full max-w-110">{children}</div>
    </div>
  )
}

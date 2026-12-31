import type { Metadata } from 'next'
import './globals.css'
import { Providers } from './providers'

export const metadata: Metadata = {
  title: 'MIRU',
  description: '교수님과 이야기하듯, 내 말로 만드는 면접 답변',
}

// 글꼴: 시스템 글꼴만(키트 2절 — 웹폰트 내려받기 없음). 손글씨 제목 글꼴은 globals.css의 @font-face 하나.
export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}

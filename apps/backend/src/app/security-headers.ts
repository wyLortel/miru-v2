import { createMiddleware } from 'hono/factory'
import type { AppEnv } from './app-env'

// 모든 응답(오류·404·리디렉트 포함)에 붙는다(5-1 4번)
// next() 뒤에 붙이므로 onError·notFound가 만든 응답도 빠지지 않는다
const HEADERS = {
  'Cache-Control': 'no-store', // 공용 PC 뒤로 가기·캐시로 남의 글이 보이지 않게
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'x-vercel-enable-rewrite-caching': '0', // Vercel rewrite가 응답을 CDN에 담지 않게
}

export const securityHeaders = createMiddleware<AppEnv>(async (c, next) => {
  await next()
  for (const [name, value] of Object.entries(HEADERS)) c.res.headers.set(name, value)
})

import type { NextConfig } from 'next'

// D-070-2 · IF-07: 배포용 화면은 서버 코드 없는 정적 파일(out/)뿐이다.
// 학생 글을 다루는 코드는 Workers 한 곳 — Vercel에는 우리 서버 코드가 0줄이어야 한다.
const isDev = process.env.NODE_ENV === 'development'

const nextConfig: NextConfig = {
  // 정적 내보내기에서는 rewrites가 돌지 않고, 켜 둔 채 rewrites를 쓰면 next dev도 멈춘다(Next 16 static-exports 문서).
  // 그래서 개발 서버에서만 끄고, next build는 언제나 정적 내보내기 → 서버 기능을 쓰면 CI 빌드가 실패한다.
  output: isDev ? undefined : 'export',
  // cacheComponents·partialPrefetching은 정적 내보내기에서 아직 지원되지 않는다(같은 문서) → 쓰지 않는다.
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },

  // 개발 중에만: /api/v2 요청을 로컬 Workers(BACKEND_URL)로 넘긴다.
  // 배포 주소의 /api/v2는 apps/client/vercel.json의 rewrites가 넘긴다(IF-07).
  ...(isDev && {
    async rewrites() {
      const backendUrl = process.env.BACKEND_URL
      if (!backendUrl) throw new Error('BACKEND_URL is required (apps/client/.env.local)')
      return [{ source: '/api/v2/:path*', destination: `${backendUrl}/api/v2/:path*` }]
    },
  }),
}

export default nextConfig

import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },

  //특정 url로 들어오는 요청을 다른 url에 전달하는 기능 외부서버로의 요청전달도 지원
  async rewrites() {
    //일단 개발 환경만 이규칙 적용 아니면 적용안함
    if (process.env.NODE_ENV !== 'development') {
      return []
    }
    const backendUrl = process.env.BACKEND_URL

    if (!backendUrl) {
      throw new Error('BACKEND_URL is required')
    }
    return [
      {
        //어떤 요청을 받을것인가 : 소스
        source: '/api/v2/:path*',
        //그 요청을 어디로 전달한것인가 path는 가변 경로
        destination: `${backendUrl}/api/v2/:path*`,
      },
    ]
  },
}

export default nextConfig

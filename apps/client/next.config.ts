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
    const backendUrl = process.env.BACKEND_URL

    ////BACKEND_URL이 있으면 /api/v2 요청을 백엔드로 전달
    if (!backendUrl) {
      //개발할 때는 반드시 필요, 배포 빌드(CI 등)에서는 없으면 전달 안 함
      if (process.env.NODE_ENV === 'development') {
        throw new Error('BACKEND_URL is required')
      }
      return []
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

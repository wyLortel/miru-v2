import type { D1Migration } from 'cloudflare:test'
//TypeScript에게 새로운 환경 바인딩이 존재한다는 사실을 알려주는 코드
//env의 인터페이스를 확장하는것

declare global {
  namespace Cloudflare {
    interface Env {
      TEST_MIGRATIONS: D1Migration[]
    }
  }
}

// 기존 Cloudflare.Env
// 타입DB: D1Database

// APP_ENV: string

// AI_MODE: string

// 인터페이스 선언 병합
// DB: D1Database

// APP_ENV: string

// AI_MODE: string
// TEST_MIGRATIONS: D1Migration[]

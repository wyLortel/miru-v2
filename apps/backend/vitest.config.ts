import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [
    cloudflareTest(async () => {
      // Node에서 drizzle/ 폴더의 SQL을 읽어 옴
      const migrations = await readD1Migrations('./drizzle')
      return {
        main: './src/index.ts',
        remoteBindings: false,
        miniflare: {
          compatibilityDate: '2026-12-16',
          bindings: {
            APP_ENV: 'test',
            AI_MODE: 'mock',
            TEST_MIGRATIONS: migrations, // 테스트 쪽으로 전달
            GOOGLE_CLIENT_ID: 'test-client-id',
            GOOGLE_CLIENT_SECRET: 'test-client-secret',
            // 시험 전용 가짜 값(32자 이상이어야 서명이 켜짐). 무작위처럼 보이면 비밀값 검사가 오인한다
            SIGNUP_COOKIE_SECRET: 'test'.repeat(8),
            // 시험 전용 학생 글 열쇠(32바이트). 시험은 대개 실행 중에 새 열쇠를 만든다(test/text-crypto.test.ts)
            TEXT_KEY_V1: btoa('test'.repeat(8)),
            GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/v2/auth/google/callback',
            ALLOWED_ORIGINS: 'http://localhost:3000',
            SESSION_IDLE_SECONDS: '7200',
            SESSION_ABSOLUTE_SECONDS: '604800',
          },
          d1Databases: ['DB'],
        },
      }
    }),
  ],

  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['./test/apply-migrations.ts'],
  },
})

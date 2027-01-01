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
            SIGNUP_COOKIE_SECRET: 'test-signup-secret-0123456789abcdef',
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

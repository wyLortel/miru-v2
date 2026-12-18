import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: './src/index.ts',
      remoteBindings: false,
      miniflare: {
        compatibilityDate: '2026-12-16',
        bindings: {
          APP_ENV: 'test',
          AI_MODE: 'mock',
        },
        d1Databases: ['DB'],
      },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
  },
})

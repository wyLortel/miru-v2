import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import app from '../src/index'
import health from '../src/staging-health'

describe('DB 점검 API의 공개 범위', () => {
  const path = '/api/v2/orm-test'

  it('테스트 환경에서는 점검 API를 공개하지 않는다', async () => {
    expect(env.APP_ENV).toBe('test')
    const response = await app.request(path, {}, env)
    expect(response.status).toBe(404)
  })

  it.each(['', 'staging', 'production'])('APP_ENV가 %s여도 차단한다', async (APP_ENV) => {
    const response = await app.request(path, {}, { ...env, APP_ENV })
    expect(response.status).toBe(404)
  })

  it('개발 모드에서는 로컬 DB 연결을 확인할 수 있다', async () => {
    const response = await app.request(path, {}, { ...env, APP_ENV: 'development' })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: 1 })
  })
})

describe('시험 서버의 상태 확인 전용 배포', () => {
  it.each(['/health', '/api/v2/health'])('%s는 상태만 반환한다', async (path) => {
    const response = await health.request(path)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'ok', service: 'miru-api' })
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  it.each(['/api/v2/orm-test', '/api/v2/auth/google', '/api/v2/me', '/'])(
    '%s는 공개하지 않는다',
    async (path) => {
      const response = await health.request(path)
      expect(response.status).toBe(404)
      expect(response.headers.get('Cache-Control')).toBe('no-store')
    },
  )
})

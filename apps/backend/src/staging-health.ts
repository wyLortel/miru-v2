import { Hono } from 'hono'

// 시험용 OAuth 설정 전까지 로그인 코드와 DB를 배포 묶음에서 제외한다.
const health = new Hono()
health.use('*', async (c, next) => {
  await next()
  c.header('Cache-Control', 'no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
})
for (const path of ['/health', '/api/v2/health']) {
  health.get(path, (c) => c.json({ status: 'ok', service: 'miru-api' }))
}

export default health

import { Hono } from 'hono'
import { sql } from 'drizzle-orm'
import { createDb } from './db'
import { googleAuth } from './auth/google'
import { logout } from './auth/logout'
import { me } from './me'

type AppEnv = {
  //Wrangler가 생성한 타입 	우리가 생성한 환경 타입 정보
  Bindings: Env
}

//<AppEnv> 재너릭 사용할 환경정보의 타입을 알려줌
const app = new Hono<AppEnv>()
const api = new Hono<AppEnv>().basePath('/api/v2')
//c는 컨텍스트객체 요청 정보에 접근하거나 응답을 생성할떄 생성
app.get('/', (c) => {
  return c.text('Hello Miru!')
})

app.get('health', (c) => {
  return c.json({
    status: 'ok',
    service: 'miru-api',
  })
})

api.get('/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'miru-api',
  })
})

api.get('/orm-test', async (c) => {
  if (c.env.APP_ENV !== 'development') {
    return c.notFound()
  }

  const db = createDb(c.env.DB)

  const result = await db.get<{ ok: number }>(sql`SELECT 1 AS ok`)
  return c.json(result)
})

api.route('/auth', googleAuth)
api.route('/me', me)
api.route('/logout', logout)

app.route('/', api)

export default app

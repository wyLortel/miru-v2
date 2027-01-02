import { Hono } from 'hono'
import { sql } from 'drizzle-orm'
import { account } from '../account/account'
import { createDb } from '../db'
import { googleAuth } from '../auth/google'
import { logout } from '../auth/logout'
import { consentRoute } from '../consent/consent-route'
import { me } from '../me'
import { answer } from '../routes/answer'
import { drafts } from '../routes/drafts'
import { graph } from '../routes/graph'
import { ops } from '../routes/ops'
import { questions } from '../routes/questions'
import { talk } from '../routes/talk'
import { wrapup } from '../routes/wrapup'
import { notFound } from '../shared/errors'
import { accessLog } from './access-log'
import type { AppEnv } from './app-env'
import { originCheck } from './origin-check'
import { reportErrors } from './report-errors'
import { requestId } from './request-id'
import { safeErrors } from './safe-errors'
import { securityHeaders } from './security-headers'

// 모든 API가 지나는 길(01_API_목록 5-1, 바깥 → 안):
// requestId → accessLog → reportErrors → securityHeaders → (onError) → originCheck → 라우트(requireSession·validate)
// register: 시험에서만 쓰는 경로를 같은 미들웨어 아래에 붙인다
export function createApp(register?: (api: Hono<AppEnv>) => void) {
  const app = new Hono<AppEnv>()
  app.use(requestId, accessLog, reportErrors, securityHeaders, originCheck)
  app.onError(safeErrors)
  // 목록 밖 경로·메서드는 모두 같은 404, 경로를 본문에 넣지 않는다(BR-113)
  app.notFound(notFound)

  const api = new Hono<AppEnv>().basePath('/api/v2')

  // 목록 밖 예외 1: 개발 중 서버가 떴는지 확인(2026-12-31 우영 결정)
  api.get('/health', (c) => c.json({ status: 'ok', service: 'miru-api' }))

  // 목록 밖 예외 2: 개발 모드에서만 로컬 DB 연결 확인
  api.get('/orm-test', async (c) => {
    if (c.env.APP_ENV !== 'development') return notFound(c)
    const result = await createDb(c.env.DB).get<{ ok: number }>(sql`SELECT 1 AS ok`)
    return c.json(result)
  })

  api.route('/auth', googleAuth)
  api.route('/auth', logout) // API-03 /auth/logout · API-04 /auth/logout-all
  api.route('/me/consent', consentRoute)
  api.route('/me', me)
  api.route('/me', account) // API-25 탈퇴
  api.route('/', questions) // API-07 /questions · API-08 /question
  api.route('/', talk) // API-09·10 /question/talk
  api.route('/', drafts) // API-16·17 /question/drafts/*
  api.route('/', wrapup) // API-18·20 /question/wrapup
  api.route('/', answer) // API-21~23 /question/answer
  api.route('/', graph) // API-27 /graph · API-28 /graph/scenes · API-29~31 /graph/scene
  api.route('/ops', ops)
  register?.(api)

  app.route('/', api)
  return app
}

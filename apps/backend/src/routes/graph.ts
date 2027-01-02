import { Hono } from 'hono'
import { z } from 'zod'
import { validateJson } from '../app/validate'
import { requireCsrf, requireSession, type AuthEnv } from '../auth/require-session'
import { getGraph, startScene } from '../graph/graph.service'
import { PERIOD_CODES } from '../graph/periods.v1'
import { notFound } from '../shared/errors'

export const graph = new Hono<AuthEnv>()

// DB CHECK와 같은 꼴(소문자 UUID v4) — 여기서 안 막으면 CHECK에 걸려 422 대신 500이 된다
const SEND_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const startBody = z
  .object({ client_send_id: z.string().regex(SEND_ID), period_code: z.enum(PERIOD_CODES) })
  .strict()

// API-27. 모르는 names 값은 접힌 쪽으로 본다(BR-810)
graph.get('/graph', requireSession, async (c) =>
  c.json(await getGraph(c.env, c.get('userId'), c.get('now'), c.req.query('names') === '1')),
)

// API-28
graph.post('/graph/scenes', requireSession, requireCsrf, validateJson(startBody), async (c) => {
  const { client_send_id, period_code } = c.get('input')
  const result = await startScene(
    c.env,
    c.get('userId'),
    { clientSendId: client_send_id, period: period_code },
    c.get('now'),
  )
  return result ? c.json(result.scene, result.created ? 201 : 200) : notFound(c)
})

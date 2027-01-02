import { Hono } from 'hono'
import { z } from 'zod'
import { validateJson } from '../app/validate'
import { requireCsrf, requireSession, type AuthEnv } from '../auth/require-session'
import { getGraph, startScene } from '../graph/graph.service'
import { PERIOD_CODES } from '../graph/periods.v1'
import { isLevel, type Level } from '../graph/point'
import { editScene, getScene, removeScene } from '../graph/scene.service'
import { errorResponse, notFound } from '../shared/errors'

export const graph = new Hono<AuthEnv>()

// DB CHECK와 같은 꼴(소문자 UUID v4) — 여기서 안 막으면 CHECK에 걸려 422 대신 500이 된다
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const startBody = z
  .object({ client_send_id: z.string().regex(UUID_V4), period_code: z.enum(PERIOD_CODES) })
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

// 장면 번호는 주소가 아니라 헤더·본문으로 받는다 — 플랫폼 기록에 남지 않게(P1, D-045)
const SCENE_ID_HEADER = 'X-Scene-Id'
const sceneId = z.string().regex(UUID_V4)
const editBody = z
  .object({
    scene_id: sceneId,
    version: z.number().int().min(0),
    // 길이는 입력창 maxlength와 같은 방식(UTF-16)으로 센다. 빈 이름·메모는 지우기다
    name: z.string().max(20).optional(),
    memo: z.string().max(40).optional(),
    line: z.string().max(200).regex(/\S/).optional(),
    period_code: z.enum(PERIOD_CODES).optional(),
    height: z.custom<Level | null>(isLevel).optional(), // 높이의 문은 point.ts 하나(BR-715)
  })
  .strict()
  .refine((body) => Object.keys(body).length > 2) // 번호와 판 말고 고칠 칸이 하나는 있어야 한다
const removeBody = z.object({ scene_id: sceneId }).strict()

// API-29. 헤더가 없어도, 남의 장면이어도 같은 404(I6). 모르는 texts 값은 접힌 쪽으로 본다(BR-810)
graph.get('/graph/scene', requireSession, async (c) => {
  const found = await getScene(
    c.env,
    c.get('userId'),
    c.req.header(SCENE_ID_HEADER),
    c.get('now'),
    c.req.query('texts') === '1',
  )
  return found ? c.json(found) : notFound(c)
})

// API-30
graph.patch('/graph/scene', requireSession, requireCsrf, validateJson(editBody), async (c) => {
  const { scene_id, version, period_code: period, ...rest } = c.get('input')
  const result = await editScene(
    c.env,
    c.get('userId'),
    { sceneId: scene_id, version, fields: { ...rest, period } },
    c.get('now'),
  )
  if (!('error' in result)) return c.json(result)
  switch (result.error) {
    case 'not_found':
      return notFound(c)
    case 'stale':
      return errorResponse(c, 'SCENE_STALE')
    case 'line_required':
      return errorResponse(c, 'INVALID_INPUT', [{ field: result.field, rule: result.error }])
  }
})

// API-31
graph.delete('/graph/scene', requireSession, requireCsrf, validateJson(removeBody), async (c) => {
  const result = await removeScene(c.env, c.get('userId'), c.get('input').scene_id)
  return result ? c.json(result) : notFound(c)
})

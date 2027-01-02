import { Hono } from 'hono'
import { z } from 'zod'
import { validateJson } from '../app/validate'
import { requireCsrf, requireSession, type AuthEnv } from '../auth/require-session'
import { errorResponse, notFound } from '../shared/errors'
import { getTalk, openTalk } from '../talk/talk.service'
import { QUESTION_CODE_HEADER } from './questions'

export const talk = new Hono<AuthEnv>()

// 나머지 start(focus_slot·wrapup_only·probe·scene)는 그 화면의 이슈에서 더한다(스펙 20 정한 것 1)
const openBody = z.object({ start: z.enum(['fresh', 'resume']) }).strict()

// API-09
talk.post('/question/talk', requireSession, requireCsrf, validateJson(openBody), async (c) => {
  const result = await openTalk(
    c.env,
    c.get('userId'),
    c.req.header(QUESTION_CODE_HEADER),
    c.get('input').start,
    c.get('now'),
  )
  if (!('error' in result)) return c.json({ talk: result.talk }, result.created ? 201 : 200)
  switch (result.error) {
    case 'not_found':
      return notFound(c)
    case 'talk_exists':
      return errorResponse(c, 'TALK_EXISTS')
    case 'retired_question':
      return errorResponse(c, 'INVALID_INPUT', [{ field: 'question', rule: 'retired_question' }])
  }
})

// API-10. 헤더가 없어도 없는 대화와 같은 404(P2)
talk.get('/question/talk', requireSession, async (c) => {
  const found = await getTalk(
    c.env,
    c.get('userId'),
    c.req.header(QUESTION_CODE_HEADER),
    c.get('now'),
  )
  return found ? c.json({ talk: found }) : notFound(c)
})

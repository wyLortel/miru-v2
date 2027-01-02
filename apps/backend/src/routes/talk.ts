import { Hono } from 'hono'
import { z } from 'zod'
import { validateJson } from '../app/validate'
import { requireCsrf, requireSession, type AuthEnv } from '../auth/require-session'
import { errorResponse, notFound } from '../shared/errors'
import { eraseTalk } from '../talk/erase'
import { skipTalk } from '../talk/skip'
import { getTalk, openTalk } from '../talk/talk.service'
import { sendTurn } from '../talk/turn'
import { QUESTION_CODE_HEADER } from './questions'

export const talk = new Hono<AuthEnv>()

// 나머지 start(focus_slot·probe·scene)는 그 화면의 이슈에서 더한다(스펙 20 정한 것 1)
const openBody = z.object({ start: z.enum(['fresh', 'resume', 'wrapup_only']) }).strict()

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

const RETRY_AFTER_MS = 1_000
const MAX_TEXT = 1_000 // 입력창 maxlength와 같은 방식(UTF-16)으로 센다

const turnBody = z
  .object({
    // DB CHECK와 같은 꼴(소문자). 평문 칸이라 아무 글이나 들어가면 안 된다(스펙 03 AC-2.11)
    client_send_id: z
      .string()
      .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
    talk_version: z.number().int().min(0),
    text: z.string().max(MAX_TEXT).regex(/\S/).optional(),
    help: z.enum(['cant_remember', 'ask_differently']).optional(),
    retry: z.literal(true).optional(), // [다시 보내기](스펙 32). 글은 저장된 것을 쓴다
  })
  .strict()
  .refine((b) => [b.text, b.help, b.retry].filter((v) => v !== undefined).length === 1)

// API-11
talk.post(
  '/question/talk/turns',
  requireSession,
  requireCsrf,
  validateJson(turnBody),
  async (c) => {
    const input = c.get('input')
    const { client_send_id: clientSendId, talk_version: seenVersion, text, help } = input
    const result = await sendTurn(
      c.env,
      c.get('userId'),
      c.req.header(QUESTION_CODE_HEADER),
      {
        clientSendId,
        seenVersion,
        ...(input.retry ? { retry: true } : help ? { help } : { text: text! }),
      },
      c.get('now'),
    )
    if ('error' in result) {
      switch (result.error) {
        case 'not_found':
          return notFound(c)
        case 'talk_stale':
          return errorResponse(c, 'TALK_STALE')
        case 'pending_reply':
          return errorResponse(c, 'PENDING_REPLY')
        case 'retry_stale':
          return errorResponse(c, 'RETRY_STALE')
      }
    }
    if (result.status === 'thinking') {
      c.set('result', 'THINKING') // 202가 얼마나 나오는지 기록으로 센다(DC-30)
      return c.json({ status: 'thinking', retry_after_ms: RETRY_AFTER_MS }, 202)
    }
    const { ai_status: status } = result.turn
    if (status !== 'ok') c.set('result', `AI_${status.toUpperCase()}`)
    return c.json(result.turn)
  },
)

const skipBody = z.object({ talk_version: z.number().int().min(0) }).strict()

// API-12
talk.post('/question/talk/skip', requireSession, requireCsrf, validateJson(skipBody), async (c) => {
  const result = await skipTalk(
    c.env,
    c.get('userId'),
    c.req.header(QUESTION_CODE_HEADER),
    c.get('input').talk_version,
    c.get('now'),
  )
  if (!('error' in result)) return c.json(result)
  return result.error === 'not_found' ? notFound(c) : errorResponse(c, 'TALK_STALE')
})

// API-13. 본문이 없다. 장면 대화는 장면 번호도 헤더로 받는다(P1)
talk.delete('/question/talk', requireSession, requireCsrf, async (c) => {
  const result = await eraseTalk(
    c.env.DB,
    c.get('userId'),
    c.req.header(QUESTION_CODE_HEADER),
    c.req.header('X-Scene-Id'),
  )
  return result ? c.json(result) : notFound(c)
})

import { Hono } from 'hono'
import { z } from 'zod'
import { changeAnswer, getAnswer, setCompletion } from '../answers/answers.service'
import { validateJson } from '../app/validate'
import { requireCsrf, requireSession, type AuthEnv } from '../auth/require-session'
import { errorResponse, notFound } from '../shared/errors'
import { QUESTION_CODE_HEADER } from './questions'

export const answer = new Hono<AuthEnv>()

// API-21
answer.get('/question/answer', requireSession, async (c) => {
  const code = c.req.header(QUESTION_CODE_HEADER)
  const found = await getAnswer(c.env, c.get('userId'), code, c.get('now'))
  return found ? c.json(found) : notFound(c)
})

// 글은 학생이 직접 고친 것만 온다(D-007). AI가 고친 글을 받는 칸은 없다(I8)
const text = z.string().max(1_000).regex(/\S/)
const changeBody = z
  .object({
    answer_version: z.number().int().min(0),
    edits: z.array(z.object({ sentence_id: z.uuid(), text }).strict()).max(100),
    removes: z.array(z.uuid()).max(100),
  })
  .strict()

// API-22
answer.patch(
  '/question/answer',
  requireSession,
  requireCsrf,
  validateJson(changeBody),
  async (c) => {
    const { answer_version: answerVersion, edits, removes } = c.get('input')
    const result = await changeAnswer(
      c.env,
      c.get('userId'),
      c.req.header(QUESTION_CODE_HEADER),
      {
        answerVersion,
        edits: edits.map((e) => ({ sentenceId: e.sentence_id, text: e.text })),
        removes,
      },
      c.get('now'),
    )
    if (!('error' in result)) return c.json(result)
    switch (result.error) {
      case 'not_found':
        return notFound(c)
      case 'answer_stale':
        return errorResponse(c, 'ANSWER_STALE')
      case 'empty':
      case 'duplicate':
        return errorResponse(c, 'INVALID_INPUT', [{ field: '(body)', rule: result.error }])
    }
  },
)

const completionBody = z.object({ completed: z.boolean() }).strict()

// API-23
answer.put(
  '/question/answer/completion',
  requireSession,
  requireCsrf,
  validateJson(completionBody),
  async (c) => {
    const result = await setCompletion(
      c.env.DB,
      c.get('userId'),
      c.req.header(QUESTION_CODE_HEADER),
      c.get('input').completed,
      c.get('now'),
    )
    if (!('error' in result)) return c.json(result)
    return result.error === 'not_found' ? notFound(c) : errorResponse(c, 'NO_SENTENCES')
  },
)

import { Hono } from 'hono'
import { z } from 'zod'
import { validateJson } from '../app/validate'
import { requireCsrf, requireSession, type AuthEnv } from '../auth/require-session'
import { errorResponse, notFound } from '../shared/errors'
import { moveToSlot, removeFromSlots } from '../talk/drafts'
import { QUESTION_CODE_HEADER } from './questions'

export const drafts = new Hono<AuthEnv>()

// 글자 칸은 없다. strict라서 보내면 422다(D-007, BR-203)
const moveBody = z.object({ draft_id: z.uuid(), slot_key: z.string() }).strict()
const removeBody = z.object({ draft_ids: z.array(z.uuid()).min(1).max(100) }).strict()

// API-16
drafts.post(
  '/question/drafts/move',
  requireSession,
  requireCsrf,
  validateJson(moveBody),
  async (c) => {
    const { draft_id: draftId, slot_key: slot } = c.get('input')
    const code = c.req.header(QUESTION_CODE_HEADER)
    const result = await moveToSlot(c.env, c.get('userId'), code, { draftId, slot }, c.get('now'))
    if (!('error' in result)) return c.json(result)
    return result.error === 'not_found'
      ? notFound(c)
      : errorResponse(c, 'INVALID_INPUT', [{ field: 'slot_key', rule: 'slot_key' }])
  },
)

// API-17
drafts.post(
  '/question/drafts/remove',
  requireSession,
  requireCsrf,
  validateJson(removeBody),
  async (c) => {
    const code = c.req.header(QUESTION_CODE_HEADER)
    const ids = c.get('input').draft_ids
    const result = await removeFromSlots(c.env, c.get('userId'), code, ids, c.get('now'))
    return 'error' in result ? notFound(c) : c.json(result)
  },
)

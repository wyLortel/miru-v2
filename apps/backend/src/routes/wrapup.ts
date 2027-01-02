import { Hono } from 'hono'
import { z } from 'zod'
import { validateJson } from '../app/validate'
import { requireCsrf, requireSession, type AuthEnv } from '../auth/require-session'
import { errorResponse, notFound } from '../shared/errors'
import { getWrapup, saveWrapup } from '../wrapup/wrapup.service'
import { QUESTION_CODE_HEADER } from './questions'

export const wrapup = new Hono<AuthEnv>()

// API-18
wrapup.get('/question/wrapup', requireSession, async (c) => {
  const found = await getWrapup(
    c.env,
    c.get('userId'),
    c.req.header(QUESTION_CODE_HEADER),
    c.get('now'),
  )
  return found ? c.json(found) : notFound(c)
})

const version = z.number().int().min(0)
// 초안은 번호만 받는다 — 글을 받으면 학생이 안 한 말이 들어올 길이 생긴다(I8).
// 글을 받는 칸은 학생이 직접 쓴 것 하나뿐이고, 관찰 글을 받는 칸은 없다(D-046, I11)
const saveBody = z
  .object({
    talk_version: version,
    answer_version: version.nullable(),
    selected_draft_ids: z.array(z.uuid()),
    shown_draft_ids: z.array(z.uuid()), // 못 본 초안을 지우지 않으려고 받는다(AC-41.19)
    observation_rewrites: z
      .array(z.object({ text: z.string().max(1_000).regex(/\S/), slot_key: z.string() }).strict())
      .max(3)
      .default([]),
  })
  .strict()

// API-20
wrapup.post(
  '/question/wrapup/save',
  requireSession,
  requireCsrf,
  validateJson(saveBody),
  async (c) => {
    const input = c.get('input')
    const { selected_draft_ids: draftIds, observation_rewrites: rewrites } = input
    if (draftIds.length + rewrites.length === 0)
      return errorResponse(c, 'INVALID_INPUT', [
        { field: 'selected_draft_ids', rule: 'zero_selected' },
      ])
    const result = await saveWrapup(
      c.env,
      c.get('userId'),
      c.req.header(QUESTION_CODE_HEADER),
      {
        talkVersion: input.talk_version,
        answerVersion: input.answer_version,
        draftIds,
        shownDraftIds: input.shown_draft_ids,
        rewrites: rewrites.map((r) => ({ text: r.text, slotKey: r.slot_key })),
      },
      c.get('now'),
    )
    if (!('error' in result))
      return c.json({
        answer_version: result.answerVersion,
        saved_sentences: result.savedSentences,
      })
    switch (result.error) {
      case 'not_found':
        return notFound(c)
      case 'talk_stale':
        return errorResponse(c, 'TALK_STALE')
      case 'pending_reply':
        return errorResponse(c, 'PENDING_REPLY')
      case 'answer_stale':
        return errorResponse(c, 'ANSWER_STALE')
      case 'unknown_slot':
        return errorResponse(c, 'INVALID_INPUT', [
          { field: `observation_rewrites.${result.index}.slot_key`, rule: 'unknown_slot' },
        ])
    }
  },
)

import { Hono } from 'hono'
import { requireSession, type AuthEnv } from '../auth/require-session'
import { listQuestionsFor, questionFor } from '../questions/questions.service'
import { notFound } from '../shared/errors'

// 문항 코드는 주소가 아니라 헤더로 받는다 — 플랫폼 기록에 "그 시각 그 문항"이 남지 않게(P1, D-045)
export const QUESTION_CODE_HEADER = 'X-Question-Code'

export const questions = new Hono<AuthEnv>()

// API-07. 학생 글 0자(BR-109)
questions.get('/questions', requireSession, async (c) =>
  c.json(await listQuestionsFor(c.env.DB, c.get('userId'), c.get('now'))),
)

// API-08. 헤더가 없어도 없는 코드와 같은 404(P2)
questions.get('/question', requireSession, async (c) => {
  const found = await questionFor(
    c.env.DB,
    c.get('userId'),
    c.req.header(QUESTION_CODE_HEADER),
    c.get('now'),
  )
  return found ? c.json(found) : notFound(c)
})

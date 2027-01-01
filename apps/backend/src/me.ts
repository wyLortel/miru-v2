import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { requireSession, type AuthEnv } from './auth/require-session'
import { csrfTokenFor } from './auth/session'
import { consentState } from './consent/consent'
import { createDb } from './db'
import { users } from './db/schema'

export const me = new Hono<AuthEnv>()

// 로그인 상태, 동의서 판이 지금 판인지, 쓰기 요청에 붙일 위조 방지 값만 돌려줌
// (세션 번호·학생 번호·Google 번호·이메일·글은 보내지 않음, BR-607)
// outdated면 화면은 SC-03 새 판 동의로 보낸다(D-074-6, API-05)
me.get('/', requireSession, async (c) => {
  const user = await createDb(c.env.DB)
    .select({ version: users.aiConsentVersion })
    .from(users)
    .where(eq(users.id, c.get('userId')))
    .get()
  return c.json({
    loggedIn: true,
    consent: consentState(user?.version),
    csrfToken: await csrfTokenFor(c.get('sessionToken')),
  })
})

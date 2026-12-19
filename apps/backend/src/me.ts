import { Hono } from 'hono'
import { requireSession, type AuthEnv } from './auth/require-session'
import { csrfTokenFor } from './auth/session'

export const me = new Hono<AuthEnv>()

// 로그인 상태와 AI 전송 동의 여부, 쓰기 요청에 붙일 위조 방지 값만 돌려줌
// (세션 번호, 이메일, 글은 보내지 않음)
me.get('/', requireSession, async (c) => {
  return c.json({
    loggedIn: true,
    // 동의 기능(#54) 전까지는 항상 꺼짐: 로그인만으로 동의한 것으로 보지 않음
    aiConsent: false,
    csrfToken: await csrfTokenFor(c.get('sessionToken')),
  })
})

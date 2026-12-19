import { Hono } from 'hono'
import { requireSession, type AuthEnv } from './auth/require-session'

export const me = new Hono<AuthEnv>()

// 로그인 상태와 AI 전송 동의 여부만 돌려줌 (세션 번호, 이메일, 글은 보내지 않음)
me.get('/', requireSession, (c) => {
  return c.json({
    loggedIn: true,
    // 동의 기능(#54) 전까지는 항상 꺼짐: 로그인만으로 동의한 것으로 보지 않음
    aiConsent: false,
  })
})

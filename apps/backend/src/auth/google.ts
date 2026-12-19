import { Hono } from 'hono'
import { setCookie } from 'hono/cookie'
import { Google, generateCodeVerifier, generateState } from 'arctic'

type AppEnv = { Bindings: Env }

export const GOOGLE_COOKIE = {
  state: 'google_oauth_state',
  codeVerifier: 'google_code_verifier',
  nonce: 'google_oauth_nonce',
} as const

const TEN_MINUTES = 60 * 10

export const googleAuth = new Hono<AppEnv>()

googleAuth.get('/google', (c) => {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = c.env

  // 1. 필수 설정 확인: 없으면 Google로 보내지 않고 로그인 화면에 이유 전달
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
    // 값은 남기지 않고 "빠졌다"는 사실만 기록
    console.error('Google 로그인 설정이 비어 있습니다')
    return c.redirect('/login?error=google_not_configured')
  }

  // 2. 이번 로그인 시도에만 쓸 일회용 값 3개
  const state = generateState() // 돌아온 응답이 이 브라우저의 시도인지 확인
  const codeVerifier = generateCodeVerifier() // PKCE: 인증 코드 교환 때 본인 증명
  const nonce = generateState() // Google이 준 신원 정보(id_token)와 대조

  const google = new Google(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI)
  const url = google.createAuthorizationURL(state, codeVerifier, ['openid'])
  url.searchParams.set('nonce', nonce)
  url.searchParams.set('prompt', 'select_account') // 공용 PC에서도 계정을 고르게

  const cookieOptions = {
    path: '/api/v2/auth', // 콜백(/api/v2/auth/google/callback)에서만 함께 전송
    httpOnly: true,
    secure: c.env.APP_ENV !== 'development', // 로컬 http에서만 끔
    sameSite: 'Lax', // Google에서 돌아오는 이동에도 쿠키가 따라옴
    maxAge: TEN_MINUTES,
  } as const

  setCookie(c, GOOGLE_COOKIE.state, state, cookieOptions)
  setCookie(c, GOOGLE_COOKIE.codeVerifier, codeVerifier, cookieOptions)
  setCookie(c, GOOGLE_COOKIE.nonce, nonce, cookieOptions)

  // 5. 계정  화면으로 이동 (기본 302)
  return c.redirect(url.toString())
})

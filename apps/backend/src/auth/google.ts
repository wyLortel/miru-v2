import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { Google, generateCodeVerifier, generateState } from 'arctic'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { eq } from 'drizzle-orm'
import { createDb } from '../db'
import { users } from '../db/schema'
import { createLoginSession, setSessionCookie } from './session'

type AppEnv = { Bindings: Env }

export const GOOGLE_COOKIE = {
  state: 'google_oauth_state',
  codeVerifier: 'google_code_verifier',
  nonce: 'google_oauth_nonce',
} as const

const TEN_MINUTES = 60 * 10
const COOKIE_PATH = '/api/v2/auth'

// Google이 id_token에 넣는 발급자 값 (두 형태 모두 공식)
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com']

// 외부(Google)와 통신하는 부분만 바꿔 끼울 수 있게 분리 → 테스트에서 가짜 응답 사용
export type GoogleAuthDeps = {
  // 인증 코드 + PKCE 원본을 Google에 제출하고 id_token을 받아옴
  exchangeCode: (env: Env, code: string, codeVerifier: string) => Promise<string>
  // id_token 서명 확인에 쓸 Google 공개키 묶음
  jwks: JWTVerifyGetKey
}

const defaultDeps: GoogleAuthDeps = {
  async exchangeCode(env, code, codeVerifier) {
    const google = new Google(
      env.GOOGLE_CLIENT_ID,
      env.GOOGLE_CLIENT_SECRET,
      env.GOOGLE_REDIRECT_URI,
    )
    const tokens = await google.validateAuthorizationCode(code, codeVerifier)
    return tokens.idToken()
  },
  jwks: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
}

export function createGoogleAuth(deps: GoogleAuthDeps = defaultDeps) {
  const googleAuth = new Hono<AppEnv>()

  googleAuth.get('/google', (c) => {
    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = c.env

    // 1. 필수 설정 확인: 없으면 Google로 보내지 않고 로그인 화면에 이유 전달
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
      // 값은 남기지 않고 "빠졌다"는 사실만 기록
      // eslint-disable-next-line no-restricted-syntax -- 학생 글 없음(실패 종류만). logging/log.ts 이슈에서 log()로 바꾼다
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
      path: COOKIE_PATH, // 콜백(/api/v2/auth/google/callback)에서만 함께 전송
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

  googleAuth.get('/google/callback', async (c) => {
    // 1. 이번 로그인 시도의 일회용 값을 꺼내고 곧바로 지움 → 같은 시도로 다시 돌아와도 재사용 불가
    const savedState = getCookie(c, GOOGLE_COOKIE.state)
    const codeVerifier = getCookie(c, GOOGLE_COOKIE.codeVerifier)
    const savedNonce = getCookie(c, GOOGLE_COOKIE.nonce)
    for (const name of Object.values(GOOGLE_COOKIE)) {
      deleteCookie(c, name, { path: COOKIE_PATH, secure: c.env.APP_ENV !== 'development' })
    }

    // 2. 학생이 계정 선택 화면에서 취소한 경우 (?error=access_denied 등)
    if (c.req.query('error')) {
      return c.redirect('/login?error=google_cancelled')
    }

    // 3. 이 브라우저에서 방금 시작한 로그인인지 확인 (state 대조)
    const code = c.req.query('code')
    const state = c.req.query('state')
    if (!code || !state || !savedState || !codeVerifier || !savedNonce || state !== savedState) {
      return c.redirect('/login?error=google_invalid_state')
    }

    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = c.env
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
      // eslint-disable-next-line no-restricted-syntax -- 학생 글 없음(실패 종류만). logging/log.ts 이슈에서 log()로 바꾼다
      console.error('Google 로그인 설정이 비어 있습니다')
      return c.redirect('/login?error=google_not_configured')
    }

    // 4. 인증 코드를 id_token으로 교환하고 서명·발급자·대상·만료·nonce 검증
    let googleSub: string
    try {
      const idToken = await deps.exchangeCode(c.env, code, codeVerifier)
      const { payload } = await jwtVerify(idToken, deps.jwks, {
        issuer: GOOGLE_ISSUERS, // iss: Google이 발급했는지
        audience: GOOGLE_CLIENT_ID, // aud: MIRU용으로 발급됐는지
        algorithms: ['RS256'],
        requiredClaims: ['sub', 'exp', 'nonce'], // exp 지나면 jwtVerify가 실패시킴
      })
      // nonce: 이번 로그인 요청에서 만든 값과 같은지
      if (payload.nonce !== savedNonce || !payload.sub) {
        throw new Error('nonce 불일치')
      }
      googleSub = payload.sub
    } catch (err) {
      // 토큰 내용은 남기지 않고 실패 종류만 기록
      // eslint-disable-next-line no-restricted-syntax -- 학생 글 없음(실패 종류만). logging/log.ts 이슈에서 log()로 바꾼다
      console.error('Google 로그인 검증 실패', err instanceof Error ? err.name : 'unknown')
      return c.redirect('/login?error=google_verification_failed')
    }

    // 5. 모든 검사를 통과한 뒤에만 사용자를 찾거나 만듦 (sub 하나 = 사용자 하나)
    //    로그인만으로 AI 전송 동의를 켜지 않음
    const db = createDb(c.env.DB)
    await db
      .insert(users)
      .values({ googleSub, createdAt: new Date() })
      .onConflictDoNothing({ target: users.googleSub })
    const user = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.googleSub, googleSub))
      .get()
    if (!user) {
      return c.redirect('/login?error=google_verification_failed')
    }

    // 6. 로그인마다 새 세션 발급 → 보호된 쿠키에는 세션 번호만
    const token = await createLoginSession(db, c.env, user.id)
    setSessionCookie(c, token)

    return c.redirect('/')
  })

  return googleAuth
}

export const googleAuth = createGoogleAuth()

import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { Google, generateCodeVerifier, generateState } from 'arctic'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { eq } from 'drizzle-orm'
import { createDb } from '../db'
import { users } from '../db/schema'
import type { AppEnv } from '../app/app-env'
import { readNow } from '../shared/clock'
import {
  clearSessionCookie,
  createLoginSession,
  revokeSession,
  sessionCookieName,
  setSessionCookie,
} from './session'
import { isInvited } from './invite'
import { clearSignupCookie, hasSignupCookie, issueSignupCookie } from './signup'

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

// 이 브라우저에 남은 다른 학생의 세션(로그아웃 없이 떠남)을 끊고 쿠키를 지운다.
// 쿠키 먼저: 폐기가 DB 오류로 실패해 500이 나가도 이 브라우저에는 앞 학생의 번호가 남지 않게(스펙 21 AC-1.6)
async function dropLeftoverSession(c: Context<AppEnv>, db: ReturnType<typeof createDb>) {
  const leftover = getCookie(c, sessionCookieName(c.env.APP_ENV))
  if (!leftover) return
  clearSessionCookie(c)
  await revokeSession(db, leftover)
}

export function createGoogleAuth(deps: GoogleAuthDeps = defaultDeps) {
  const googleAuth = new Hono<AppEnv>()

  googleAuth.get('/google', async (c) => {
    // 0. 공용 PC: 앞 학생이 남긴 세션·가입 대기를 여기서 끊는다(스펙 21 AC-1.1, BR-108).
    //    시작 버튼이 15분 시계를 새로 걸어서, 콜백까지 미루면 Google 화면에서 뒤로 가기만 해도 앞 학생 화면이 열린다.
    //    설정 확인보다 먼저: 오류로 돌려보낼 때도 시계는 이미 걸렸다(AC-1.4). Clear-Site-Data는 그 시계를 지워서 안 붙인다(AC-1.5)
    //    다른 사이트가 보낸 이동이면 그대로 둔다 — GET이라 위조 방지 값이 없어, 링크 하나로 로그아웃시킬 수 있다(AC-2.1).
    //    헤더가 없으면 끊는다(AC-2.2): 로그인 상태를 잃는 쪽이 남의 글이 보이는 쪽보다 싸다
    if (c.req.header('sec-fetch-site') !== 'cross-site') {
      // 가입하다 만 가입 대기도 지운다: 두면 다음 사람이 앞 사람의 Google 계정으로 동의할 수 있다(AC-1.3).
      // 세션보다 먼저 — 폐기가 실패해도 지워지게
      if (hasSignupCookie(c)) clearSignupCookie(c)
      await dropLeftoverSession(c, createDb(c.env.DB))
    }

    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = c.env

    // 1. 필수 설정 확인: 없으면 Google로 보내지 않고 로그인 화면에 이유 전달
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
      // 값은 남기지 않고 "빠졌다"는 결과 코드만 — 기록 줄은 accessLog가 쓴다(DC-21)
      c.set('result', 'GOOGLE_NOT_CONFIGURED')
      return c.redirect('/login?error=google_not_configured')
    }

    // 2. 이번 로그인 시도에만 쓸 일회용 값 3개
    const state = generateState() // 돌아온 응답이 이 브라우저의 시도인지 확인
    const codeVerifier = generateCodeVerifier() // PKCE: 인증 코드 교환 때 본인 증명
    const nonce = generateState() // Google이 준 신원 정보(id_token)와 대조

    const google = new Google(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI)
    // email: 허용 목록 대조에만 쓰고 버린다(스펙 07 AC-1.1, D-045-1). 이름·사진(profile)은 받지 않는다
    const url = google.createAuthorizationURL(state, codeVerifier, ['openid', 'email'])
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
      c.set('result', 'GOOGLE_CANCELLED')
      return c.redirect('/login?error=google_cancelled')
    }

    // 3. 이 브라우저에서 방금 시작한 로그인인지 확인 (state 대조)
    const code = c.req.query('code')
    const state = c.req.query('state')
    if (!code || !state || !savedState || !codeVerifier || !savedNonce || state !== savedState) {
      c.set('result', 'GOOGLE_INVALID_STATE')
      return c.redirect('/login?error=google_invalid_state')
    }

    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = c.env
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
      c.set('result', 'GOOGLE_NOT_CONFIGURED')
      return c.redirect('/login?error=google_not_configured')
    }

    // 4. 인증 코드를 id_token으로 교환하고 서명·발급자·대상·만료·nonce 검증
    let googleSub: string
    let invited: boolean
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
      // 이메일은 이 줄에서만 쓰고 어디에도 담지 않는다(D-045-1). 결과는 참/거짓 하나
      invited = await isInvited(c.env, {
        email: payload.email,
        email_verified: payload.email_verified,
      })
    } catch {
      // 토큰 내용·오류 메시지는 남기지 않고 결과 코드만(DC-21)
      c.set('result', 'GOOGLE_VERIFY_FAILED')
      return c.redirect('/login?error=google_verification_failed')
    }

    // 5. 테스트 참여자 허용 목록(D-048-7, 스펙 07). 학생 줄을 찾기·만들기·가입 대기 쿠키 전에 본다 —
    //    목록에 없으면 줄 하나 남기지 않고, 이미 있는 학생도 로그인마다 같은 검사(목록에서 빼면 다음 로그인부터 막힘)
    const db = createDb(c.env.DB)
    if (!invited) {
      // 공용 PC: 다른 Google 계정이 이 브라우저에 왔다 → 남은 다른 학생 흔적을 지운다(스펙 07 AC-2.7, 04 AC-1.5와 같은 규칙)
      // 가입 대기 쿠키는 SameSite=Strict라 Google에서 돌아온 이 요청에는 실려 오지 않는다 → 묻지 않고 늘 지운다(스펙 21 AC-2.4)
      clearSignupCookie(c)
      await dropLeftoverSession(c, db)
      c.set('result', 'NOT_INVITED')
      return c.redirect('/login?error=not_invited')
    }

    // 6. 모든 검사를 통과한 뒤에만 이미 있는 학생을 찾음 (sub 하나 = 사용자 하나)
    const user = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.googleSub, googleSub))
      .get()

    // 7. 처음 온 계정: 학생 줄·세션을 만들지 않는다 — 동의해야 생긴다(D-074-1, 스펙 04 AC-1.1).
    //    확인한 Google 번호만 서명한 가입 대기 쿠키(10분)를 주고 가입 동의 화면(SC-03)으로.
    //    서명 키가 없으면 가입 대기를 만들 수 없으니 돌려보낸다(닫힌 쪽 실패, AC-1.4)
    if (!user) {
      // 공용 PC: 앞 학생이 로그아웃 없이 떠났으면 그 세션이 이 브라우저에 남아 있다.
      // 두면 동의 요청이 앞 학생의 계정으로 들어간다(큰일 1, I6·I7) → 끊고 지운 뒤 가입 대기로(스펙 04 AC-1.5)
      await dropLeftoverSession(c, db)
      if (!(await issueSignupCookie(c, googleSub, readNow()))) {
        c.set('result', 'SIGNUP_NOT_CONFIGURED')
        return c.redirect('/login?error=signup_not_ready')
      }
      c.set('result', 'SIGNUP_PENDING')
      return c.redirect('/consent')
    }

    // 8. 로그인마다 새 세션 발급 → 보호된 쿠키에는 세션 번호만.
    //    동의서 판이 옛 판이어도 세션은 준다 — /me가 outdated를 알려 화면이 SC-03 새 판 동의로 보낸다(D-074-6)
    // 이 브라우저에 남은 앞 세션은 끊는다(스펙 21 AC-2.3). 쿠키는 아래에서 새 값으로 덮으니 따로 지우지 않는다
    const leftover = getCookie(c, sessionCookieName(c.env.APP_ENV))
    if (leftover) await revokeSession(db, leftover)
    const token = await createLoginSession(db, c.env, user.id)
    setSessionCookie(c, token)
    clearSignupCookie(c) // 다른 계정으로 가입하다 만 흔적. 보이지 않아도 늘 지운다(AC-2.4)

    return c.redirect('/')
  })

  return googleAuth
}

export const googleAuth = createGoogleAuth()

import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import app from '../src/index'

//테스트할 구글 로그인 시작 주소
const PATH = '/api/v2/auth/google'

// 로그인 요청함수
//bindings: Env = env 따로 안넘기면 테스트 기본 환경변수 사용 (일부러 값 빼고 테스트할때 바꿔서 넘김)
function startLogin(bindings: Env = env) {
  //PATH, {}, bindings 요청주소 , http옵션 , hono주입할 환경변수 인수 세개 전달
  return app.request(PATH, {}, bindings)
}

// 응답에서 쿠키 찾기
//getSetCookie() 응답에 있는 Set-Cookie 헤더들을 배열로 가져옴
//c.startsWith(`${name}=`)) 특정이름으로 시작하는 쿠키인지
function findCookie(res: Response, name: string) {
  return res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))
}

//  쿠키에서 값만 추출
//쿠키 생김새: 'google_oauth_state=값; HttpOnly; SameSite=Lax; Max-Age=600'
function cookieValue(raw: string | undefined) {
  //쿠키가 없으면 undefined
  if (!raw) return undefined
  //split(';')[0] 맨앞 '이름=값' 부분만 자름
  //split('=').slice(1).join('=') 이름 빼고 값만 (값 안에 =가 있어도 안깨지게 다시 붙임)
  //decodeURIComponent 쿠키에 넣을때 인코딩된 글자를 원래대로 돌림
  return decodeURIComponent(raw.split(';')[0].split('=').slice(1).join('='))
}

// PKCE검증
// 구글로그인을 성공하면 일회용인증코드를 주는데 중간에  탈취당하면 대신 그사람이 토큰을 받아갈수있음 이걸 막는것
//일단 무작위값을 만들어 그걸 쿠키에 숨기고 구글에 원본이 아닌 해시값을 보냄
//그리고 코드를 토큰으로 바굴떄 원본(쿠키에 숨기너)를 같이줌
//구글은 받은 원본을 해시해서 처음받은해시와 비교 같으면 토큰을줌 토큰가로채도 비밀값을 모르니 토큰으로 바꿀수없음
//이 함수는 원본(code_verifier)으로 구글에 보내는 해시(code_challenge)를 만드는 함수 (규칙은 표준 S256)
async function s256(verifier: string) {
  //SHA-256으로 해시 (결과는 32바이트)
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  //btoa 바이트를 Base64 문자열로 바꿈
  return (
    btoa(String.fromCharCode(...new Uint8Array(hash)))
      //아래 세줄은 주소(URL)에 넣어도 안깨지는 형태로 바꾸는것 (base64url)
      //+ → -
      .replace(/\+/g, '-')
      /// → _
      .replace(/\//g, '_')
      //끝에 붙는 = 제거
      .replace(/=+$/, '')
  )
}

//올바른 Google 주소로 이동하는가
describe('GET /api/v2/auth/google', () => {
  it('Google 계정 선택 화면으로 302 이동한다', async () => {
    const res = await startLogin()

    //302 리다이렉션하라고 알려주는 상태코드
    expect(res.status).toBe(302)

    //location 헤더 = 브라우저가 이동할 주소
    //! 는 값이 무조건 있다고 타입스크립트한테 알려주는것
    const location = new URL(res.headers.get('location')!)
    //주소 뒤에 붙는 ?client_id=...&scope=... 값들
    const params = location.searchParams

    //구글 로그인 주소로 가는지
    expect(location.hostname).toBe('accounts.google.com')
    //우리 앱 아이디가 들어갔는지
    expect(params.get('client_id')).toBe(env.GOOGLE_CLIENT_ID)
    //로그인 끝나고 돌아올 주소가 맞는지
    expect(params.get('redirect_uri')).toBe(env.GOOGLE_REDIRECT_URI)
    //토큰 말고 일회용 코드로 받겠다
    expect(params.get('response_type')).toBe('code')
    //openid 있어야 구글 사용자 고유번호(sub)를 받을수있음
    expect(params.get('scope')).toContain('openid')
    //매번 계정 선택 화면 띄우기 (자동로그인 방지)
    expect(params.get('prompt')).toBe('select_account')
    //PKCE 해시 방식이 S256인지
    expect(params.get('code_challenge_method')).toBe('S256')
    //toBeTruthy() 값이 비어있지 않은지만 확인
    expect(params.get('code_challenge')).toBeTruthy()
    //state 다른사이트에서 몰래 로그인 요청 보내는거 막는 값 (돌아왔을때 쿠키랑 비교)
    expect(params.get('state')).toBeTruthy()
    //nonce 구글이 준 id토큰이 이번 로그인용인지 확인하는 값 (재사용 막음)
    expect(params.get('nonce')).toBeTruthy()
  })

  it('state, code verifier, nonce를 HttpOnly 쿠키로 저장하고 주소의 값과 맞춘다', async () => {
    const res = await startLogin()
    const params = new URL(res.headers.get('location')!).searchParams

    //콜백에서 비교하려고 저장해둔 쿠키 3개 꺼내기
    const stateCookie = findCookie(res, 'google_oauth_state')
    const verifierCookie = findCookie(res, 'google_code_verifier')
    const nonceCookie = findCookie(res, 'google_oauth_nonce')

    //세 쿠키 다 같은 조건 확인
    for (const cookie of [stateCookie, verifierCookie, nonceCookie]) {
      //쿠키가 있는지
      expect(cookie).toBeDefined()
      //HttpOnly 자바스크립트로 못읽게 (스크립트로 훔쳐가는거 방지)
      expect(cookie).toMatch(/HttpOnly/i)
      //SameSite=Lax 구글에서 돌아오는 이동때는 쿠키 보내주고 다른 사이트 요청엔 안보냄
      expect(cookie).toMatch(/SameSite=Lax/i)
      //Max-Age=600 10분 지나면 자동삭제 (로그인 도중에만 필요)
      expect(cookie).toMatch(/Max-Age=600/i)
    }

    //쿠키에 저장한값 = 구글에 보낸값 이어야 콜백에서 비교가능
    expect(cookieValue(stateCookie)).toBe(params.get('state'))
    expect(cookieValue(nonceCookie)).toBe(params.get('nonce'))
    // 쿠키의 verifier로 만든 확인값이 Google에 보낸 값과 같아야 함
    expect(await s256(cookieValue(verifierCookie)!)).toBe(params.get('code_challenge'))
  })

  //일회용 값이 같으면 예측당할수있으니 매번 새로 만드는지 확인
  it('로그인을 두 번 시작하면 일회용 값이 매번 다르다', async () => {
    const first = new URL((await startLogin()).headers.get('location')!).searchParams
    const second = new URL((await startLogin()).headers.get('location')!).searchParams

    expect(first.get('state')).not.toBe(second.get('state'))
    expect(first.get('nonce')).not.toBe(second.get('nonce'))
    expect(first.get('code_challenge')).not.toBe(second.get('code_challenge'))
  })

  //it.each 배열에 있는 값마다 같은 테스트를 하나씩 돌림 (여기선 3번)
  //%s 자리에 지금 돌고있는 키 이름이 들어감
  //as const 그냥 string이 아니라 정확히 이 세 글자로 타입 고정
  it.each(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'] as const)(
    '%s가 없으면 Google로 보내지 않고 로그인 화면에 이유를 전달한다',
    async (key) => {
      //{ ...env, [key]: '' } 환경변수 다 복사하고 이번 키만 빈값으로 덮어씀
      const res = await startLogin({ ...env, [key]: '' })

      //구글이 아니라 우리 로그인 화면으로 보내고 에러 이유를 주소에 붙임
      expect(res.status).toBe(302)
      expect(res.headers.get('location')).toBe('/login?error=google_not_configured')
      //로그인 시작 안했으니 쿠키도 하나도 없어야함
      expect(res.headers.getSetCookie()).toHaveLength(0)
    },
  )
})

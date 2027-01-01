import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'

// 가입 대기 쿠키(D-074, API-02·06): 처음 온 학생이 동의하기 전 10분 동안
// "Google 확인을 마친 그 계정"임을 기억한다. 학생 줄·세션은 아직 없다(동의해야 생김).
// 값 = base64url(Google 번호) . 만료 시각(epoch ms) . HMAC-SHA256 서명 — 다른 정보는 담지 않는다.
// 서명 = 브라우저가 번호를 바꿔 남의 계정으로 가입하지 못하게(BR-105). 암호화는 하지 않는다(번호는 비밀이 아님, HttpOnly).

export const SIGNUP_TTL_MS = 10 * 60 * 1000
const MIN_SECRET_LENGTH = 32
// 이 쿠키 전용 용도 글자 — 같은 키로 다른 것을 서명해도 섞이지 않게
const PURPOSE = 'miru-signup:v1:'

export function signupCookieName(appEnv: string) {
  return appEnv === 'development' ? 'miru_signup' : '__Host-miru_signup'
}

function toBase64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function fromBase64Url(text: string) {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0))
}

// 비밀값이 없거나 짧으면 undefined → 부르는 쪽이 가입 대기를 만들지 않는다(닫힌 쪽 실패, 스펙 04 AC-1.4)
async function signingKey(env: Env) {
  const secret = env.SIGNUP_COOKIE_SECRET
  if (!secret || secret.length < MIN_SECRET_LENGTH) return undefined
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

export async function canStartSignup(env: Env) {
  return (await signingKey(env)) !== undefined
}

// 서명할 글: 용도 + 번호 조각 + 만료 시각
const payload = (subPart: string, expires: number) =>
  new TextEncoder().encode(`${PURPOSE}${subPart}.${expires}`)

export async function issueSignupCookie<E extends { Bindings: Env }>(
  c: Context<E>,
  googleSub: string,
  now: number,
) {
  const key = await signingKey(c.env)
  if (!key) return false
  const subPart = toBase64Url(new TextEncoder().encode(googleSub))
  const expires = now + SIGNUP_TTL_MS
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, payload(subPart, expires)))

  setCookie(c, signupCookieName(c.env.APP_ENV), `${subPart}.${expires}.${toBase64Url(sig)}`, {
    path: '/',
    httpOnly: true,
    secure: c.env.APP_ENV !== 'development',
    // Strict: 다른 사이트에서 시작한 요청에는 따라가지 않는다. 동의는 우리 화면에서만 보낸다
    sameSite: 'Strict',
    maxAge: SIGNUP_TTL_MS / 1000,
  })
  return true
}

// 서명이 맞고 만료 전이면 Google 번호, 아니면 undefined.
// 만료는 쿠키 Max-Age가 아니라 서명한 시각으로 본다 — 브라우저가 쿠키를 오래 붙들어도 소용없게(AC-2.2)
export async function readSignupCookie<E extends { Bindings: Env }>(c: Context<E>, now: number) {
  const value = getCookie(c, signupCookieName(c.env.APP_ENV))
  if (!value) return undefined
  const key = await signingKey(c.env)
  if (!key) return undefined

  const parts = value.split('.')
  if (parts.length !== 3) return undefined
  const [subPart, expiresText, sigPart] = parts
  const expires = Number(expiresText)
  if (!/^\d{13}$/.test(expiresText) || !(now < expires)) return undefined

  try {
    // verify는 걸리는 시간이 값에 따라 달라지지 않는다
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      fromBase64Url(sigPart),
      payload(subPart, expires),
    )
    if (!ok) return undefined
    const googleSub = new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(subPart))
    return googleSub || undefined
  } catch {
    // base64가 아닌 글자 등 — 모양이 틀린 쿠키는 없는 것과 같다
    return undefined
  }
}

export function hasSignupCookie<E extends { Bindings: Env }>(c: Context<E>) {
  return getCookie(c, signupCookieName(c.env.APP_ENV)) !== undefined
}

export function clearSignupCookie<E extends { Bindings: Env }>(c: Context<E>) {
  deleteCookie(c, signupCookieName(c.env.APP_ENV), {
    path: '/',
    secure: c.env.APP_ENV !== 'development',
  })
}

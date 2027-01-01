// 시험 도우미 — 앞으로 모든 "남의 것" 시험이 함께 쓴다(#105)
// 학생 글은 합성만(D-048-4, 모듈9 L-8): 실제 학생 말·이름을 넣지 않는다.
import { env } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { createLoginSession, csrfTokenFor, hashSessionToken } from '../src/auth/session'
import { CSRF_HEADER } from '../src/auth/require-session'
import { createDb } from '../src/db'
import { loginSessions, users } from '../src/db/schema'

export const SESSION_COOKIE = '__Host-miru_session'
export const ORIGIN = 'http://localhost:3000' // 시험 환경의 허용 주소(vitest.config)
export const db = createDb(env.DB)

// 기록·응답에서 찾기 쉬운 가짜 학생 문장(카나리, 모듈9 L-5)
export const CANARY = '카나리-합성문장-7731 아버지가 쓰러지셨을 때'

// 학생 한 명(줄 번호마다 새 Google 번호 → 시험끼리 섞이지 않음)
export async function createStudent() {
  const [user] = await db
    .insert(users)
    .values({ googleSub: `sub-${crypto.randomUUID()}`, createdAt: new Date() })
    .returning()
  return user.id
}

// 한 기기의 로그인: 쿠키와 위조 방지 값
export async function loginAs(userId: string) {
  const token = await createLoginSession(db, env, userId)
  return { userId, token, cookie: `${SESSION_COOKIE}=${token}`, csrf: await csrfTokenFor(token) }
}

export type Device = Awaited<ReturnType<typeof loginAs>>

// 학생 둘(A·B), 각자 로그인한 기기 하나
export async function twoStudents() {
  return { a: await loginAs(await createStudent()), b: await loginAs(await createStudent()) }
}

// 허용된 화면에서 보낸 쓰기 요청의 헤더(BR-110 순서를 통과하는 기본값)
export function writeHeaders(device?: Device): Record<string, string> {
  return {
    origin: ORIGIN,
    'content-type': 'application/json',
    ...(device && { cookie: device.cookie, [CSRF_HEADER]: device.csrf }),
  }
}

export async function sessionRow(token: string) {
  return db
    .select()
    .from(loginSessions)
    .where(eq(loginSessions.tokenHash, await hashSessionToken(token)))
    .get()
}

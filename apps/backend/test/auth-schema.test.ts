import { env } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createDb } from '../src/db'
import { loginSessions, users } from '../src/db/schema'

const db = createDb(env.DB)

// 원본 토큰 → SHA-256로 16진수 문자열로 다시 변환하는 함수
async function sha256(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// 가상 사용자 1명 생성
async function createUser() {
  const [user] = await db
    //users 테이블에 데이터를 넣겠다
    .insert(users)
    .values({ googleSub: `google-${crypto.randomUUID()}`, createdAt: new Date() })
    //넣은 행을 그래로 돌려줄것
    .returning()
  return user
}

// 세션 1건 생성 (원본 토큰도 함께 돌려줌)
async function createSession(userId: string) {
  const rawToken = crypto.randomUUID()
  const [session] = await db
    .insert(loginSessions)
    .values({
      userId,
      tokenHash: await sha256(rawToken),
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7), // 7일 후
      createdAt: new Date(),
    })
    .returning()
  return { session, rawToken }
}

//describe()는 관련된 테스트들을 하나의 그룹으로 묶어 주는 함수
//it()은 개별 테스트 하나를 정의하는 함수
describe('users / login_sessions 스키마', () => {
  it('같은 Google 계정 번호로 두 번 등록하면 사용자는 한 명만 남는다', async () => {
    //가짜 구글 sub생성
    const googleSub = `google-${crypto.randomUUID()}`

    //첫번쨰 사용자 저장
    await db.insert(users).values({ googleSub, createdAt: new Date() })

    //동일한 사용자 다시 지정
    //expect(실행할_비동기_작업).rejects.toThrow() 오류가 발생하는지 확인
    //.rejects	Promise가 실패하는지 확인
    //.toThrow()	오류가 발생했는지 확인
    await expect(db.insert(users).values({ googleSub, createdAt: new Date() })).rejects.toThrow()

    //데이터 베이스 조회
    const rows = await db.select().from(users).where(eq(users.googleSub, googleSub))

    //사용자가 1명인지 확인
    expect(rows).toHaveLength(1)
  })

  it('세션 두 개 중 하나만 취소하면 나머지는 유효하다', async () => {
    const user = await createUser()
    //피씨 와 폰이라는 변수가 생기고 각각 넣음
    const { session: pc } = await createSession(user.id)
    const { session: phone } = await createSession(user.id)

    //pc세션만폐기
    await db.update(loginSessions).set({ revokedAt: new Date() }).where(eq(loginSessions.id, pc.id))

    const [pcAfter] = await db.select().from(loginSessions).where(eq(loginSessions.id, pc.id))
    const [phoneAfter] = await db.select().from(loginSessions).where(eq(loginSessions.id, phone.id))

    //피씨에는 폐기 시간이 존재해야하고 스마트폰은 폐기를 안해야하니null이여함
    expect(pcAfter.revokedAt).not.toBeNull()
    expect(phoneAfter.revokedAt).toBeNull()
  })

  //스키마에 왜래키를 만들어둬서 만들수없는걸 진짜 그런지 확인
  it('없는 사용자 번호로는 세션을 만들 수 없다', async () => {
    await expect(createSession('no-such-user')).rejects.toThrow()
  })

  it('DB에는 원본 토큰 없이 해시만 저장된다', async () => {
    const user = await createUser()
    const { rawToken } = await createSession(user.id)

    // drizzle을 거치지 않고 실제 저장된 행 전체를 확인
    const { results } = await env.DB.prepare('SELECT * FROM login_sessions WHERE user_id = ?')
      .bind(user.id)
      .all()

    expect(JSON.stringify(results)).not.toContain(rawToken)
    expect(results[0].token_hash).toBe(await sha256(rawToken))
  })
})

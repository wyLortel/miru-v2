// 로그아웃 경로 · 모든 기기 로그아웃 (스펙 11, API-03·04).
// 진짜 로컬 D1에서 세션 줄의 끊은 시각까지 본다(I6, DC-22).
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import app from '../src/index'
import { CSRF_HEADER } from '../src/auth/require-session'
import {
  ORIGIN,
  SESSION_COOKIE,
  createStudent,
  loginAs,
  sessionRow,
  writeHeaders,
  type Device,
} from './helpers'

const LOGOUT = '/api/v2/auth/logout'
const LOGOUT_ALL = '/api/v2/auth/logout-all'
const CLEAR_SITE_DATA = '"cache", "cookies", "storage"'

// 본문 없는 쓰기도 JSON 헤더를 붙인다(BR-110 415) — 화면 apiWrite와 같게
function post(path: string, headers: Record<string, string>) {
  return app.request(
    path,
    { method: 'POST', headers: { 'content-type': 'application/json', ...headers } },
    env,
  )
}

function getMe(device: Device) {
  return app.request('/api/v2/me', { headers: { cookie: device.cookie } }, env)
}

function clearedSessionCookie(res: Response) {
  return res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`))
}

// 한 학생이 세 기기에 로그인
async function threeDevices() {
  const userId = await createStudent()
  return {
    userId,
    pc: await loginAs(userId),
    phone: await loginAs(userId),
    lab: await loginAs(userId),
  }
}

describe('이 기기 로그아웃 (API-03)', () => {
  it('[AC-11.1] 이 기기 로그아웃은 /auth/logout이고 옛 /logout은 404다', async () => {
    const device = await loginAs(await createStudent())

    const old = await post('/api/v2/logout', writeHeaders(device))
    expect(old.status).toBe(404)
    expect(await old.json()).toMatchObject({ error: { code: 'NOT_FOUND' } })
    // 옛 경로는 아무것도 끊지 않는다
    expect((await sessionRow(device.token))?.revokedAt).toBeNull()

    const res = await post(LOGOUT, writeHeaders(device))
    expect(res.status).toBe(204)
    expect((await sessionRow(device.token))?.revokedAt).toBeInstanceOf(Date)
  })

  it('[AC-11.2] 이 기기 로그아웃 204는 쿠키와 사이트 저장소를 지우게 하고 다른 기기는 그대로다', async () => {
    const { pc, phone } = await threeDevices()

    const res = await post(LOGOUT, writeHeaders(pc))

    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
    expect(clearedSessionCookie(res)).toMatch(/Max-Age=0/i)
    expect(res.headers.get('clear-site-data')).toBe(CLEAR_SITE_DATA)
    expect((await getMe(pc)).status).toBe(401)
    expect((await getMe(phone)).status).toBe(200)
    expect((await sessionRow(phone.token))?.revokedAt).toBeNull()
  })
})

describe('모든 기기 로그아웃 (API-04)', () => {
  it('[AC-11.3] 모든 기기 로그아웃 뒤 다른 기기의 세션도 401이다', async () => {
    const { pc, phone, lab } = await threeDevices()

    const res = await post(LOGOUT_ALL, writeHeaders(phone))

    expect(res.status).toBe(204)
    for (const device of [pc, phone, lab]) {
      // 이유까지: 세 줄 모두 끊은 시각이 찍혔다(지우지 않음, 스펙 11 정한 것 2)
      expect((await sessionRow(device.token))?.revokedAt).toBeInstanceOf(Date)
      expect((await getMe(device)).status).toBe(401)
    }
  })

  it('[AC-11.4] 모든 기기 로그아웃 응답은 204이고 쿠키와 사이트 저장소를 지우게 한다', async () => {
    const { pc } = await threeDevices()

    const res = await post(LOGOUT_ALL, writeHeaders(pc))

    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
    expect(clearedSessionCookie(res)).toMatch(/Max-Age=0/i)
    expect(res.headers.get('clear-site-data')).toBe(CLEAR_SITE_DATA)
    expect(res.headers.get('cache-control')).toMatch(/no-store/)
  })

  it('[AC-11.5] 모든 기기 로그아웃은 다른 학생의 세션을 끊지 않는다', async () => {
    const mine = await threeDevices()
    const other = await loginAs(await createStudent())
    const otherSecond = await loginAs(other.userId)

    expect((await post(LOGOUT_ALL, writeHeaders(mine.pc))).status).toBe(204)

    for (const device of [other, otherSecond]) {
      expect((await sessionRow(device.token))?.revokedAt).toBeNull()
      expect((await getMe(device)).status).toBe(200)
    }
  })

  it('[AC-11.6] 세션이 없거나 이미 모두 끊었으면 모든 기기 로그아웃은 401이다', async () => {
    const { pc, phone } = await threeDevices()

    const noCookie = await post(LOGOUT_ALL, writeHeaders())
    expect(noCookie.status).toBe(401)
    expect(await noCookie.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } })

    expect((await post(LOGOUT_ALL, writeHeaders(pc))).status).toBe(204)
    // 같은 요청을 다시 보내도(이미 끊긴 세션) 401, 다른 기기 쿠키로도 401
    const again = await post(LOGOUT_ALL, writeHeaders(pc))
    expect(again.status).toBe(401)
    expect(await again.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } })
    expect(again.headers.get('clear-site-data')).toBe(CLEAR_SITE_DATA) // 세션 쿠키를 가져왔으니(D-045-6)
    const otherDevice = await post(LOGOUT_ALL, writeHeaders(phone))
    expect(otherDevice.status).toBe(401)
    expect(await otherDevice.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } })
  })

  describe('[AC-11.7] 위조 방지 값이 없거나 다른 출처면 403이고 어떤 세션도 끊기지 않는다', () => {
    it.each<[string, (d: Device, other: Device) => Record<string, string>]>([
      ['Origin 없음', (d) => ({ cookie: d.cookie, [CSRF_HEADER]: d.csrf })],
      [
        '다른 사이트 Origin',
        (d) => ({ cookie: d.cookie, origin: 'https://evil.example', [CSRF_HEADER]: d.csrf }),
      ],
      ['위조 방지 값 없음', (d) => ({ cookie: d.cookie, origin: ORIGIN })],
      ['위조 방지 값 틀림', (d) => ({ cookie: d.cookie, origin: ORIGIN, [CSRF_HEADER]: 'wrong' })],
      [
        '같은 학생 다른 기기의 위조 방지 값',
        (d, other) => ({ cookie: d.cookie, origin: ORIGIN, [CSRF_HEADER]: other.csrf }),
      ],
    ])('[AC-11.7] %s', async (_, headersFor) => {
      const { pc, phone, lab } = await threeDevices()

      const res = await post(LOGOUT_ALL, headersFor(pc, phone))

      expect(res.status).toBe(403)
      expect(await res.json()).toMatchObject({ error: { code: 'FORBIDDEN' } })
      expect(res.headers.getSetCookie()).toHaveLength(0)
      expect(res.headers.get('clear-site-data')).toBeNull()
      for (const device of [pc, phone, lab]) {
        expect((await sessionRow(device.token))?.revokedAt).toBeNull()
        expect((await getMe(device)).status).toBe(200)
      }
    })
  })
})

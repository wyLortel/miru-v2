// 탈퇴 API-25 (스펙 10) — 진짜 로컬 D1에서(DC-22, I6).
// "모든 학생 표"는 손으로 적지 않고 DB에서 읽는다: 학생 번호 칸(user_id)이 있는 표 + users.
// 새 표가 생기면 이 시험이 그 표도 센다(설계 5-9 마지막 줄, BR-511).
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import app from '../src/index'
import { CSRF_HEADER } from '../src/auth/require-session'
import { SESSION_COOKIE, loginAs, sessionRow, writeHeaders, type Device } from './helpers'
import { DB, count, fullStudent, run } from './rows'

// 학생 번호가 없는 표 — 탈퇴와 관계없다(05 14절). 새 표가 여기에도 학생 표에도 없으면 빨개진다(리뷰 [1]):
// 학생 줄을 user_id 없이 부모 외래 키로만 가리키는 표가 생기면, 학생 표로 세지 않은 채 지나가지 않게.
const NOT_STUDENT_TABLES = [
  'ai_usage_total',
  'd1_migrations',
  'daily_counts',
  'key_canaries',
  'ops_heartbeat',
  'settings',
]

async function allTables() {
  const { results } = await DB.prepare(
    `SELECT name FROM pragma_table_list
     WHERE schema = 'main' AND type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'`,
  ).all<{ name: string }>()
  return results.map((r) => r.name).sort()
}

// 학생 번호 칸을 가진 표 전부(주인 칸 이름: users는 id, 나머지는 user_id)
async function ownedTables() {
  const owned: string[] = []
  for (const name of await allTables()) {
    const { results: cols } = await DB.prepare(`SELECT name FROM pragma_table_info(?)`)
      .bind(name)
      .all<{ name: string }>()
    if (cols.some((c) => c.name === 'user_id')) owned.push(name)
  }
  return ['users', ...owned]
}
const ownerCol = (table: string) => (table === 'users' ? 'id' : 'user_id')

// 표마다 그 학생의 줄 수
async function rowsOf(userId: string) {
  const tables = await ownedTables()
  const counts = await Promise.all(tables.map((t) => count(t, `${ownerCol(t)} = ?`, userId)))
  return Object.fromEntries(tables.map((t, i) => [t, counts[i]]))
}

// 표마다 전체 줄 수
async function totals(tables: string[]) {
  const counts = await Promise.all(tables.map((t) => count(t)))
  return Object.fromEntries(tables.map((t, i) => [t, counts[i]]))
}

// 표마다 그 학생 줄의 칸 값 전부(줄 수가 같아도 값이 바뀌면 다르다, 리뷰 [3])
async function contentsOf(userId: string) {
  const out: Record<string, string[]> = {}
  for (const t of await ownedTables()) {
    const { results } = await DB.prepare(`SELECT * FROM ${t} WHERE ${ownerCol(t)} = ?`)
      .bind(userId)
      .all()
    out[t] = results.map((r) => JSON.stringify(r)).sort()
  }
  return out
}

function deleteMe(headers: Record<string, string>) {
  return app.request('/api/v2/me', { method: 'DELETE', headers }, env)
}

function getMe(device: Device) {
  return app.request('/api/v2/me', { headers: { cookie: device.cookie } }, env)
}

describe('DELETE /api/v2/me (스펙 10)', () => {
  it('[AC-10.1] 탈퇴하면 모든 학생 표에서 그 학생 줄이 0개다', async () => {
    const u = await fullStudent()
    const pc = await loginAs(u)

    // 시험이 헛돌지 않게: 표 목록이 비지 않았고, 합성 학생이 모든 표에 줄을 가졌다.
    // 새 표가 생겼는데 fullStudent가 그 표에 줄을 넣지 않으면 여기서 빨개진다 → rows.ts에 더한다.
    const before = await rowsOf(u)
    expect(Object.keys(before)).toEqual(
      expect.arrayContaining(['users', 'login_sessions', 'talks', 'talk_messages', 'answers']),
    )
    expect(Object.entries(before).filter(([, n]) => n === 0)).toEqual([])
    const totalBefore = await totals(Object.keys(before))

    const res = await deleteMe(writeHeaders(pc))

    expect(res.status).toBe(204)
    const after = await rowsOf(u)
    expect(after).toEqual(Object.fromEntries(Object.keys(before).map((t) => [t, 0])))
    // 주인 칸만 비우고(SET NULL) 글은 남기는 표가 생겨도 잡는다: 줄이 정말 그만큼 줄었다(리뷰 [1])
    const totalAfter = await totals(Object.keys(before))
    expect(
      Object.fromEntries(Object.keys(before).map((t) => [t, totalBefore[t] - totalAfter[t]])),
    ).toEqual(before)
  })

  it('[AC-10.1] 모든 표는 학생 표이거나 학생 번호 없는 표로 나뉜다', async () => {
    const owned = await ownedTables()
    const all = await allTables()
    expect(all.filter((t) => !owned.includes(t) && !NOT_STUDENT_TABLES.includes(t))).toEqual([])
    // 학생 번호 없는 표 목록이 낡지 않게: 목록의 표는 모두 있고, 학생 번호 칸이 없다
    expect(NOT_STUDENT_TABLES.filter((t) => !all.includes(t) || owned.includes(t))).toEqual([])
  })

  it('[AC-10.2] 탈퇴한 학생의 다른 기기 세션도 401이다', async () => {
    const u = await fullStudent()
    const pc = await loginAs(u)
    const phone = await loginAs(u)
    expect((await getMe(phone)).status).toBe(200)

    expect((await deleteMe(writeHeaders(pc))).status).toBe(204)

    const res = await getMe(phone)
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } })
    // 끊김 표시가 아니라 세션 줄 자체가 없다(BR-510)
    expect(await sessionRow(phone.token)).toBeUndefined()
    expect(await sessionRow(pc.token)).toBeUndefined()
  })

  it('[AC-10.3] 다른 학생의 줄은 그대로다', async () => {
    const u1 = await fullStudent()
    const u2 = await fullStudent()
    const other = await loginAs(u2)
    await run(
      `INSERT INTO ai_usage_total (day_kst, count) VALUES ('2027-01-02', 3) ON CONFLICT(day_kst) DO UPDATE SET count = 3`,
    )
    const before2 = await contentsOf(u2)

    expect((await deleteMe(writeHeaders(await loginAs(u1)))).status).toBe(204)

    expect(await contentsOf(u2)).toEqual(before2)
    expect((await getMe(other)).status).toBe(200)
    // 학생 번호가 없는 전체 호출 수는 그대로(탈퇴로 전체 한도가 열리지 않음, 5-9)
    expect(await count('ai_usage_total', "day_kst = '2027-01-02' AND count = 3")).toBe(1)
    const { results } = await DB.prepare(`SELECT * FROM pragma_foreign_key_check`).all()
    expect(results).toEqual([])
  })

  it('[AC-10.4] 탈퇴 응답은 204이고 쿠키와 사이트 저장소를 지우게 한다', async () => {
    const device = await loginAs(await fullStudent())

    const res = await deleteMe(writeHeaders(device))

    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
    expect(res.headers.get('clear-site-data')).toBe('"cache", "cookies", "storage"')
    const cleared = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`))
    expect(cleared).toMatch(/Max-Age=0/i)
    expect(res.headers.get('cache-control')).toMatch(/no-store/)
  })

  it('[AC-10.5] 탈퇴를 다시 보내면 401이다', async () => {
    const device = await loginAs(await fullStudent())
    expect((await deleteMe(writeHeaders(device))).status).toBe(204)

    const again = await deleteMe(writeHeaders(device))

    expect(again.status).toBe(401)
    expect(await again.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } })
    // 브라우저가 쿠키를 못 지웠어도 다시 지우게 한다(requireSession의 401, C-07)
    expect(again.headers.get('clear-site-data')).toBe('"cache", "cookies", "storage"')
  })

  it('[AC-10.6] 위조 방지 값이 없거나 다른 출처면 403, JSON 헤더가 없으면 415이고 아무 줄도 지워지지 않는다', async () => {
    const u = await fullStudent()
    const device = await loginAs(u)
    const stranger = await loginAs(await fullStudent())
    const before = await rowsOf(u)

    const noCsrf = await deleteMe({ ...writeHeaders(), cookie: device.cookie })
    const otherCsrf = await deleteMe({ ...writeHeaders(device), [CSRF_HEADER]: stranger.csrf })
    const otherOrigin = await deleteMe({ ...writeHeaders(device), origin: 'https://evil.example' })

    // 본문 없는 DELETE도 JSON 헤더가 없으면 415(BR-110 순서, 리뷰 [4]) — 화면이 헤더를 빠뜨려도 지우지 않는다
    const { 'content-type': _, ...noJson } = writeHeaders(device)
    const noContentType = await deleteMe(noJson)

    for (const res of [noCsrf, otherCsrf, otherOrigin]) {
      expect(res.status).toBe(403)
      expect(await res.json()).toMatchObject({ error: { code: 'FORBIDDEN' } })
    }
    expect(noContentType.status).toBe(415)
    expect(await noContentType.json()).toMatchObject({ error: { code: 'UNSUPPORTED_MEDIA_TYPE' } })
    expect(await rowsOf(u)).toEqual(before)
    expect((await getMe(device)).status).toBe(200)
  })

  it('[AC-10.7] 동의서 판이 옛것인 학생도 탈퇴할 수 있다', async () => {
    const u = await fullStudent() // 합성 학생의 동의 판은 'v1'(지금 판이 아님)
    const device = await loginAs(u)
    expect(await (await getMe(device)).json()).toMatchObject({ consent: 'outdated' })

    expect((await deleteMe(writeHeaders(device))).status).toBe(204)
    expect(await count('users', 'id = ?', u)).toBe(0)
  })
})

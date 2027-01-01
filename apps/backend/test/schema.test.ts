// 1차 표와 "DB가 거절해야 하는 것"(스펙 03, 05 15-2·15-3) — 진짜 로컬 D1에서(DC-22).
// 거절 여부만 보지 않고 거절한 규칙(CHECK·FOREIGN KEY·UNIQUE·STRICT·NOT NULL)까지 본다:
// 다른 이유로 실패해도 통과하는 시험은 아무것도 지키지 않는다.
// 학생 글은 합성만(D-048-4). 암호문 칸에는 꼴만 맞춘 가짜 값을 넣는다.
import { env } from 'cloudflare:workers'
import { is } from 'drizzle-orm'
import { SQLiteTable, getTableConfig } from 'drizzle-orm/sqlite-core'
import { describe, expect, it } from 'vitest'
import * as schema from '../src/db/schema'

const DB = env.DB
const T0 = 1_767_000_000_000 // epoch ms(DC-32)

const uuid = () => crypto.randomUUID()
// 'v1:' + base64url 38자 = 41자(평문 0바이트, 05 14절 하한)
const enc = (extra = 0) => 'v1:' + 'A'.repeat(38 + extra)

const run = (sql: string, ...args: unknown[]) =>
  DB.prepare(sql)
    .bind(...args)
    .run()

async function rejected(p: Promise<unknown>, rule: RegExp) {
  await expect(p).rejects.toThrow(rule)
}
// D1 메시지에는 걸린 CHECK 식·UNIQUE 칸이 들어간다 → 어느 칸의 규칙이 막았는지까지 본다(#106 리뷰 [6]).
// 도우미 기본값이 다른 규칙에 걸리게 바뀌어도 엉뚱한 이유로 초록이 되지 않는다. FK 메시지에는 칸이 없다.
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const CHECK = (expr: string) => new RegExp(`CHECK constraint failed: ${esc(expr)}`)
const ENC = (col: string) => CHECK(`${col} GLOB 'v[1-9]*:*'`)
const FK = /FOREIGN KEY constraint failed/
const UNIQUE = (cols: string) => new RegExp(`UNIQUE constraint failed: ${esc(cols)}`)

async function count(table: string, where = '1=1', ...args: unknown[]) {
  const row = await DB.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`)
    .bind(...args)
    .first<{ n: number }>()
  return row!.n
}

// ───── 합성 줄 만들기 ─────
async function student() {
  const id = uuid()
  await run(
    `INSERT INTO users (id, google_sub, ai_consent_version, ai_consent_at, created_at) VALUES (?, ?, 'v1', ?, ?)`,
    id,
    `sub-${id}`,
    T0,
    T0,
  )
  return id
}

async function talk(userId: string, over: Record<string, unknown> = {}) {
  const row = {
    id: uuid(),
    user_id: userId,
    question_code: `q_${uuid().slice(0, 8)}`,
    kind: 'explore',
    target_sentence_id: null,
    scene_id: null,
    question_version: 1,
    prompt_version: 1,
    created_at: T0,
    ...over,
  }
  const cols = Object.keys(row)
  await run(
    `INSERT INTO talks (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    ...Object.values(row),
  )
  return row.id as string
}

async function message(talkId: string, userId: string, over: Record<string, unknown> = {}) {
  const row = {
    id: uuid(),
    talk_id: talkId,
    user_id: userId,
    position: 0,
    role: 'student',
    body_enc: enc(4),
    client_send_id: uuid(),
    created_at: T0,
    ...over,
  }
  const cols = Object.keys(row)
  await run(
    `INSERT INTO talk_messages (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    ...Object.values(row),
  )
  return row.id as string
}

const aiReply = (talkId: string, userId: string, replyTo: string) =>
  message(talkId, userId, {
    role: 'ai',
    client_send_id: null,
    ai_kind: 'reply',
    reply_to: replyTo,
    position: 1,
  })

async function answer(userId: string, questionCode = `q_${uuid().slice(0, 8)}`) {
  const id = uuid()
  await run(
    `INSERT INTO answers (id, user_id, question_code, created_at) VALUES (?, ?, ?, ?)`,
    id,
    userId,
    questionCode,
    T0,
  )
  return id
}

async function sentence(answerId: string, userId: string) {
  const id = uuid()
  await run(
    `INSERT INTO answer_sentences (id, answer_id, user_id, slot_key, position, body_enc, question_version, prompt_version, created_at)
     VALUES (?, ?, ?, 'episode', 0, ?, 1, 1, ?)`,
    id,
    answerId,
    userId,
    enc(4),
    T0,
  )
  return id
}

async function draft(userId: string, over: Record<string, unknown> = {}) {
  const row = {
    id: uuid(),
    user_id: userId,
    question_code: 'q_draft',
    slot_key: 'episode',
    position: 0,
    body_enc: enc(4),
    source_message_id: null,
    source_fragment_no: null,
    question_version: 1,
    prompt_version: 1,
    created_at: T0,
    ...over,
  }
  const cols = Object.keys(row)
  await run(
    `INSERT INTO slot_drafts (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    ...Object.values(row),
  )
  return row.id as string
}

const FIRST_TABLES = [
  'users',
  'login_sessions',
  'talks',
  'talk_messages',
  'talk_slot_states',
  'slot_drafts',
  'answers',
  'answer_sentences',
  'graph_scenes',
  'graph_reflections',
  'ai_usage',
  'ai_usage_total',
  'daily_counts',
  'key_canaries',
  'ops_heartbeat',
  'settings',
]

describe('마이그레이션 (스펙 03 1절)', () => {
  it('[AC-1.1] 마이그레이션을 적용하면 1차 표 16개가 모두 STRICT로 있다', async () => {
    const { results } = await DB.prepare(
      `SELECT name, strict FROM pragma_table_list WHERE schema = 'main' AND type = 'table'`,
    ).all<{ name: string; strict: number }>()
    const byName = new Map(results.map((r) => [r.name, r.strict]))
    for (const table of FIRST_TABLES)
      expect({ table, strict: byName.get(table) }).toEqual({ table, strict: 1 })
  })

  // SQL은 손으로, schema.ts는 타입용으로 따로 쓴다(스펙 03 정한 것 4) → 둘이 어긋나면 여기서 빨개진다.
  // 이름만 보면 NOT NULL·타입이 달라도 통과하므로 셋 다 비교한다.
  it('[AC-1.2] schema.ts의 표와 칸 이름·타입·NOT NULL이 진짜 D1과 같다', async () => {
    const tables = Object.values(schema)
      .filter((v) => typeof v === 'object' && v !== null && is(v, SQLiteTable))
      .map((t) => getTableConfig(t as SQLiteTable))
    expect(tables.map((t) => t.name).sort()).toEqual([...FIRST_TABLES].sort())
    for (const t of tables) {
      const { results } = await DB.prepare(
        `SELECT name, type, "notnull" AS nn FROM pragma_table_info(?)`,
      )
        .bind(t.name)
        .all<{ name: string; type: string; nn: number }>()
      const inDb = results
        .map((r) => `${r.name} ${r.type.toLowerCase()} ${r.nn ? 'not null' : 'null'}`)
        .sort()
      const inTs = t.columns
        .map((c) => `${c.name} ${c.getSQLType()} ${c.notNull ? 'not null' : 'null'}`)
        .sort()
      expect({ table: t.name, cols: inTs }).toEqual({ table: t.name, cols: inDb })
    }
  })

  it('[AC-1.3] 처음 settings는 꺼진 스위치 한 줄이고 ops_heartbeat는 세 줄이다', async () => {
    const { results: settings } = await DB.prepare(
      `SELECT id, ai_calls_enabled FROM settings`,
    ).all()
    expect(settings).toEqual([{ id: 1, ai_calls_enabled: 0 }])
    const { results: jobs } = await DB.prepare(`SELECT job FROM ops_heartbeat ORDER BY job`).all<{
      job: string
    }>()
    expect(jobs.map((j) => j.job)).toEqual(['ai_auth_error', 'cleanup', 'daily'])
  })
})

describe('DB가 거절해야 하는 것 (스펙 03 2절, 05 15-2)', () => {
  it('[AC-2.1] 학생 글 칸에 평문을 넣으면 DB가 거절한다', async () => {
    const u = await student()
    const t = await talk(u)
    await rejected(message(t, u, { body_enc: '엄마랑 싸운 이야기' }), ENC('body_enc')) // R1
    await rejected(
      message(t, u, { body_enc: 'v1:hello world this is plain text padding' }),
      ENC('body_enc'),
    ) // R2 띄어쓰기
    expect(await count('talk_messages', 'talk_id = ?', t)).toBe(0)
  })

  it('[AC-2.2] 패딩·표준 base64·40자 암호문은 거절하고 41자는 받는다', async () => {
    const u = await student()
    const t = await talk(u)
    await rejected(message(t, u, { body_enc: enc(2) + '==' }), ENC('body_enc'))
    await rejected(message(t, u, { body_enc: enc(2) + '+/' }), ENC('body_enc'))
    await rejected(message(t, u, { body_enc: enc(-1) }), ENC('body_enc')) // 40자
    await message(t, u, { body_enc: enc() }) // 41자
    expect(await count('talk_messages', 'talk_id = ?', t)).toBe(1)
  })

  it('[AC-2.3] 다른 대화의 학생 말을 가리키는 AI 답은 DB가 거절한다', async () => {
    const u = await student()
    const t1 = await talk(u)
    const t2 = await talk(u)
    const m1 = await message(t1, u)
    await rejected(aiReply(t2, u, m1), FK) // R3: (talk_id, reply_to) 복합 FK
    expect(await count('talk_messages', 'talk_id = ?', t2)).toBe(0)
  })

  it('[AC-2.4] 부모 대화와 주인이 다른 말은 DB가 거절한다', async () => {
    const u1 = await student()
    const u2 = await student()
    const t = await talk(u1)
    await rejected(message(t, u2), FK) // R4: (talk_id, user_id) 복합 FK
    expect(await count('talk_messages', 'talk_id = ?', t)).toBe(0)
  })

  it('[AC-2.5] 같은 대화에 같은 전송 번호로 학생 말을 두 번 넣으면 DB가 거절한다', async () => {
    const u = await student()
    const t = await talk(u)
    const send = uuid()
    await message(t, u, { client_send_id: send })
    await rejected(
      message(t, u, { client_send_id: send, position: 1 }),
      UNIQUE('talk_messages.talk_id, talk_messages.client_send_id'),
    ) // R5 UK②
    expect(await count('talk_messages', 'talk_id = ?', t)).toBe(1)
  })

  it('[AC-2.6] 같은 학생 말에 AI 답을 두 개 넣으면 DB가 거절한다', async () => {
    const u = await student()
    const t = await talk(u)
    const m = await message(t, u)
    await aiReply(t, u, m)
    await rejected(aiReply(t, u, m), UNIQUE('talk_messages.talk_id, talk_messages.reply_to')) // R6 UK③
    expect(await count('talk_messages', "talk_id = ? AND role = 'ai'", t)).toBe(1)
  })

  it('[AC-2.7] 시각 칸에 초 단위 값이나 ISO 글자를 넣으면 DB가 거절한다', async () => {
    const u = await student()
    await rejected(talk(u, { created_at: 1_765_119_500 }), CHECK('created_at >= 1600000000000')) // R7 초
    await rejected(
      talk(u, { created_at: '2026-12-24T15:00:00Z' }),
      /cannot store TEXT value in INTEGER column/,
    ) // R8 STRICT
    expect(await count('talks', 'user_id = ?', u)).toBe(0)
  })

  it('[AC-2.8] 탐색 대화에 되묻기 대상을 넣으면 DB가 거절한다', async () => {
    const u = await student()
    const s = await sentence(await answer(u), u)
    await rejected(
      talk(u, { kind: 'explore', target_sentence_id: s }),
      CHECK("(kind = 'probe') = (target_sentence_id IS NOT NULL)"),
    ) // R10
    expect(await count('talks', 'user_id = ?', u)).toBe(0)
  })

  it('[AC-2.9] settings에 두 번째 줄을 넣으면 DB가 거절한다', async () => {
    await rejected(
      run(`INSERT INTO settings (id, ai_calls_enabled) VALUES (2, 1)`),
      CHECK('id = 1'),
    ) // R11
    expect(await count('settings')).toBe(1)
  })

  it('[AC-2.10] 다른 학생의 문장을 되묻기 대상으로 삼으면 DB가 거절한다', async () => {
    const u1 = await student()
    const u2 = await student()
    const s2 = await sentence(await answer(u2), u2)
    await rejected(talk(u1, { kind: 'probe', target_sentence_id: s2 }), FK) // S4: (target_sentence_id, user_id) 복합 FK
    expect(await count('talks', 'user_id = ?', u1)).toBe(0)
  })

  it('[AC-2.11] 전송 번호 칸에 아무 글이나 대문자 UUID를 넣으면 DB가 거절한다', async () => {
    const u = await student()
    const t = await talk(u)
    await rejected(
      message(t, u, { client_send_id: 'my secret story' }),
      CHECK('client_send_id IS NULL OR'),
    ) // R13
    await rejected(
      message(t, u, { client_send_id: uuid().toUpperCase() }),
      CHECK('client_send_id IS NULL OR'),
    )
    expect(await count('talk_messages', 'talk_id = ?', t)).toBe(0)
  })

  it('[AC-2.12] turn_kind에 띄어쓰기·대문자 값을 넣으면 DB가 거절한다', async () => {
    const u = await student()
    const t = await talk(u)
    const m = await message(t, u)
    await rejected(
      message(t, u, {
        role: 'ai',
        client_send_id: null,
        ai_kind: 'reply',
        reply_to: m,
        position: 1,
        turn_kind: 'Bad Value',
      }),
      CHECK('turn_kind IS NULL OR'),
    ) // R14
    expect(await count('talk_messages', "talk_id = ? AND role = 'ai'", t)).toBe(0)
  })

  it('[AC-2.13] 새 학생 줄에 이메일을 넣으면 DB가 거절한다', async () => {
    const id = uuid()
    await rejected(
      run(
        `INSERT INTO users (id, google_sub, email, ai_consent_version, ai_consent_at, created_at) VALUES (?, ?, 'a@example.com', 'v1', ?, ?)`,
        id,
        `sub-${id}`,
        T0,
        T0,
      ),
      CHECK('email IS NULL'),
    ) // R15
    expect(await count('users', 'id = ?', id)).toBe(0)
  })

  it('[AC-2.14] 같은 학생·문항에 대화를 두 개 넣으면 DB가 거절한다', async () => {
    const u = await student()
    await talk(u, { question_code: 'q_self_pr' })
    await rejected(talk(u, { question_code: 'q_self_pr' }), UNIQUE("index 'uk_talks_q'")) // UK① — 종류가 달라도
    const s = await sentence(await answer(u, 'q_self_pr'), u)
    await rejected(
      talk(u, { question_code: 'q_self_pr', kind: 'probe', target_sentence_id: s }),
      UNIQUE("index 'uk_talks_q'"),
    )
    expect(await count('talks', "user_id = ? AND question_code = 'q_self_pr'", u)).toBe(1)

    // 그래프 장면 대화는 장면마다 하나(ifnull(scene_id, ''))
    const scene = uuid()
    await run(
      `INSERT INTO graph_scenes (id, user_id, point_enc, client_send_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
      scene,
      u,
      enc(4),
      uuid(),
      T0,
      T0,
    )
    const sceneTalk = { question_code: 'graph_scene', kind: 'scene', scene_id: scene }
    await talk(u, sceneTalk)
    await rejected(talk(u, sceneTalk), UNIQUE("index 'uk_talks_q'"))
    expect(await count('talks', 'scene_id = ?', scene)).toBe(1)
  })

  it('[AC-2.15] 같은 학생·문항에 답변을 두 개 넣으면 DB가 거절한다', async () => {
    const u = await student()
    await answer(u, 'q_motive')
    await rejected(answer(u, 'q_motive'), UNIQUE('answers.user_id, answers.question_code')) // UK④
    expect(await count('answers', "user_id = ? AND question_code = 'q_motive'", u)).toBe(1)
  })

  it('[AC-2.16] 동의 판·시각 없이 학생 줄을 넣으면 DB가 거절한다', async () => {
    const id = uuid()
    await rejected(
      run(`INSERT INTO users (id, google_sub, created_at) VALUES (?, ?, ?)`, id, `sub-${id}`, T0),
      /NOT NULL constraint failed: users\.ai_consent_version/,
    )
    await rejected(
      run(
        `INSERT INTO users (id, google_sub, ai_consent_version, ai_consent_at, created_at) VALUES (?, ?, '', ?, ?)`,
        id,
        `sub-${id}`,
        T0,
        T0,
      ),
      CHECK("ai_consent_version <> ''"),
    )
    // 동의 시각도 초 단위면 거절(DC-32)
    await rejected(
      run(
        `INSERT INTO users (id, google_sub, ai_consent_version, ai_consent_at, created_at) VALUES (?, ?, 'v1', ?, ?)`,
        id,
        `sub-${id}`,
        1_767_000_000,
        T0,
      ),
      CHECK('ai_consent_at >= 1600000000000'),
    )
    expect(await count('users', 'id = ?', id)).toBe(0)
  })

  it('[AC-2.17] 대화·답변 표에는 상태 칸이 없다', async () => {
    for (const table of ['talks', 'answers', 'answer_sentences', 'slot_drafts']) {
      const { results } = await DB.prepare(`SELECT name FROM pragma_table_info(?)`)
        .bind(table)
        .all<{ name: string }>()
      expect(results.map((r) => r.name).filter((n) => /state|status/.test(n))).toEqual([])
    }
  })
})

describe('지우기 (스펙 03 3절, 05 15-3)', () => {
  // 학생 한 명이 가진 모든 종류의 줄
  async function fullStudent() {
    const u = await student()
    await run(
      `INSERT INTO login_sessions (id, user_id, token_hash, expires_at, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?)`,
      uuid(),
      u,
      'a'.repeat(64 - 36) + uuid().replaceAll('-', '').padEnd(36, '0'),
      T0 + 1000,
      T0,
      T0,
    )
    const a = await answer(u)
    const s = await sentence(a, u)
    const t = await talk(u)
    const m = await message(t, u)
    await aiReply(t, u, m)
    await run(
      `INSERT INTO talk_slot_states (talk_id, slot_key, user_id) VALUES (?, 'episode', ?)`,
      t,
      u,
    )
    await draft(u, { source_message_id: m, source_fragment_no: 0 })
    await talk(u, { kind: 'probe', target_sentence_id: s })
    const scene = uuid()
    await run(
      `INSERT INTO graph_scenes (id, user_id, point_enc, client_send_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
      scene,
      u,
      enc(4),
      uuid(),
      T0,
      T0,
    )
    await talk(u, { question_code: 'graph_scene', kind: 'scene', scene_id: scene })
    await draft(u, { question_code: 'graph_scene', scene_id: scene })
    await run(
      `INSERT INTO graph_reflections (id, user_id, kind, body_enc, created_at, updated_at) VALUES (?, ?, 'rise', ?, ?, ?)`,
      uuid(),
      u,
      enc(4),
      T0,
      T0,
    )
    await run(`INSERT INTO ai_usage (user_id, day_kst, count) VALUES (?, '2027-01-01', 3)`, u)
    return u
  }

  const OWNED = [
    'users',
    'login_sessions',
    'talks',
    'talk_messages',
    'talk_slot_states',
    'slot_drafts',
    'answers',
    'answer_sentences',
    'graph_scenes',
    'graph_reflections',
    'ai_usage',
  ]
  const ownerCol = (table: string) => (table === 'users' ? 'id' : 'user_id')

  it('[AC-3.1] 학생을 지우면 그 학생의 모든 표 줄이 0개가 된다', async () => {
    const u1 = await fullStudent()
    const u2 = await fullStudent()
    await run(
      `INSERT INTO ai_usage_total (day_kst, count) VALUES ('2027-01-01', 3) ON CONFLICT(day_kst) DO UPDATE SET count = 3`,
    )
    const before2 = await Promise.all(OWNED.map((t) => count(t, `${ownerCol(t)} = ?`, u2)))
    for (const t of OWNED)
      expect({ t, n: await count(t, `${ownerCol(t)} = ?`, u1) }).not.toEqual({ t, n: 0 })

    await run(`DELETE FROM users WHERE id = ?`, u1) // S5: 한 줄

    for (const t of OWNED)
      expect({ t, n: await count(t, `${ownerCol(t)} = ?`, u1) }).toEqual({ t, n: 0 })
    expect(await Promise.all(OWNED.map((t) => count(t, `${ownerCol(t)} = ?`, u2)))).toEqual(before2)
    expect(await count('ai_usage_total', "day_kst = '2027-01-01' AND count = 3")).toBe(1)
    const { results } = await DB.prepare(`SELECT * FROM pragma_foreign_key_check`).all()
    expect(results).toEqual([])
  })

  it('[AC-3.2] 대화를 지우면 말과 칸 상태는 0개이고 칸 초안은 글이 남고 출처만 빈다', async () => {
    const u = await student()
    const t = await talk(u)
    const m = await message(t, u)
    await aiReply(t, u, m)
    await run(
      `INSERT INTO talk_slot_states (talk_id, slot_key, user_id) VALUES (?, 'episode', ?)`,
      t,
      u,
    )
    const d = await draft(u, { source_message_id: m, source_fragment_no: 2 })

    await run(`DELETE FROM talks WHERE id = ?`, t) // S1

    expect(await count('talk_messages', 'talk_id = ?', t)).toBe(0)
    expect(await count('talk_slot_states', 'talk_id = ?', t)).toBe(0)
    const row = await DB.prepare(
      `SELECT body_enc, source_message_id, source_fragment_no FROM slot_drafts WHERE id = ?`,
    )
      .bind(d)
      .first()
    // SET NULL은 FK 칸만 비운다. 조각 번호 뒷정리는 같은 묶음의 다른 SQL(서비스 코드)
    expect(row).toEqual({ body_enc: enc(4), source_message_id: null, source_fragment_no: 2 })
  })

  it('[AC-3.3] 답변 문장을 지우면 그 문장을 되묻던 대화와 말이 0개가 된다', async () => {
    const u = await student()
    const a = await answer(u)
    const s = await sentence(a, u)
    const t = await talk(u, { kind: 'probe', target_sentence_id: s })
    await message(t, u)

    await run(`DELETE FROM answer_sentences WHERE id = ?`, s) // S4

    expect(await count('talks', 'id = ?', t)).toBe(0)
    expect(await count('talk_messages', 'talk_id = ?', t)).toBe(0)
    expect(await count('answers', 'id = ?', a)).toBe(1)
  })
})

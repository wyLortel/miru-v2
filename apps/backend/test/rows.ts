// 합성 줄 만들기 — 진짜 로컬 D1에 SQL로 바로 넣는다(DC-22).
// 학생 글은 합성만(D-048-4). 암호문 칸에는 꼴만 맞춘 가짜 값을 넣는다.
// schema.test(스펙 03)와 account-delete.test(스펙 10)가 함께 쓴다.
import { env } from 'cloudflare:workers'

export const DB = env.DB
export const T0 = 1_767_000_000_000 // epoch ms(DC-32)

export const uuid = () => crypto.randomUUID()
// 'v1:' + base64url 38자 = 41자(평문 0바이트, 05 14절 하한)
export const enc = (extra = 0) => 'v1:' + 'A'.repeat(38 + extra)

export const run = (sql: string, ...args: unknown[]) =>
  DB.prepare(sql)
    .bind(...args)
    .run()

export async function count(table: string, where = '1=1', ...args: unknown[]) {
  const row = await DB.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`)
    .bind(...args)
    .first<{ n: number }>()
  return row!.n
}

// ───── 합성 줄 만들기 ─────
export async function student() {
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

export async function talk(userId: string, over: Record<string, unknown> = {}) {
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

export async function message(talkId: string, userId: string, over: Record<string, unknown> = {}) {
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

export const aiReply = (talkId: string, userId: string, replyTo: string) =>
  message(talkId, userId, {
    role: 'ai',
    client_send_id: null,
    ai_kind: 'reply',
    reply_to: replyTo,
    position: 1,
  })

export async function answer(userId: string, questionCode = `q_${uuid().slice(0, 8)}`) {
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

export async function sentence(answerId: string, userId: string, slotKey = 'episode') {
  const id = uuid()
  await run(
    `INSERT INTO answer_sentences (id, answer_id, user_id, slot_key, position, body_enc, question_version, prompt_version, created_at)
     VALUES (?, ?, ?, ?, 0, ?, 1, 1, ?)`,
    id,
    answerId,
    userId,
    slotKey,
    enc(4),
    T0,
  )
  return id
}

export async function draft(userId: string, over: Record<string, unknown> = {}) {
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

// 학생 한 명이 가진 모든 종류의 줄(지우기 시험이 함께 씀 — 스펙 03 AC-3.1, 스펙 10 AC-10.1)
export async function fullStudent() {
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

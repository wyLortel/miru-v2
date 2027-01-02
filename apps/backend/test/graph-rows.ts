// 진짜로 잠근 그래프 장면 만들기 — graph.test(스펙 25)와 graph-scene.test(스펙 33)가 함께 쓴다.
// 학생 글은 합성만(D-048-4).
import { env } from 'cloudflare:workers'
import { makeCanary, sealKeyFor } from '../src/crypto/canary'
import { sealText } from '../src/crypto/textCrypto'
import { DB, T0, count, draft, run, talk, uuid } from './rows'

export const GRAPH_TABLES = [
  'graph_scenes',
  'talks',
  'talk_messages',
  'talk_slot_states',
  'slot_drafts',
]

type SceneColumn = 'point_enc' | 'line_enc' | 'name_enc' | 'memo_enc'
type SceneText = {
  p?: string
  h?: number | null
  line?: string | null
  name?: string
  memo?: string
  at?: number
}
// 진짜로 잠근 장면. 한 줄을 주지 않으면 점이 되는 장면, null이면 밑그림
export async function scene(userId: string, s: SceneText = {}) {
  const id = uuid()
  const key = await sealKeyFor(env, DB)
  const seal = (column: SceneColumn, text: string | null | undefined) =>
    text == null
      ? null
      : sealText(key, { owner: userId, table: 'graph_scenes', rowId: id, column }, text)
  const at = s.at ?? T0
  await run(
    `INSERT INTO graph_scenes (id, user_id, point_enc, line_enc, name_enc, memo_enc,
                               client_send_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    userId,
    await seal('point_enc', JSON.stringify({ p: s.p ?? 'high_1', h: s.h ?? null })),
    await seal('line_enc', s.line === undefined ? '합성 한 줄' : s.line),
    await seal('name_enc', s.name),
    await seal('memo_enc', s.memo),
    uuid(),
    at,
    at,
  )
  return id
}
export const sceneTalk = (userId: string, sceneId: string, last: number) =>
  talk(userId, {
    question_code: 'graph_scene',
    kind: 'scene',
    scene_id: sceneId,
    created_at: last,
    last_student_message_at: last,
  })
// text를 주면 진짜로 잠근다. 안 주면 꼴만 맞춘 가짜라 풀 수 없다
export async function sceneDraft(
  userId: string,
  scene_id: string,
  slot_key: string,
  position = 0,
  text?: string,
) {
  const id = uuid()
  const at = { owner: userId, table: 'slot_drafts', rowId: id, column: 'body_enc' } as const
  return draft(userId, {
    id,
    question_code: 'graph_scene',
    scene_id,
    slot_key,
    position,
    ...(text !== undefined && { body_enc: await sealText(await sealKeyFor(env, DB), at, text) }),
  })
}

export const rowsOf = async (userId: string) =>
  Object.fromEntries(
    await Promise.all(GRAPH_TABLES.map(async (t) => [t, await count(t, 'user_id = ?', userId)])),
  )
export async function dump(userId: string) {
  const all = await Promise.all(
    GRAPH_TABLES.map((t) =>
      DB.prepare(`SELECT * FROM ${t} WHERE user_id = ? ORDER BY rowid`).bind(userId).all(),
    ),
  )
  return JSON.stringify(all.map((r) => r.results))
}

// 확인값 줄이 있어야 학생 글을 잠글 수 있다(BR-517)
export async function putCanary() {
  await run(
    `INSERT OR REPLACE INTO key_canaries (key_version, canary_enc, created_at) VALUES ('v1', ?, ?)`,
    await makeCanary(env.TEXT_KEY_V1),
    Date.now(),
  )
}

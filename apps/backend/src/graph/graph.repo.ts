// 그래프의 SQL(스펙 25). 모든 읽기에 학생 번호(I6), 대화 읽기에는 만료 조건(I10)이 들어간다.
import type { Sealed } from '../crypto/textCrypto'
import type { TurnKind } from '../turnPolicy/types'
import { RECALL_SLOT, SCENE_QUESTION, SCENE_SLOTS, type SceneSlotKey } from './scene.v1'

export type PointRow = {
  id: string
  point_enc: string
  name_enc: string | null
  created_at: number
}
type FilledRow = { scene_id: string; n: number }
type RestingRow = { scene_id: string; last_at: number }
export type ReflectionKind = 'rise' | 'fall' | 'values' | 'criteria'

// 채움 수에 세는 칸. '무슨 일'은 한 줄(line_enc)로 이미 센다
const TALK_SLOTS = SCENE_SLOTS.map((k) => `'${k}'`).join(', ')
const LAST_AT = `coalesce(t.last_student_message_at, t.created_at)`

// 글 칸은 이름만, 그것도 withNames일 때만 읽는다 — 안 읽은 글은 응답으로 샐 수 없다(BR-810).
// 한 묶음으로 읽는다: 사이에 장면이 지워지면 점은 없는데 쉬는 대화만 남은 화면이 나온다
export async function loadGraph(
  db: D1Database,
  userId: string,
  cutoff: number,
  withNames: boolean,
) {
  const [points, filled, resting, reflections] = (await db.batch([
    db
      .prepare(
        `SELECT id, point_enc, ${withNames ? 'name_enc' : 'NULL AS name_enc'}, created_at
         FROM graph_scenes WHERE user_id = ? AND line_enc IS NOT NULL`,
      )
      .bind(userId),
    db
      .prepare(
        `SELECT scene_id, count(DISTINCT slot_key) AS n FROM slot_drafts
         WHERE user_id = ? AND question_code = '${SCENE_QUESTION}'
           AND slot_key IN (${TALK_SLOTS})
         GROUP BY scene_id`,
      )
      .bind(userId),
    db
      .prepare(
        `SELECT t.scene_id, ${LAST_AT} AS last_at FROM talks t
         WHERE t.user_id = ? AND t.question_code = '${SCENE_QUESTION}' AND ${LAST_AT} >= ?
         ORDER BY last_at, t.scene_id`,
      )
      .bind(userId, cutoff),
    db.prepare(`SELECT kind FROM graph_reflections WHERE user_id = ?`).bind(userId),
  ])) as [
    D1Result<PointRow>,
    D1Result<FilledRow>,
    D1Result<RestingRow>,
    D1Result<{ kind: ReflectionKind }>,
  ]
  return {
    points: points.results,
    filled: new Map(filled.results.map((r) => [r.scene_id, r.n])),
    resting: resting.results,
    reflections: new Set(reflections.results.map((r) => r.kind)),
  }
}

export type NewScene = {
  id: string
  talkId: string
  userId: string
  clientSendId: string
  point: Sealed<'graph_scenes.point_enc'>
  questionVersion: number
  promptVersion: number
  first: { id: string; body: Sealed<'talk_messages.body_enc'> }
  now: number
}

// 장면 → 대화 → 칸 상태 → 첫 물음을 한 묶음으로. 만들었으면 true.
// 나누지 않는다: 매시 청소(#129)가 대화 없는 밑그림 장면을 지운다(D-071)
// 같은 번호가 먼저 왔으면 유일 조건에 걸려 장면이 0줄이고, 뒤 문장들도 "내 장면 줄이 있나"를 보고
// 함께 0줄이 된다(BR-502). 읽고 나서 쓰면 두 번 누른 요청이 모두 "없음"을 보고 지나간다
export async function insertScene(db: D1Database, s: NewScene): Promise<boolean> {
  const myTalk = `FROM talks WHERE id = ?1 AND user_id = ?2`
  const result = await db.batch([
    db
      .prepare(
        `INSERT INTO graph_scenes (id, user_id, point_enc, client_send_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?5)
         ON CONFLICT (user_id, client_send_id) DO NOTHING`,
      )
      .bind(s.id, s.userId, s.point, s.clientSendId, s.now),
    // 첫 물음도 학생에게는 질문이라 연속 질문은 1부터(스펙 16 AC-16.9)
    db
      .prepare(
        `INSERT INTO talks (id, user_id, question_code, kind, scene_id, question_version,
                            prompt_version, consecutive_questions, created_at)
         SELECT ?3, user_id, '${SCENE_QUESTION}', 'scene', id, ?4, ?5, 1, ?6
         FROM graph_scenes WHERE id = ?1 AND user_id = ?2`,
      )
      .bind(s.id, s.userId, s.talkId, s.questionVersion, s.promptVersion, s.now),
    ...[RECALL_SLOT, ...SCENE_SLOTS].map((key) =>
      db
        .prepare(
          `INSERT INTO talk_slot_states (talk_id, user_id, slot_key, asked_count)
           SELECT id, user_id, ?3, ?4 ${myTalk}`,
        )
        .bind(s.talkId, s.userId, key, key === RECALL_SLOT ? 1 : 0),
    ),
    db
      .prepare(
        `INSERT INTO talk_messages (id, talk_id, user_id, position, role, ai_kind, turn_kind,
                                    target_slot_key, body_enc, created_at)
         SELECT ?3, id, user_id, 0, 'ai', 'notice', 'prepared', '${RECALL_SLOT}', ?4, ?5 ${myTalk}`,
      )
      .bind(s.talkId, s.userId, s.first.id, s.first.body, s.now),
  ])
  return result[0].meta.changes === 1
}

type SceneRow = { id: string; version: number; point_enc: string; talk_version: number }
type MessageRow = {
  id: string
  role: 'student' | 'ai'
  turn_kind: TurnKind | null
  body_enc: string
}
type StateRow = { slot_key: string; closed_reason: 'skipped' | 'limit' | null }
type DraftRow = { id: string; slot_key: SceneSlotKey; body_enc: string }

// 전송 번호로 찾은 장면과 그 살아 있는 대화. 대화가 없거나 끝났으면 scene이 null
export async function loadStarted(
  db: D1Database,
  userId: string,
  clientSendId: string,
  cutoff: number,
) {
  const alive = `graph_scenes s JOIN talks t ON t.scene_id = s.id AND t.user_id = s.user_id
    WHERE s.user_id = ?1 AND s.client_send_id = ?2 AND ${LAST_AT} >= ?3`
  const read = (sql: string) => db.prepare(sql).bind(userId, clientSendId, cutoff)
  const [scenes, messages, states, drafts] = (await db.batch([
    read(`SELECT s.id, s.version, s.point_enc, t.version AS talk_version FROM ${alive}`),
    read(
      `SELECT id, role, turn_kind, body_enc FROM talk_messages
       WHERE talk_id IN (SELECT t.id FROM ${alive}) ORDER BY position`,
    ),
    read(
      `SELECT slot_key, closed_reason FROM talk_slot_states
       WHERE talk_id IN (SELECT t.id FROM ${alive})`,
    ),
    read(
      `SELECT id, slot_key, body_enc FROM slot_drafts
       WHERE scene_id IN (SELECT s.id FROM ${alive}) ORDER BY position`,
    ),
  ])) as [D1Result<SceneRow>, D1Result<MessageRow>, D1Result<StateRow>, D1Result<DraftRow>]
  return {
    scene: scenes.results[0] ?? null,
    messages: messages.results,
    states: states.results,
    drafts: drafts.results,
  }
}

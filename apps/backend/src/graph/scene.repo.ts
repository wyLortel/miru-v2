// 장면 하나의 SQL(스펙 33). 모든 문장에 학생 번호(I6), 대화 읽기에는 만료 조건(I10)이 들어간다.
import { clearDeadFragments } from '../cleanup/cleanup.repo'
import type { Sealed } from '../crypto/textCrypto'
import { SCENE_QUESTION, SCENE_SLOTS, type SceneSlotKey } from './scene.v1'

type SceneRow = {
  version: number
  point_enc: string
  has_line: 0 | 1
  line_enc: string | null
  name_enc: string | null
  memo_enc: string | null
}
type DraftRow = { id: string; slot_key: SceneSlotKey; body_enc: string | null }

const TALK_SLOTS = SCENE_SLOTS.map((k) => `'${k}'`).join(', ')

// 글 칸은 withTexts일 때만 읽는다 — 안 읽은 글은 응답으로 샐 수 없다(BR-810).
// 한 묶음으로 읽는다: 사이에 장면이 지워지면 장면은 있는데 칸이 빈 카드가 나온다
export async function loadScene(
  db: D1Database,
  userId: string,
  sceneId: string,
  cutoff: number,
  withTexts: boolean,
) {
  const text = (column: string) => (withTexts ? column : `NULL AS ${column}`)
  const [scenes, drafts, talks] = (await db.batch([
    db
      .prepare(
        `SELECT version, point_enc, line_enc IS NOT NULL AS has_line,
                ${text('line_enc')}, ${text('name_enc')}, ${text('memo_enc')}
         FROM graph_scenes WHERE id = ? AND user_id = ?`,
      )
      .bind(sceneId, userId),
    db
      .prepare(
        `SELECT id, slot_key, ${text('body_enc')} FROM slot_drafts
         WHERE scene_id = ? AND user_id = ? AND slot_key IN (${TALK_SLOTS}) ORDER BY position`,
      )
      .bind(sceneId, userId),
    db
      .prepare(
        `SELECT coalesce(last_student_message_at, created_at) AS last_at FROM talks
         WHERE scene_id = ?1 AND user_id = ?2 AND question_code = '${SCENE_QUESTION}'
           AND coalesce(last_student_message_at, created_at) >= ?3`,
      )
      .bind(sceneId, userId, cutoff),
  ])) as [D1Result<SceneRow>, D1Result<DraftRow>, D1Result<{ last_at: number }>]
  return {
    scene: scenes.results[0] ?? null,
    drafts: drafts.results,
    talkLastAt: talks.results[0]?.last_at ?? null,
  }
}

// 고치기 전에 보는 것: 보내지 않은 시기·높이를 옮길 점과, 한 줄이 있는지만
export function loadForEdit(db: D1Database, userId: string, sceneId: string) {
  return db
    .prepare(
      `SELECT version, point_enc, line_enc IS NOT NULL AS has_line
       FROM graph_scenes WHERE id = ? AND user_id = ?`,
    )
    .bind(sceneId, userId)
    .first<Pick<SceneRow, 'version' | 'point_enc' | 'has_line'>>()
}

// null은 지우기, 없는 칸은 그대로 두기
export type SceneChange = {
  point_enc?: Sealed<'graph_scenes.point_enc'>
  line_enc?: Sealed<'graph_scenes.line_enc'>
  name_enc?: Sealed<'graph_scenes.name_enc'> | null
  memo_enc?: Sealed<'graph_scenes.memo_enc'> | null
}
const COLUMNS = ['point_enc', 'line_enc', 'name_enc', 'memo_enc'] as const

// 학생이 본 판 그대로일 때만 고친다. 0줄이면 false — 그사이 바뀌었거나 지워졌다.
// 글은 한 줄이 있는 장면에만: 한 줄 없는 장면의 글은 학생이 볼 길이 없이 남는다(PR #197 우영 결정).
// 앞에서 이미 읽어 보고도 여기서 다시 거는 것은, 읽기와 쓰기 사이를 믿지 않아서다
export async function updateScene(
  db: D1Database,
  at: { userId: string; sceneId: string; version: number; now: number },
  change: SceneChange,
): Promise<boolean> {
  const columns = COLUMNS.filter((c) => change[c] !== undefined)
  const hasText = columns.some((c) => c !== 'point_enc')
  const { meta } = await db
    .prepare(
      `UPDATE graph_scenes
       SET ${columns.map((c) => `${c} = ?`).join(', ')},
           version = version + 1, updated_at = max(updated_at, ?)
       WHERE id = ? AND user_id = ? AND version = ?${hasText ? ' AND line_enc IS NOT NULL' : ''}`,
    )
    .bind(...columns.map((c) => change[c]!), at.now, at.sceneId, at.userId, at.version)
    .run()
  return meta.changes === 1
}

// 장면을 지운다. 대화(말·칸 상태)와 장면 칸 글은 외래 키 CASCADE가 함께 지운다(BR-510).
// 문항 칸으로 보낸 글은 scene_id가 없는 사본이라 남는다. 못 찾으면 null, 지웠으면 남은 점의 수.
// RETURNING: meta.changes에는 이어 지워진 줄이 섞일 수 있다
export async function deleteScene(db: D1Database, userId: string, sceneId: string) {
  const [gone, , left] = await db.batch<{ id: string } | { n: number }>([
    db
      .prepare(`DELETE FROM graph_scenes WHERE id = ? AND user_id = ? RETURNING id`)
      .bind(sceneId, userId),
    clearDeadFragments(db), // 대화를 지우는 묶음의 끝에 늘 붙인다(DC-34)
    db
      .prepare(`SELECT count(*) AS n FROM graph_scenes WHERE user_id = ? AND line_enc IS NOT NULL`)
      .bind(userId),
  ])
  return gone.results.length === 0 ? null : (left.results[0] as { n: number }).n
}

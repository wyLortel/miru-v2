// 저장 묶음(스펙 41, DC-10). 대화를 지워도 되는 때(I2) 가운데 '저장'이다.
// D1은 0줄 UPDATE를 오류로 보지 않아 뒤 문장이 그대로 실행된다 → 조건은 첫 문장만 보고 저장 표시를 찍는다.
// 뒤 문장은 모두 그 표시를 요구하므로, 첫 문장이 0줄이면 삭제까지 모두 0줄이다(DC-37).
import type { SlotKey } from '../catalog/types'
import type { Sealed } from '../crypto/textCrypto'
import { DRAFT_ORDER } from './wrapup.repo'

type Body = Sealed<'answer_sentences.body_enc'>

export type WrapupSave = {
  talkId: string
  userId: string
  code: string
  seenTalkVersion: number
  seenAnswerVersion: number | null // 화면이 볼 때 답변이 없었으면 null
  shownDraftIds: readonly string[] // 화면이 보여 준 초안 전부
  // 초안을 새 답변 문장의 자리로 다시 잠근 것(BR-513). 칸·판은 SQL이 초안에서 가져온다(I8)
  sentences: readonly { id: string; draftId: string; body: Body }[]
  rewrites: readonly { id: string; slotKey: SlotKey; body: Body }[] // 학생이 고쳐 쓴 관찰(D-046)
  now: number
  cutoff: number
}

// 저장했으면 새 답변 판, 조건이 맞지 않아 아무것도 안 바뀌었으면 null
export async function finishWrapup(db: D1Database, w: WrapupSave): Promise<number | null> {
  // 묶음마다 새 난수: 판 번호로 다시 추측하면 늦게 온 요청이 이긴 요청의 번호를 보고 지울 수 있다(DC-10)
  const token = crypto.randomUUID()
  const stamped = `EXISTS (SELECT 1 FROM talks WHERE id = ?1 AND user_id = ?2 AND batch_token = ?3)`
  // ?1~?4는 뒤 문장이 모두 같이 쓴다
  const step = (sql: string, ...more: unknown[]) =>
    db.prepare(sql).bind(w.talkId, w.userId, token, w.code, ...more)
  // 칸의 맨 뒤 자리. 옛 문장은 옮기지 않는다
  const lastPosition = (slot: string) =>
    `(SELECT coalesce(max(position), -1) FROM answer_sentences
      WHERE answer_id = a.id AND slot_key = ${slot})`

  const results = await db.batch<{ version: number }>([
    step(
      // NOT EXISTS: 아래에서 초안을 모두 지우므로, 학생이 못 본 초안이 하나라도 있으면 멈춘다.
      // 대화 판만으로는 모자라다 — 판을 올리지 않는 쓰기와, 새로 연 대화에서 우연히 같은 판이 있다(스펙 41).
      // 번호 목록은 JSON 하나로 묶는다 — 매개변수 100개 한도(D1)에 문장 수가 걸리지 않게
      `UPDATE talks SET batch_token = ?3
       WHERE id = ?1 AND user_id = ?2 AND question_code = ?4 AND version = ?5
         AND coalesce(last_student_message_at, created_at) >= ?6
         AND (SELECT count(*) FROM slot_drafts
              WHERE user_id = ?2 AND question_code = ?4 AND scene_id IS NULL
                AND id IN (SELECT value FROM json_each(?7))) = ?8
         AND NOT EXISTS (SELECT 1 FROM slot_drafts
                         WHERE user_id = ?2 AND question_code = ?4 AND scene_id IS NULL
                           AND id NOT IN (SELECT value FROM json_each(?10)))
         AND (SELECT version FROM answers WHERE user_id = ?2 AND question_code = ?4) IS ?9`,
      w.seenTalkVersion,
      w.cutoff,
      JSON.stringify(w.sentences.map((s) => s.draftId)),
      w.sentences.length,
      w.seenAnswerVersion,
      JSON.stringify(w.shownDraftIds),
    ),
    step(
      `INSERT INTO answers (id, user_id, question_code, version, created_at)
       SELECT ?5, ?2, ?4, 0, ?6 WHERE ${stamped}
       ON CONFLICT (user_id, question_code) DO NOTHING`,
      crypto.randomUUID(),
      w.now,
    ),
    step(
      `UPDATE answers SET version = version + 1
       WHERE user_id = ?2 AND question_code = ?4 AND ${stamped}
       RETURNING version`,
    ),
    step(
      `INSERT INTO answer_sentences (id, answer_id, user_id, slot_key, position, body_enc,
                                     question_version, prompt_version, created_at)
       SELECT j.value ->> 'id', a.id, a.user_id, d.slot_key,
              ${lastPosition('d.slot_key')}
                + row_number() OVER (PARTITION BY d.slot_key ORDER BY ${DRAFT_ORDER}),
              j.value ->> 'body', d.question_version, d.prompt_version, ?6
       FROM json_each(?5) j
       JOIN slot_drafts d ON d.id = j.value ->> 'draftId'
       JOIN answers a ON a.user_id = d.user_id AND a.question_code = d.question_code
       WHERE d.user_id = ?2 AND d.question_code = ?4 AND d.scene_id IS NULL AND ${stamped}`,
      JSON.stringify(w.sentences),
      w.now,
    ),
    step(
      `INSERT INTO answer_sentences (id, answer_id, user_id, slot_key, position, body_enc,
                                     question_version, prompt_version, from_observation, created_at)
       SELECT j.value ->> 'id', a.id, a.user_id, j.value ->> 'slotKey',
              ${lastPosition("j.value ->> 'slotKey'")}
                + row_number() OVER (PARTITION BY j.value ->> 'slotKey' ORDER BY j.key),
              j.value ->> 'body', t.question_version, t.prompt_version, 1, ?6
       FROM json_each(?5) j
       JOIN talks t ON t.id = ?1 AND t.user_id = ?2 AND t.batch_token = ?3
       JOIN answers a ON a.user_id = t.user_id AND a.question_code = ?4`,
      JSON.stringify(w.rewrites),
      w.now,
    ),
    // 고르지 않은 초안도 지운다 — 화면이 "체크하지 않은 말은 저장하면 사라져요"라고 알린다(SC-07)
    step(
      `DELETE FROM slot_drafts
       WHERE user_id = ?2 AND question_code = ?4 AND scene_id IS NULL AND ${stamped}`,
    ),
    // 표시를 가진 줄이라 반드시 마지막이다. 말과 칸 상태는 외래 키가 함께 지운다
    db
      .prepare(`DELETE FROM talks WHERE id = ? AND user_id = ? AND batch_token = ?`)
      .bind(w.talkId, w.userId, token),
  ])
  return results[2].results[0]?.version ?? null
}

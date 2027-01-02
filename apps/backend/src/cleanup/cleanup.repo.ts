// 7일이 지난 대화를 지우는 SQL — 대화를 지우는 네 곳(I2, D-044) 중 하나다.
// 대화 열기(#122)와 매시 청소(#129)가 같은 조건을 쓰도록 여기 둔다.

// 이 학생의 이 문항에서 끝난 대화만. 살아 있으면 0줄이라, 다른 탭이 방금 연 새 대화는 지우지 못한다.
// 말·칸 상태는 CASCADE로 함께 지워지고 칸 초안은 남는다(출처만 NULL)
export function deleteExpiredTalk(db: D1Database, userId: string, code: string, cutoff: number) {
  return db
    .prepare(
      `DELETE FROM talks
       WHERE user_id = ? AND question_code = ? AND scene_id IS NULL
         AND coalesce(last_student_message_at, created_at) < ?`,
    )
    .bind(userId, code, cutoff)
}

// 대화를 지운 묶음의 끝에 붙인다(DC-34): SET NULL은 출처만 비우고 조각 번호를 남긴다.
// 대상을 고르지 않는다 — 빠뜨린 줄이 있어도 다음 묶음이 함께 고친다
export function clearDeadFragments(db: D1Database) {
  return db.prepare(
    `UPDATE slot_drafts SET source_fragment_no = NULL
     WHERE source_message_id IS NULL AND source_fragment_no IS NOT NULL`,
  )
}

// 대화를 바로 지우는 SQL(스펙 39) — 대화를 지우는 길(I2, D-044) 중 [그만할게요]와 [지금 지우기]가 이 함수 하나를 쓴다.
import { clearDeadFragments, clearEmptyScenes } from '../cleanup/cleanup.repo'

// 만료도 판도 보지 않는다: 학생이 확인 창에서 지우겠다고 했으므로 다른 탭의 새 말도 함께 지우는 것이 뜻에 맞다.
// 말·칸 상태는 CASCADE가 지우고 칸 초안은 남는다(D-045-2). 남은 초안 수를 돌려준다
export async function deleteTalk(
  db: D1Database,
  userId: string,
  code: string,
  sceneId: string | null,
): Promise<number> {
  const results = await db.batch<{ n: number }>([
    db
      .prepare(`DELETE FROM talks WHERE user_id = ? AND question_code = ? AND scene_id IS ?`)
      .bind(userId, code, sceneId),
    ...(sceneId === null ? [] : [clearEmptyScenes(db, { userId, sceneId })]),
    clearDeadFragments(db),
    db
      .prepare(
        `SELECT count(*) AS n FROM slot_drafts
         WHERE user_id = ? AND question_code = ? AND scene_id IS ?`,
      )
      .bind(userId, code, sceneId),
  ])
  return results.at(-1)!.results[0].n
}

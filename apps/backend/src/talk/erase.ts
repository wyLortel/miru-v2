// 대화만 지우기(API-13, 스펙 39).
import { catalog } from '../catalog/catalog'
import { SCENE_QUESTION } from '../graph/scene.v1'
import { deleteTalk } from './erase.repo'

// 이미 없어도 성공이다. 어느 대화인지 알 수 없는 요청만 null —
// 그것까지 성공이라고 하면 화면이 지우지 않은 대화를 "지웠다"고 말한다.
// 열쇠를 쓰지 않는다: 글이 안 풀려도 학생은 지울 수 있어야 한다
export async function eraseTalk(
  db: D1Database,
  userId: string,
  code: string | undefined,
  sceneId: string | undefined,
): Promise<{ drafts_left: number } | null> {
  const isScene = code === SCENE_QUESTION
  if (!code || (isScene ? !sceneId : !catalog.getQuestion(code))) return null
  return { drafts_left: await deleteTalk(db, userId, code, isScene ? sceneId! : null) }
}

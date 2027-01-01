import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { requireCsrf, requireSession, type AuthEnv } from '../auth/require-session'
import { clearSessionCookie } from '../auth/session'
import { createDb } from '../db'
import { users } from '../db/schema'

type Db = ReturnType<typeof createDb>

// 탈퇴 묶음(설계 5-9): 학생 줄 한 줄만 지운다. 나머지 표(세션·대화·말·칸 상태·초안·답변·문장·
// 장면·메모·호출 수)는 외래 키 이어 지우기(ON DELETE CASCADE)가 같은 문장 안에서 지운다 —
// D1은 외래 키를 늘 지키므로 한 문장이 곧 한 묶음이다(05 15-3 S5). 숨김 칸 없이 진짜 지운다(BR-510·DC-08).
// 자식부터 직접 지우는 9줄은 버렸다: 새 표를 더할 때 여기 줄을 빠뜨리면 그 표만 남는다(BR-511).
// ai_usage_total은 학생 번호가 없어 그대로 남는다(탈퇴로 전체 한도가 열리지 않음).
export async function deleteAccount(db: Db, userId: string) {
  await db.delete(users).where(eq(users.id, userId))
}

export const account = new Hono<AuthEnv>()

// API-25 DELETE /me — 동의 철회도 이 길 하나다(D-074). 판을 보지 않아 옛 판 학생도 탈퇴할 수 있다.
// 지우기는 쓰기라 출처 + 위조 방지 값을 본다(BR-110): 다른 사이트가 몰래 탈퇴시키면 쓴 글이 사라진다.
// 학생 글을 풀지 않으니 열쇠 확인값(BR-517)은 보지 않는다 — 열쇠가 고장 나도 탈퇴는 된다.
account.delete('/', requireSession, requireCsrf, async (c) => {
  await deleteAccount(createDb(c.env.DB), c.get('userId'))
  // 공용 PC에 흔적이 남지 않게 쿠키와 이 사이트의 캐시·저장소를 지우게 한다(API-25).
  // 다시 오면 세션 줄이 없어 requireSession이 401 → 화면은 성공으로 본다(UC-10 X3)
  clearSessionCookie(c)
  c.header('Clear-Site-Data', '"cache", "cookies", "storage"')
  return c.body(null, 204)
})

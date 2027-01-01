// 비상 스위치(BR-612): 부를 때마다 읽는다. 기억해 두면 꺼도 이미 떠 있는 isolate가 계속 보낸다.
// 줄이 없거나 읽다 실패하면 꺼진 것으로 본다 — 모를 때 보내는 쪽이 되돌릴 수 없다
export async function aiCallsEnabled(db: D1Database): Promise<boolean> {
  try {
    const on = await db
      .prepare('SELECT ai_calls_enabled FROM settings WHERE id = 1')
      .first<number>('ai_calls_enabled')
    return on === 1
  } catch {
    return false
  }
}

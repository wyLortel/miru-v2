const TIMEOUT_MS = 10_000

// 서버가 Slack으로 나가는 유일한 곳(스펙 34, 우영 결정 2027-01-02). report-error.ts만 부른다.
// 글을 받지 않고 고정 코드와 환경 이름만 받는다 — 학생 글이 이 길로 나갈 모양이 없게(I7, BR-514).
// 실패는 삼킨다: 기록하거나 던지면 그 실패가 다시 알림을 부른다
export async function sendAlert(webhook: string, code: string, appEnv: string) {
  try {
    await fetch(webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: `[장애] ${code} (${appEnv})` }),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    // 건수는 D1에 있어 아침 묶음이 알린다
  }
}

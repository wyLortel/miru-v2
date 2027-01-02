// 쉬는 대화가 지워지는 때 — 순수 함수. 목록·대화 열기·매시 청소가 같은 계산을 써야
// 화면이 알린 날짜와 실제로 지워지는 때가 어긋나지 않는다(BR-509, D-048).
const DAY_MS = 86_400_000
const KST_OFFSET_MS = 9 * 60 * 60 * 1000 // 한국은 서머타임이 없어 늘 +9시간
const KEEP_DAYS = 7

// 마지막으로 말한 날(KST)부터 7일째의 밤 12시 = 그다음 날 0시.
// 12월 22일에 말하면 12월 29일 밤 12시까지라 학생에게는 날짜 하나로 말할 수 있다(D-064).
export function expiresAt(lastAt: number): number {
  const kstDay = Math.floor((lastAt + KST_OFFSET_MS) / DAY_MS)
  return (kstDay + KEEP_DAYS + 1) * DAY_MS - KST_OFFSET_MS
}

export function isExpired(lastAt: number, now: number): boolean {
  return expiresAt(lastAt) <= now
}

// 같은 규칙을 SQL에서 쓰는 모양(02 6-1): 기준 시각이 이 값 이상이면 살아 있고, 작으면 끝났다.
// SQL이 날짜를 계산하지 않게 코드가 값 하나로 넘긴다(BR-522).
export function cutoffFor(now: number): number {
  const kstDay = Math.floor((now + KST_OFFSET_MS) / DAY_MS)
  return (kstDay - KEEP_DAYS) * DAY_MS - KST_OFFSET_MS
}

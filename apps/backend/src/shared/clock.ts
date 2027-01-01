// 시각은 요청마다 한 번 읽어 c.get('now')로 넘긴다(BR-522, epoch 밀리초 DC-32)
// SQL이 현재 시각을 스스로 읽으면 시간 경곗값을 시험할 수 없다(모듈9 N7)
export function readNow() {
  return Date.now()
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

// 한국 날짜 'YYYY-MM-DD'. UTC로 세면 1교시 중인 오전 9시에 한도가 초기화된다(D-048)
export function dayKst(now: number): string {
  return new Date(now + KST_OFFSET_MS).toISOString().slice(0, 10)
}

// 시각은 요청마다 한 번 읽어 c.get('now')로 넘긴다(BR-522, epoch 밀리초 DC-32)
// SQL이 현재 시각을 스스로 읽으면 시간 경곗값을 시험할 수 없다(모듈9 N7)
export function readNow() {
  return Date.now()
}

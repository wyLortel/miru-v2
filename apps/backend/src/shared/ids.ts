// 요청 번호: 학생이 화면 캡처 대신 알려 줄 번호(모듈9 L-7). 학생·자료와 무관한 무작위 값
export function newRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return `r_${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`
}

// 두 문자열을 걸리는 시간 차이 없이 비교(위조 방지 값·운영 토큰)
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

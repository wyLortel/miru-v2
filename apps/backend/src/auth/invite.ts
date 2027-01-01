// 테스트 참여자 허용 목록(스펙 07, D-048-7·IF-01). 이메일은 여기서 해시로 바꿔 대조한 뒤 버린다(D-045-1).
// 목록은 비밀값 TESTER_EMAIL_SHA256 하나에만 있다 — DB 표·칸·기록 어디에도 두지 않는다.

const HEX64 = /^[0-9a-f]{64}$/

// 쉼표로 이은 해시 목록. 붙여 넣다 생기는 공백·대문자는 받고, 64자 16진수가 아닌 칸은 버린다.
// 비었거나 맞는 칸이 하나도 없으면 빈 목록 → 아무도 들어오지 못한다(닫힌 쪽, AC-2.5)
function allowedHashes(list: string | undefined): Set<string> {
  return new Set(
    (list ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter((h) => HEX64.test(h)),
  )
}

// 앞뒤 공백 제거 → 소문자 → SHA-256 16진수(AC-2.4)
async function emailHash(email: string): Promise<string> {
  const bytes = new TextEncoder().encode(email.trim().toLowerCase())
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// ID 토큰 검사를 모두 마친 payload로만 부른다. email_verified는 불리언 true만(글자 "true"는 아님, AC-2.3)
export async function isInvited(
  env: Pick<Env, 'TESTER_EMAIL_SHA256'>,
  claims: { email?: unknown; email_verified?: unknown },
): Promise<boolean> {
  if (claims.email_verified !== true || typeof claims.email !== 'string') return false
  const allowed = allowedHashes(env.TESTER_EMAIL_SHA256)
  if (allowed.size === 0) return false
  return allowed.has(await emailHash(claims.email))
}

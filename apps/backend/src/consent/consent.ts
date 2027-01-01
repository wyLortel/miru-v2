// 동의서 판(D-074, BR-601·602·711). 동의서 내용(AI 회사·보내는 범위·보관 기간)이 바뀌면 이 값을 올린다.
// 올리면 모든 학생의 /me가 outdated가 되어 다음 로그인 때 새 판 동의를 받는다(D-074-6).
// 값은 DB CHECK(소문자·숫자·_.- 만)를 지켜야 한다(0002_users_align).
export const CONSENT_VERSION = '2026-12-28'

export type ConsentState = 'current' | 'outdated'

// 외부 전송·/me가 함께 쓰는 한 가지 비교(I7 재료) — 다른 곳에서 판을 따로 비교하지 않는다
export function consentState(version: string | null | undefined): ConsentState {
  return version === CONSENT_VERSION ? 'current' : 'outdated'
}

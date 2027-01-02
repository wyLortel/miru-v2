// 동의서 판(D-074, BR-601·602·711). 동의서 내용(AI 회사·보내는 범위·보관 기간)이 바뀌면 이 값을 올린다.
// 올리면 모든 학생의 /me가 outdated가 되어 다음 로그인 때 새 판 동의를 받는다(D-074-6).
// 값은 DB CHECK(소문자·숫자·_.- 만)를 지켜야 한다(0002_users_align).
// 2027-01-02(#202): AI 검토를 더하고, 최근 대화 12마디와 감시 기록 30일의 예외를 바로 적었다.
// 목적(면접 때 조심할 곳)과 다시 묻는 조건(보관 기간)도 이 판이다 — 배포하기 전에 더했다
export const CONSENT_VERSION = '2027-01-02'

export type ConsentState = 'current' | 'outdated'

// 외부 전송·/me가 함께 쓰는 한 가지 비교(I7 재료) — 다른 곳에서 판을 따로 비교하지 않는다
export function consentState(version: string | null | undefined): ConsentState {
  return version === CONSENT_VERSION ? 'current' : 'outdated'
}

// 지금 판 동의가 없는 학생의 글을 밖으로 보내려 할 때. 공통 오류 처리가 403 CONSENT_NEEDED로 바꾼다 —
// 결과 값으로 주면 AI를 부르는 API마다 403을 챙겨야 하고, 하나가 빠뜨려도 드러나지 않는다(스펙 17)
export class ConsentNeededError extends Error {
  constructor() {
    super('consent needed')
  }
}

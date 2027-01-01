// 껍데기 메뉴·푸터·단계의 순서를 한 곳에 둔다(docs/spec/01-app-shell.md).
// 헤더 메뉴 줄과 모바일 메뉴 창이 같은 목록을 써서 순서가 갈라지지 않게.

export type NavItem = { href: string; label: string }

// D-051 · 시안 app.js NAV. 주소는 2026-12-31 우영 결정(#104). 주소에 문항 코드·번호를 넣지 않는다(P1).
export const NAV: readonly NavItem[] = [
  { href: '/', label: '자기분석' },
  { href: '/graph', label: '모티베이션 그래프' },
  { href: '/roadmap', label: '로드맵' },
  { href: '/about', label: '자기분석이란?' },
  { href: '/ask', label: '1:1 문의' },
]

export const ACCOUNT_HREF = '/account'
// 내 계정 안쪽(스펙 12): 동의서 보기(시안 sc03 view) · SC-14 탈퇴 확인(스펙 06 정한 것 2의 주소)
export const ACCOUNT_CONSENT_HREF = '/account/consent'
export const ACCOUNT_DELETE_HREF = '/account/delete'

// 문의 메일 주소는 "배포 전 정함"(09 Q-S10) → 정해질 때까지 1:1 문의 화면으로(AC-2.2)
export const FOOTER_LINKS: readonly NavItem[] = [
  { href: '/terms', label: '이용약관' },
  { href: '/privacy', label: '개인정보 처리방침' },
  { href: '/ask', label: '문의 메일' },
]

// 지금 주소에 맞는 메뉴 주소 하나, 없으면 null(AC-1.2).
// "/"는 모든 주소의 앞부분이라 정확히 "/"일 때만 켠다.
// 주소를 모르면(null — 라우터 밖에서 그릴 때) 어느 메뉴도 켜지 않는다.
export function activeNav(pathname: string | null): string | null {
  if (pathname === null) return null
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/') return '/'
  const hit = NAV.find((n) => n.href !== '/' && (path === n.href || path.startsWith(`${n.href}/`)))
  return hit ? hit.href : null
}

export type StepState = 'done' | 'current' | 'todo'
const STEP_LABELS = ['이야기하기', '정리 확인', '내 답변'] as const

// 09 1-1: "1 이야기하기 – 2 정리 확인 – 3 내 답변"은 프로토타입 그대로(AC-4.1·4.2)
export function stepStates(current: 1 | 2 | 3) {
  return STEP_LABELS.map((label, i) => {
    const n = i + 1
    const state: StepState = n < current ? 'done' : n === current ? 'current' : 'todo'
    return { n, label, state }
  })
}

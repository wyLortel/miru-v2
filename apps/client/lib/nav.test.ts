import { describe, expect, it } from 'vitest'

import { activeNav, FOOTER_LINKS, NAV, stepStates } from './nav'

describe('헤더 메뉴 (docs/spec/01-app-shell.md)', () => {
  it('[AC-1.1] 메뉴는 자기분석·모티베이션 그래프·로드맵·자기분석이란?·1:1 문의 순서다', () => {
    expect(NAV.map((n) => n.label)).toEqual([
      '자기분석',
      '모티베이션 그래프',
      '로드맵',
      '자기분석이란?',
      '1:1 문의',
    ])
    expect(NAV.map((n) => n.href)).toEqual(['/', '/graph', '/roadmap', '/about', '/ask'])
  })

  it('[AC-1.2] 지금 주소의 메뉴 하나만 지금 화면으로 표시한다', () => {
    expect(activeNav('/')).toBe('/')
    expect(activeNav('/graph')).toBe('/graph')
    // 정적 내보내기·Vercel이 붙이는 끝 빗금과 그 아래 주소도 같은 메뉴
    expect(activeNav('/roadmap/')).toBe('/roadmap')
    expect(activeNav('/graph/scene')).toBe('/graph')
    // "/"는 모든 주소의 앞부분이지만 다른 메뉴 주소에서 함께 켜지면 안 된다
    expect(activeNav('/about')).toBe('/about')
  })

  it('[AC-1.2] 메뉴에 없는 주소에서는 어느 메뉴도 지금 화면이 아니다', () => {
    expect(activeNav('/terms')).toBeNull()
    expect(activeNav('/account')).toBeNull()
    expect(activeNav('/graphs')).toBeNull()
    expect(activeNav(null)).toBeNull()
  })
})

describe('푸터', () => {
  it('[AC-2.1] 푸터 링크는 이용약관·개인정보 처리방침·문의 메일 순서다', () => {
    expect(FOOTER_LINKS.map((l) => [l.label, l.href])).toEqual([
      ['이용약관', '/terms'],
      ['개인정보 처리방침', '/privacy'],
      ['문의 메일', '/ask'],
    ])
  })

  it('[AC-2.2] 문의 메일 링크는 1:1 문의 화면으로 간다', () => {
    const mail = FOOTER_LINKS.find((l) => l.label === '문의 메일')
    // 빈 목록이면 undefined === undefined로 통과해 버리므로 주소를 직접 본다
    expect(mail?.href).toBe('/ask')
    expect(NAV.find((n) => n.label === '1:1 문의')?.href).toBe('/ask')
  })
})

describe('단계 표시', () => {
  it('[AC-4.2] 2단계에서는 1단계는 지난 단계, 2단계는 지금, 3단계는 아직이다', () => {
    expect(stepStates(2)).toEqual([
      { n: 1, label: '이야기하기', state: 'done' },
      { n: 2, label: '정리 확인', state: 'current' },
      { n: 3, label: '내 답변', state: 'todo' },
    ])
  })
})

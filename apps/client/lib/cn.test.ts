// 클래스 합치기 시험 (#103) — MIRU 토큰 이름(text-fs-*, rounded-card …)을 cn이 다른 묶음으로 착각해
// 앞 클래스를 지우면 주 버튼 글자가 흰색 → 본문색이 된다(대비 2.96, 화면 평가에서 발견).
import { describe, expect, it } from 'vitest'

import { cn } from './cn'

describe('cn — MIRU 토큰 이름', () => {
  it('글자 크기 토큰은 글자색을 지우지 않는다', () => {
    expect(cn('text-primary-foreground', 'text-fs-15').split(' ')).toEqual(
      expect.arrayContaining(['text-primary-foreground', 'text-fs-15']),
    )
  })

  it('글자 크기 토큰끼리는 뒤의 것이 이긴다', () => {
    expect(cn('text-fs-14', 'text-fs-15')).toBe('text-fs-15')
    expect(cn('text-sm', 'text-fs-15')).toBe('text-fs-15')
  })

  it('모서리 토큰은 Tailwind 모서리를 덮는다', () => {
    expect(cn('rounded-lg', 'rounded-banner')).toBe('rounded-banner')
    expect(cn('rounded-xl', 'rounded-card')).toBe('rounded-card')
  })

  it('그림자 토큰끼리는 뒤의 것이 이긴다', () => {
    expect(cn('shadow-sm', 'shadow-card')).toBe('shadow-card')
  })

  it('MIRU 색 이름은 글자 크기를 지우지 않는다', () => {
    expect(cn('text-fs-14', 'text-fg-3').split(' ')).toEqual(
      expect.arrayContaining(['text-fs-14', 'text-fg-3']),
    )
  })
})

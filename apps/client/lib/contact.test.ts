import { describe, expect, it } from 'vitest'

import { CONTACT_EMAIL, mailHref } from './contact'

describe('문의 메일 (docs/spec/15-about-ask.md)', () => {
  it('[AC-15.13] 메일 링크는 받는 곳만 담는다 — 제목·본문을 미리 채우지 않는다', () => {
    const href = mailHref('help@example.test')
    expect(href).toBe('mailto:help@example.test')
    expect(href).not.toContain('?')
  })

  it('[AC-15.15] 받는 곳이 정해지지 않았으면 링크를 만들지 않는다', () => {
    expect(mailHref(null)).toBeNull()
    // 정하면 이 줄이 빨개진다 — 스펙 15 "정한 것" 2와 스펙 01 AC-2.2(푸터 링크)를 함께 고칠 것
    expect(CONTACT_EMAIL).toBeNull()
  })
})

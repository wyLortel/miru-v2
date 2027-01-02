import { afterEach, describe, expect, it, vi } from 'vitest'

import { clearTalkTab, keptInput, pickedQuestion, pickQuestion } from './talk-tab'

const store = new Map<string, string>()
vi.stubGlobal('sessionStorage', {
  setItem: (k: string, v: string) => store.set(k, v),
  getItem: (k: string) => store.get(k) ?? null,
  removeItem: (k: string) => store.delete(k),
})
afterEach(clearTalkTab)

describe('이 탭에만 두는 것', () => {
  it('[AC-37.1] 고른 문항은 로그아웃하면 지워진다', () => {
    pickQuestion('why_japan')
    expect(pickedQuestion()).toBe('why_japan')
    clearTalkTab()
    expect(pickedQuestion()).toBeNull()
  })

  it('[AC-37.7] 쓰던 글은 브라우저 저장소에 남지 않는다', () => {
    keptInput.open('a')
    keptInput.set('a', { text: '쓰던 글' })
    expect(keptInput.get('a').text).toBe('쓰던 글')
    expect([...store.values()].join()).not.toContain('쓰던 글')
  })

  it('[AC-37.7] 로그아웃한 뒤 늦게 온 실패는 앞 학생의 글을 되살리지 못한다', () => {
    keptInput.open('a')
    clearTalkTab()
    keptInput.set('a', { text: '못 보낸 글' })
    expect(keptInput.get('a').text).toBe('')
    keptInput.open('a')
    expect(keptInput.get('a').text).toBe('')
  })
})

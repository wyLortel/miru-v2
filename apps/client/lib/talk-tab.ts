// 대화 화면이 이 탭에만 들고 있는 것 — docs/spec/37-talk-screen.md. 로그아웃·계정 바뀜 때 가드가 clearTalkTab으로 지운다.
import type { Attempt, SendFailure } from './talk'

// ---------- 고른 문항 (AC-37.1) ----------
// 주소에는 넣지 않는다(P1, D-045). 값은 공개된 문항 이름뿐이고(학생 글 아님) 탭을 닫으면 사라진다.
const KEY = 'miru.question'
export const pickQuestion = (code: string) => sessionStorage.setItem(KEY, code)
export const pickedQuestion = () => sessionStorage.getItem(KEY)

// ---------- 쓰던 글과 보내는 중인 말 (AC-37.5·37.7) ----------
// 보내는 중에 다른 화면에 다녀와도 남게 메모리에 둔다. 학생 글이라 브라우저 저장소에는 쓰지 않는다(공용 PC).
export type Kept = {
  text: string
  attempt: Attempt | null
  sending: { text: string; version: number } | null // 답을 기다리는 내 말과 보낼 때의 판
  failure: SendFailure | null
  outdated: boolean // 대화가 바뀐 것은 아는데 다시 불러오지 못했다
}
const EMPTY: Kept = { text: '', attempt: null, sending: null, failure: null, outdated: false }
const kept = new Map<string, Kept>()
const listeners = new Set<() => void>()

export const keptInput = {
  // 화면이 열릴 때 자리를 만든다. 지운 뒤에 늦게 온 실패가 앞 학생의 글을 되살리지 못하게 set은 자리가 있을 때만 쓴다
  open(key: string) {
    if (!kept.has(key)) kept.set(key, EMPTY)
  },
  get: (key: string) => kept.get(key) ?? EMPTY,
  set(key: string, patch: Partial<Kept>) {
    const now = kept.get(key)
    if (!now) return
    kept.set(key, { ...now, ...patch })
    for (const notify of listeners) notify()
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
}

// ---------- 가린 범위 (스펙 45, D-078) ----------
// 새로고침에 글이 드러나지 않게 메모리가 아니라 sessionStorage에 둔다. 값은 세 낱말뿐이다(학생 글 아님)
export type Hidden = 'me' | 'ai' | 'all'
const HIDE = 'miru.hide'
const hideListeners = new Set<() => void>()

export const hiddenTalk = {
  get(): Hidden | null {
    const value = sessionStorage.getItem(HIDE)
    return value === 'me' || value === 'ai' || value === 'all' ? value : null
  },
  set(hidden: Hidden | null) {
    if (hidden) sessionStorage.setItem(HIDE, hidden)
    else sessionStorage.removeItem(HIDE)
    for (const notify of hideListeners) notify()
  },
  subscribe(listener: () => void) {
    hideListeners.add(listener)
    return () => void hideListeners.delete(listener)
  },
}

export function clearTalkTab() {
  kept.clear()
  if (typeof sessionStorage === 'undefined') return
  sessionStorage.removeItem(KEY)
  sessionStorage.removeItem(HIDE)
}

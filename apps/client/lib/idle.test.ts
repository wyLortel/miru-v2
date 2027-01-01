// OV-01 15분 무활동 시계 시험 — docs/spec/09-idle-logout.md
// 가짜 시계(vi.useFakeTimers)와 가짜 localStorage로 13분 경고·15분 끝·탭끼리 공유를 브라우저 없이 본다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  formatRemaining,
  IDLE_KEY,
  type IdleStatus,
  IdleWatcher,
  isIdleExpired,
  startIdleClock,
  startIdleClockAfterConsent,
} from './idle'

const MIN = 60_000

function fakeStorage() {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
  }
}

// 탭 하나 = 감시자 하나. 같은 저장소를 넘기면 두 탭이다
function tab(storage: ReturnType<typeof fakeStorage>) {
  const seen: IdleStatus[] = []
  const onExpire = vi.fn()
  const w = new IdleWatcher({
    storage,
    now: () => Date.now(),
    onStatus: (s) => seen.push(s),
    onExpire,
  })
  w.start()
  return { w, seen, onExpire, phase: () => w.getStatus().phase }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-01T10:00:00+09:00'))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('시계', () => {
  it('[AC-1.1] 마지막 활동 시각은 miru.lastActive에 숫자만 쓴다', () => {
    const s = fakeStorage()
    startIdleClock(s, Date.now())
    const t = tab(s)
    vi.advanceTimersByTime(3 * MIN)
    t.w.activity('weak')

    expect([...s.map.keys()]).toEqual([IDLE_KEY])
    expect(s.map.get(IDLE_KEY)).toBe(String(Date.now()))
    expect(s.map.get(IDLE_KEY)).toMatch(/^\d+$/)
  })

  it('[AC-1.2] 경고 전에는 마우스 움직임·스크롤도 시계를 되돌린다', () => {
    const s = fakeStorage()
    startIdleClock(s, Date.now())
    const t = tab(s)

    vi.advanceTimersByTime(12 * MIN)
    t.w.activity('weak') // 마우스 움직임·스크롤
    expect(s.getItem(IDLE_KEY)).toBe(String(Date.now()))
    vi.advanceTimersByTime(12 * MIN) // 처음부터 24분, 마지막 활동부터 12분
    expect(t.phase()).toBe('active')
    vi.advanceTimersByTime(1 * MIN) // 마지막 활동부터 13분
    expect(t.phase()).toBe('warning')
    expect(t.onExpire).not.toHaveBeenCalled()
  })

  it('[AC-1.3] 값이 없거나 숫자가 아니거나 미래이거나 15분이 지났으면 끝난 시계다', () => {
    const now = Date.now()
    const at = (v: string | null) => {
      const s = fakeStorage()
      if (v !== null) s.setItem(IDLE_KEY, v)
      return isIdleExpired(s, now)
    }
    expect(at(null)).toBe(true)
    expect(at('')).toBe(true)
    expect(at('abc')).toBe(true)
    expect(at('12e')).toBe(true)
    expect(at(String(now + 5_000))).toBe(true) // 미래
    expect(at(String(now - 15 * MIN))).toBe(true) // 딱 15분
    expect(at(String(now - 15 * MIN + 1))).toBe(false)
    expect(at(String(now))).toBe(false)

    // 저장소를 읽다 실패해도(막힌 설정) 끝난 것으로 본다
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {},
    }
    expect(isIdleExpired(broken, now)).toBe(true)
  })

  it('[AC-1.4] 끝난 시계는 활동으로 되살아나지 않고 로그인 시작으로만 다시 건다', () => {
    const s = fakeStorage()
    s.setItem(IDLE_KEY, String(Date.now() - 20 * MIN)) // 앞 학생이 20분 전에 떠남
    const t = tab(s)

    t.w.activity('strong') // 다음 사람이 키를 누름
    t.w.activity('weak')
    expect(isIdleExpired(s, Date.now())).toBe(true)
    expect(t.phase()).toBe('expired')

    startIdleClock(s, Date.now()) // [Google로 시작하기]·동의 성공
    expect(isIdleExpired(s, Date.now())).toBe(false)
  })

  it('[AC-1.4] 새 판 동의 성공은 끝난 시계를 되살리지 않고 처음 가입 동의만 다시 건다', () => {
    const left = String(Date.now() - 30 * MIN) // 앞 학생이 새 판 동의 화면에 두고 30분 전에 떠남

    const renew = fakeStorage()
    renew.setItem(IDLE_KEY, left)
    startIdleClockAfterConsent('renew', renew, Date.now()) // 다음 사람이 [동의하고 계속하기]
    expect(isIdleExpired(renew, Date.now())).toBe(true)

    // 살아 있는 시계는 그대로 둔다(동의 화면의 활동이 이미 되돌려 놓았다)
    const alive = fakeStorage()
    alive.setItem(IDLE_KEY, String(Date.now() - 2 * MIN))
    startIdleClockAfterConsent('renew', alive, Date.now())
    expect(isIdleExpired(alive, Date.now())).toBe(false)

    // 처음 가입 = 방금 Google 로그인한 사람(가입 대기 10분) → 다시 건다
    const signup = fakeStorage()
    signup.setItem(IDLE_KEY, left)
    startIdleClockAfterConsent('signup', signup, Date.now())
    expect(isIdleExpired(signup, Date.now())).toBe(false)
  })

  it('[AC-1.5] 한 탭의 활동이 다른 탭의 경고를 닫는다', () => {
    const s = fakeStorage()
    startIdleClock(s, Date.now())
    const a = tab(s)
    const b = tab(s)

    vi.advanceTimersByTime(13 * MIN)
    expect(a.phase()).toBe('warning')
    expect(b.phase()).toBe('warning')

    a.w.activity('strong')
    vi.advanceTimersByTime(1_000)
    expect(b.phase()).toBe('active')

    // b는 a의 활동 덕에 15분에 끝나지 않는다
    vi.advanceTimersByTime(2 * MIN)
    expect(b.onExpire).not.toHaveBeenCalled()
  })
})

describe('경고와 끝', () => {
  it('[AC-2.1] 가짜 시계로 13분에 경고, 15분에 끝난다', () => {
    const s = fakeStorage()
    startIdleClock(s, Date.now())
    const t = tab(s)

    vi.advanceTimersByTime(13 * MIN - 1_000)
    expect(t.phase()).toBe('active')

    vi.advanceTimersByTime(1_000)
    expect(t.phase()).toBe('warning')
    expect(t.w.getStatus()).toEqual({ phase: 'warning', remainingMs: 2 * MIN })
    expect(t.onExpire).not.toHaveBeenCalled()

    vi.advanceTimersByTime(2 * MIN)
    expect(t.phase()).toBe('expired')
    expect(t.onExpire).toHaveBeenCalledTimes(1)

    // 끝난 뒤에는 다시 부르지 않는다
    vi.advanceTimersByTime(5 * MIN)
    expect(t.onExpire).toHaveBeenCalledTimes(1)
  })

  it('[AC-2.3] 경고 중 계속하기·키·클릭을 누르면 시계가 처음부터다', () => {
    const s = fakeStorage()
    startIdleClock(s, Date.now())
    const t = tab(s)

    vi.advanceTimersByTime(14 * MIN)
    expect(t.phase()).toBe('warning')

    t.w.activity('strong') // [계속하기]·키·클릭·터치
    // 누른 즉시 닫힌다(다음 초를 기다리지 않음)
    expect(t.phase()).toBe('active')
    expect(t.seen.at(-1)).toEqual({ phase: 'active' })

    vi.advanceTimersByTime(13 * MIN - 1_000)
    expect(t.phase()).toBe('active')
    vi.advanceTimersByTime(1_000)
    expect(t.phase()).toBe('warning')
    expect(t.onExpire).not.toHaveBeenCalled()
  })

  it('[AC-2.4] 경고 중 마우스 움직임·스크롤로는 경고가 닫히지 않는다', () => {
    const s = fakeStorage()
    startIdleClock(s, Date.now())
    const t = tab(s)

    vi.advanceTimersByTime(13 * MIN)
    expect(t.phase()).toBe('warning')

    t.w.activity('weak')
    vi.advanceTimersByTime(1_000)
    expect(t.phase()).toBe('warning')

    vi.advanceTimersByTime(2 * MIN)
    expect(t.onExpire).toHaveBeenCalledTimes(1)
  })

  it('[AC-2.5] 남은 시간은 N분 NN초 글자다', () => {
    expect(formatRemaining(2 * MIN)).toBe('2분 00초')
    expect(formatRemaining(112_000)).toBe('1분 52초')
    expect(formatRemaining(9_000)).toBe('0분 09초')
    // 1초가 안 남아도 0초 전에는 1초로(0분 00초인데 창이 떠 있지 않게)
    expect(formatRemaining(400)).toBe('0분 01초')
    expect(formatRemaining(-5)).toBe('0분 00초')
  })
})

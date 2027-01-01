'use client'

import { useEffect } from 'react'

import { type Activity, IdleWatcher } from '@/lib/idle'

// 15분 시계에 넘길 활동(스펙 09 AC-1.2·"정한 것" 3, D-024).
// 키·클릭·터치 = strong(경고도 닫음), 마우스 움직임·스크롤 = weak(경고 전에만)
const EVENTS: [string, Activity][] = [
  ['keydown', 'strong'],
  ['pointerdown', 'strong'],
  ['pointermove', 'weak'],
  ['wheel', 'weak'],
  ['scroll', 'weak'],
]

// capture: 안쪽 화면이 이벤트 전파를 막아도 센다. scroll은 버블링하지 않아 capture로만 window에 온다
const OPTS = { capture: true, passive: true }

export function listenActivity(on: (kind: Activity) => void): () => void {
  const handlers = EVENTS.map(([name, kind]) => [name, () => on(kind)] as const)
  handlers.forEach(([name, fn]) => window.addEventListener(name, fn, OPTS))
  return () => handlers.forEach(([name, fn]) => window.removeEventListener(name, fn, OPTS))
}

// AuthGate 밖에서 활동만 세는 곳(SC-03 새 판 동의 — 세션이 있는 화면). 타이머·경고는 없다.
// 끝난 시계는 감시자 규칙대로 되살리지 않는다(AC-1.4) — 앞 학생이 두고 간 화면에서 다음 사람이 움직여도 그대로
export function useIdleActivity(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const w = new IdleWatcher({
      storage: localStorage,
      now: Date.now,
      onStatus: () => {},
      onExpire: () => {},
    })
    return listenActivity((kind) => w.activity(kind))
  }, [enabled])
}

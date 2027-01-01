'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { broadcastLogout } from '@/_components/auth-gate'
import { apiWrite } from '@/lib/api'
import type { Me, MeResult } from '@/lib/auth-guard'
import {
  agree,
  formFromMe,
  leave,
  type ConsentDeps,
  type ConsentScreen as Screen,
} from '@/lib/consent'
import { startIdleClockNow } from '@/lib/idle'

import { ConsentView } from './consent-view'

const deps: ConsentDeps = { write: apiWrite, broadcastLogout }

async function fetchMe(signal: AbortSignal): Promise<MeResult | null> {
  try {
    const res = await fetch('/api/v2/me', { cache: 'no-store', signal })
    if (res.status === 401) return { status: 'unauthenticated' }
    if (!res.ok) return null
    return { status: 'authenticated', me: (await res.json()) as Me }
  } catch {
    return null
  }
}

// SC-03 — AuthGate 밖에 둔다: 처음 온 학생은 아직 세션이 없고(가입 대기 쿠키만),
// 새 판 학생은 AuthGate가 여기로 돌려보낸다(AC-4.1). 이 화면은 학생 글을 읽지도 보이지도 않는다.
export function ConsentScreen() {
  const router = useRouter()
  const [screen, setScreen] = useState<Screen | { kind: 'checking' }>({ kind: 'checking' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 같은 틱에 두 번 눌러도 한 번만(상태는 다음 그리기에서야 바뀐다, AC-2.5)
  const sending = useRef(false)

  // [다시 확인]을 누를 때마다 올려 아래 확인을 다시 돌린다
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void fetchMe(controller.signal).then((result) => {
      if (!controller.signal.aborted) setScreen(formFromMe(result))
    })
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    if (screen.kind === 'go') router.replace(screen.to)
  }, [screen, router])

  if (screen.kind !== 'form') {
    return (
      <div
        aria-live="polite"
        className="mx-auto flex max-w-180 flex-col items-start gap-4 py-10 text-fg-3"
      >
        {screen.kind === 'check-failed' ? (
          <>
            로그인 상태를 확인하지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.
            <Button
              variant="outline"
              onClick={() => {
                setScreen({ kind: 'checking' })
                setAttempt((n) => n + 1)
              }}
            >
              다시 확인
            </Button>
          </>
        ) : (
          '확인하고 있어요…'
        )}
      </div>
    )
  }

  const { form } = screen
  const run = async (action: typeof agree) => {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setError(null)
    const outcome = await action(form, deps)
    if (outcome.kind === 'go') {
      // 동의 성공('/'로)이면 15분 시계를 새로 건다 — 약관을 15분 넘게 읽었어도 동의하자마자 로그아웃되지 않게(스펙 09 "정한 것" 1)
      if (action === agree && outcome.to === '/') startIdleClockNow()
      router.replace(outcome.to)
      return // 떠나는 중에는 버튼을 다시 열지 않는다
    }
    sending.current = false
    setBusy(false)
    setError(outcome.message)
  }

  return (
    <ConsentView
      mode={form.mode}
      busy={busy}
      error={error}
      onAgree={() => void run(agree)}
      onLeave={() => void run(leave)}
    />
  )
}

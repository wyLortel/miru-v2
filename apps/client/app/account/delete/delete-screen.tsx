'use client'

import { useRef, useState } from 'react'

import { useAuth } from '@/_components/auth-gate'
import { canWithdraw, withdraw, type AccountDeps } from '@/lib/account'
import { apiWrite } from '@/lib/api'

import { DeleteView } from './delete-view'

const deps: AccountDeps = { write: apiWrite }

// SC-14 — AuthGate(옛 판 허용) 안. 15분 시계·가리기·다른 탭 알림을 다른 개인 화면과 똑같이 받는다:
// 밖에 두면 15분 지난 앞 학생 세션으로 다음 사람이 탈퇴시킬 수 있다(공용 PC, 큰일 2)
export function DeleteScreen() {
  const { me, withdrawn, recheck } = useAuth()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 같은 틱에 두 번 눌러도 한 번만(상태는 다음 그리기에서야 바뀐다, AC-12.9)
  const sending = useRef(false)

  const onWithdraw = async () => {
    if (sending.current || !canWithdraw(text)) return
    sending.current = true
    setBusy(true)
    setError(null)
    const outcome = await withdraw(me.csrfToken, deps)
    if (outcome.kind === 'withdrawn') {
      // 가드가 개인 화면을 내리고 다른 탭에 알린 뒤 AuthGate가 SC-02 탈퇴 문구로 보낸다(AC-12.10)
      withdrawn()
      return
    }
    if (outcome.kind === 'expired') {
      // 지웠다고 말하지 않는다 — 다시 확인해 401이면 AuthGate가 SC-02 만료 문구로 보낸다(AC-12.11)
      recheck()
      return
    }
    sending.current = false
    setBusy(false)
    setError(outcome.message) // 머문다. 입력칸 글은 그대로(AC-12.12)
  }

  return (
    <DeleteView
      text={text}
      onText={setText}
      busy={busy}
      error={error}
      onWithdraw={() => void onWithdraw()}
    />
  )
}

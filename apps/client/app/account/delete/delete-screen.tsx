'use client'

import { useRef, useState } from 'react'

import { useAuth } from '@/_components/auth-gate'
import { submitWithdraw } from '@/lib/account'
import { apiWrite } from '@/lib/api'

import { DeleteView } from './delete-view'

// SC-14 — AuthGate(옛 판 허용) 안. 15분 시계·가리기·다른 탭 알림을 다른 개인 화면과 똑같이 받는다:
// 밖에 두면 15분 지난 앞 학생 세션으로 다음 사람이 탈퇴시킬 수 있다(공용 PC, 큰일 2).
// 누르기 → 보내기 → 갈래는 lib/account.ts submitWithdraw(시험은 account.test). 여기는 상태만 잇는다
export function DeleteScreen() {
  const { me, withdrawn, recheck } = useAuth()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sending = useRef(false)

  const onWithdraw = async () => {
    const result = await submitWithdraw(
      text,
      me.csrfToken,
      sending,
      { write: apiWrite, withdrawn, recheck },
      () => {
        setBusy(true)
        setError(null)
      },
    )
    // withdrawn·recheck 뒤에는 AuthGate가 SC-02로 보낸다 — 버튼은 잠근 채 둔다
    if (result.kind === 'stay') {
      setBusy(false)
      setError(result.message) // 입력칸 글은 그대로(AC-12.12)
    }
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

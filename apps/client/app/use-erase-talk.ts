'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'

import { useAuth, usePrivateKey } from '@/_components/auth-gate'
import { apiWrite } from '@/lib/api'

import { whenShown } from './roadmap/motion'

// [지금 지우기]의 대화 지우기(API-13, 스펙 39) — SC-04와 SC-05가 함께 쓴다. 확인 창을 지난 뒤에만 부른다
export function useEraseTalk() {
  const client = useQueryClient()
  const { me, recheck } = useAuth()
  const privateKey = usePrivateKey()

  // 알림은 가드 밖에 뜬다 → 로그인을 확인하느라 가린 동안에는 기다리고, 로그아웃하거나 접속이 바뀌면 버린다(공용 PC)
  const alive = useRef(false)
  const waiting = useRef(() => {})
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      waiting.current()
    }
  }, [])
  const notify = (text: string) => {
    const main = document.getElementById('main') // 가드 안쪽
    if (!alive.current || !main) return
    waiting.current()
    waiting.current = whenShown(main, () => void toast(text, { position: 'top-center' }))
  }

  return async (code: string) => {
    const result = await apiWrite('/api/v2/question/talk', {
      method: 'DELETE',
      csrfToken: me.csrfToken,
      questionCode: code,
    })
    // 받아 둔 대화가 있으면 그것도 버린다 — 남기면 지운 대화가 다시 열 때 잠깐 보인다(공용 PC)
    if (result.ok) client.removeQueries({ queryKey: privateKey(['talk', code]) })
    // 실패해도 다시 읽는다: 지워졌는데 응답만 잃었을 수 있다
    void client.invalidateQueries({ queryKey: privateKey(['questions']) })
    if (!result.ok && result.reason === 'expired') return recheck()
    const body = result.ok ? await result.response.json().catch(() => null) : null
    const left = (body as { drafts_left?: unknown } | null)?.drafts_left
    if (typeof left !== 'number') {
      notify('대화를 지우지 못했어요. 잠시 뒤 다시 눌러 주세요.')
      // 403은 이 탭의 위조 방지 값이 옛것이라는 뜻이다. 말없이 다시 확인만 하면 지워진 줄 알고 떠난다
      if (!result.ok && result.reason === 'forbidden') recheck()
      return
    }
    notify(`대화는 지웠어요.${left ? ` 칸에 담긴 말 ${left}문장은 남아 있어요.` : ''}`)
  }
}

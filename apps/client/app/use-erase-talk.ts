'use client'

import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { useAuth, usePrivateKey } from '@/_components/auth-gate'
import { apiWrite } from '@/lib/api'

// [지금 지우기]의 대화 지우기(API-13, 스펙 39) — SC-04와 SC-05가 함께 쓴다. 확인 창을 지난 뒤에만 부른다
export function useEraseTalk() {
  const client = useQueryClient()
  const { me, recheck } = useAuth()
  const privateKey = usePrivateKey()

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
    if (!result.ok) {
      if (result.reason !== 'failed') return recheck()
      toast('대화를 지우지 못했어요. 잠시 뒤 다시 눌러 주세요.', { position: 'top-center' })
      return
    }
    const left = (
      (await result.response.json().catch(() => null)) as { drafts_left: number } | null
    )?.drafts_left
    toast(`대화는 지웠어요.${left ? ` 칸에 담긴 말 ${left}문장은 남아 있어요.` : ''}`, {
      position: 'top-center',
    })
  }
}

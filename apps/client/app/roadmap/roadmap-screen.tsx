'use client'

import { useEffect, useRef } from 'react'
import { toast } from 'sonner'

import { useAuth, usePrivateQuery } from '@/_components/auth-gate'
import { destinationOf, type QuestionList, type QuestionRow } from '@/lib/roadmap'

import { useEraseTalk } from '../use-erase-talk'

import { RoadmapView } from './roadmap-view'

class SignedOut extends Error {}

async function fetchQuestions(signal: AbortSignal): Promise<QuestionList> {
  const res = await fetch('/api/v2/questions', { cache: 'no-store', signal })
  if (res.status === 401) throw new SignedOut()
  if (!res.ok) throw new Error(`questions ${res.status}`)
  return (await res.json()) as QuestionList
}

// 대화(SC-06, #130)·내 답변(SC-08, #135) 화면이 생기면 여기서 이동한다.
// 문항 코드는 주소에 넣지 않고 넘긴다(AC-19.16, API 원칙 P1)
function board(q: QuestionRow) {
  const where = destinationOf(q) === 'answer' ? '내 답변' : '대화'
  toast(`${where} 화면은 준비하고 있어요.`, { position: 'top-center' })
}

export function RoadmapScreen() {
  const { recheck } = useAuth()
  const query = usePrivateQuery(['questions'], fetchQuestions)
  const { data, error, refetch } = query
  const erase = useEraseTalk()

  // 받아 둔 목록이 있어도 들어올 때마다 다시 읽는다 — 방금 저장·작성 완료한 카드가 1분 동안 옛 상태로 보이지 않게
  useEffect(() => {
    void refetch({ cancelRefetch: false })
  }, [refetch])

  // 세션이 끝났으면 오류 띠가 아니라 가드가 로그인 안내로 보낸다
  // 같은 401에는 한 번만: recheck는 가드가 다시 그려질 때마다 새 함수라, 그대로 기대면 확인이 끝없이 되풀이된다
  const handled = useRef<Error | null>(null)
  useEffect(() => {
    if (!(error instanceof SignedOut) || handled.current === error) return
    handled.current = error
    recheck()
  }, [error, recheck])

  return (
    <RoadmapView
      state={
        data
          ? { status: 'ready', list: data }
          : error && !query.isFetching
            ? { status: 'error' }
            : { status: 'loading' }
      }
      onRetry={() => void refetch()}
      onBoard={board}
      onErase={(code) => void erase(code)}
    />
  )
}

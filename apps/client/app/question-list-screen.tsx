'use client'

import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { useAuth, usePrivateQuery } from '@/_components/auth-gate'
import { fetchQuestionList } from '@/lib/question-list'
import { destinationOf } from '@/lib/roadmap'
import { pickQuestion } from '@/lib/talk-tab'

import { QuestionListView, type ListState } from './question-list-view'
import { useEraseTalk } from './use-erase-talk'

// 내 답변(#135)·모아 보기(#137) 화면이 생기면 여기만 바꾼다(스펙 18 정한 것 1)
const notReady = () => toast('이 화면은 준비하고 있어요.')

// SC-04 배선. 받은 목록은 개인 자료 키 아래에 있어 로그아웃·계정 바뀜 때 가드가 지운다
export function QuestionListScreen() {
  const router = useRouter()
  const { recheck } = useAuth()
  // gcTime: 로드맵이 앞 상태와 비교하도록 로그아웃까지 들고 있는다(AC-37.20)
  const { data, isFetching, refetch } = usePrivateQuery(
    ['questions'],
    (signal) => fetchQuestionList(signal, recheck),
    { gcTime: Infinity },
  )
  const erase = useEraseTalk()
  // 로드맵과 같은 규칙으로 간다(AC-37.2). 문항 코드는 주소에 넣지 않는다(P1)
  const open = (code: string) => {
    const q = data?.questions.find((x) => x.code === code)
    if (!q || destinationOf(q) === 'answer') return notReady()
    pickQuestion(code)
    router.push('/talk')
  }
  // 한 번 받은 목록은 다시 읽기가 실패해도 그대로 보인다
  const state: ListState = data
    ? { kind: 'ready', data }
    : { kind: isFetching ? 'loading' : 'error' }
  return (
    <QuestionListView
      state={state}
      onRetry={() => void refetch()}
      onOpen={open}
      onCollection={notReady}
      onErase={(code) => void erase(code)}
    />
  )
}

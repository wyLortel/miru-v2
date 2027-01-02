'use client'

import { toast } from 'sonner'

import { useAuth, usePrivateQuery } from '@/_components/auth-gate'
import { fetchQuestionList } from '@/lib/question-list'

import { QuestionListView, type ListState } from './question-list-view'
import { useEraseTalk } from './use-erase-talk'

// 대화(#130)·내 답변(#135)·모아 보기(#137) 화면이 생기면 여기만 바꾼다(스펙 18 정한 것 1)
const notReady = () => toast('이 화면은 준비하고 있어요.')

// SC-04 배선. 받은 목록은 개인 자료 키 아래에 있어 로그아웃·계정 바뀜 때 가드가 지운다
export function QuestionListScreen() {
  const { recheck } = useAuth()
  const { data, isFetching, refetch } = usePrivateQuery(['questions'], (signal) =>
    fetchQuestionList(signal, recheck),
  )
  const erase = useEraseTalk()
  // 한 번 받은 목록은 다시 읽기가 실패해도 그대로 보인다
  const state: ListState = data
    ? { kind: 'ready', data }
    : { kind: isFetching ? 'loading' : 'error' }
  return (
    <QuestionListView
      state={state}
      onRetry={() => void refetch()}
      onOpen={notReady}
      onCollection={notReady}
      onErase={(code) => void erase(code)}
    />
  )
}

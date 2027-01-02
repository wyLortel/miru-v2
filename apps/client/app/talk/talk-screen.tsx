'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'

import { useAuth, usePrivateKey, usePrivateQuery } from '@/_components/auth-gate'
import { deadlineDay, fetchQuestionList, statusOf } from '@/lib/question-list'
import {
  applyTurn,
  isWaiting,
  MAX_TEXT,
  openTalk,
  OpenError,
  restoreText,
  sendIdFor,
  sendTurn,
  type Opened,
  type SendFailure,
} from '@/lib/talk'
import { keptInput, pickedQuestion } from '@/lib/talk-tab'

import { TalkLoading, TalkProblem, TalkView, type Head, type Notice } from './talk-view'

// SC-06 배선 — docs/spec/37-talk-screen.md
export function TalkScreen() {
  const router = useRouter()
  const [code] = useState(pickedQuestion) // AuthGate 안이라 늘 브라우저에서만 그린다
  useEffect(() => {
    if (!code) router.replace('/')
  }, [code, router])
  return code ? <Talking code={code} /> : null
}

// 정리 확인(SC-07)이 생기면 여기서 이동한다
const wrapup = () =>
  toast('정리 확인 화면은 준비하고 있어요. 칸에 담긴 말은 그대로 있어요.', {
    position: 'top-center',
  })

const KEPT = '쓴 글은 입력창에 그대로 있어요.'
const FAILED: Notice = {
  tone: 'error',
  title: '답을 받지 못했어요.',
  body: `${KEPT} 그대로 다시 보내도 같은 말이 두 번 남지 않아요.`,
}
const NOTICE: Record<SendFailure, Notice> = {
  failed: FAILED,
  recheck: FAILED,
  not_saved: {
    tone: 'error',
    title: '지금은 저장할 수 없어요.',
    body: `${KEPT} 잠시 뒤 다시 보내 주세요.`,
  },
  stale: {
    tone: 'info',
    title: '다른 창에서 먼저 바뀌어서 최신 내용으로 다시 불러왔어요.',
    body: `${KEPT} 확인하고 보내 주세요.`,
  },
  pending: {
    tone: 'info',
    title: '앞 말에 답하는 중이에요. 잠시 뒤 다시 보내 주세요.',
    body: KEPT,
  },
  gone: {
    tone: 'info',
    title: '이어 하던 대화가 지워져서 방금 쓴 글은 보내지 않았어요.',
    body: '입력창에 그대로 있어요.',
  },
}

const FLASH_MS = 1_800
// 답 없이 남은 말: 서버는 10초가 지나면 안내로 풀어 준다(AC-23.12) → 그만큼만 다시 읽는다
const POLL_MS = 2_000
const MAX_POLLS = 6

function Talking({ code }: { code: string }) {
  const client = useQueryClient()
  const { me, recheck } = useAuth()
  const { csrfToken } = me
  const privateKey = usePrivateKey()
  const talkKey = privateKey(['talk', code])

  const questions = usePrivateQuery(['questions'], (signal) => fetchQuestionList(signal, recheck), {
    gcTime: Infinity,
    refetchOnWindowFocus: false,
  })
  // 스스로 다시 읽지 않는다 — 보내는 중에 바뀌면 방금 한 말이 두 번 보일 수 있다
  const opened = usePrivateQuery(['talk', code], () => openTalk(code, csrfToken), {
    staleTime: Infinity,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  // 쓰던 글은 접속마다 따로다. 다른 학생의 화면에서는 이 열쇠를 만들 수 없다
  const inputKey = `${csrfToken}/${code}`
  useState(() => keptInput.open(inputKey))
  const { text } = useSyncExternalStore(keptInput.subscribe, () => keptInput.get(inputKey))

  const [pending, setPending] = useState<{ base: Opened; text: string } | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [flash, setFlash] = useState<readonly string[]>([])
  const [polls, setPolls] = useState(0)

  const data = opened.data
  // 답을 붙이면 data가 바뀌어 보낸 말 겹침이 저절로 사라진다
  const sending = pending !== null && pending.base === data ? pending : null
  const waiting = data !== undefined && !sending && isWaiting(data.talk) && polls < MAX_POLLS
  const thinking = sending !== null || waiting

  async function reload() {
    try {
      const { talk } = await openTalk(code, csrfToken)
      // 그 사이 로그아웃했으면 자리가 없다. 지운 글을 되살리지 않는다
      if (client.getQueryData(talkKey)) {
        client.setQueryData<Opened>(talkKey, { talk, resumed: false })
      }
    } catch (e) {
      if (e instanceof OpenError && e.reason === 'recheck') recheck()
    }
  }

  // 떠날 때 질문 리스트를 무효로 한다. 아니면 방금 한 이야기가 "미작성"으로 보인다(AC-37.20)
  const mounted = useRef(false)
  const questionsKey = privateKey(['questions'])
  const forgetQuestions = useRef(() => {})
  useEffect(() => {
    forgetQuestions.current = () =>
      void client.invalidateQueries({
        queryKey: questionsKey,
        // 이 화면이 떠 있는 동안에는 한마디마다 목록을 다시 읽지 않는다
        refetchType: mounted.current ? 'none' : 'active',
      })
  })
  useEffect(() => {
    mounted.current = true
    return () => {
      forgetQuestions.current()
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (flash.length === 0) return
    const timer = setTimeout(() => setFlash([]), FLASH_MS)
    return () => clearTimeout(timer)
  }, [flash])

  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => void reload().then(() => setPolls((n) => n + 1)), POLL_MS)
    return () => clearTimeout(timer)
    // reload는 그릴 때마다 새 함수다. 넣으면 기다리던 시계가 그때마다 처음부터 다시 간다
    // (code·csrfToken이 바뀌면 이 화면은 통째로 새로 만들어진다)
  }, [waiting, polls]) // eslint-disable-line react-hooks/exhaustive-deps

  // 세션이 끝났으면 가드가 로그인 안내로 보낸다. 같은 오류에는 한 번만(roadmap-screen과 같은 이유)
  const handled = useRef<Error | null>(null)
  const { error } = opened
  useEffect(() => {
    if (!(error instanceof OpenError) || error.reason !== 'recheck') return
    if (handled.current === error) return
    handled.current = error
    recheck()
  }, [error, recheck])

  async function send() {
    if (!data || thinking || text.trim() === '' || text.length > MAX_TEXT) return
    const said = text
    const id = sendIdFor(keptInput.get(inputKey).attempt, said)
    keptInput.set(inputKey, { text: '', attempt: { id, text: said } })
    setPending({ base: data, text: said })
    setNotice(null)
    setPolls(0)

    const { version } = data.talk
    const result = await sendTurn({ code, csrfToken, id, version, text: said })
    if (result.kind === 'done') {
      keptInput.set(inputKey, { attempt: null })
      // 보내는 사이 대화를 다시 읽었으면(다른 화면에 다녀옴) 붙이지 않고 새로 읽는다
      const next =
        client.getQueryData(talkKey) === data ? applyTurn(data.talk, said, result.turn) : null
      if (next) client.setQueryData<Opened>(talkKey, { talk: next, resumed: false })
      else {
        await reload()
        setPending(null)
      }
      setFlash([...new Set(result.turn.placed.map((p) => p.slot))])
    } else {
      // 글을 먼저 돌려놓는다. 그 뒤의 일이 실패해도 글은 남는다(AC-37.7)
      keptInput.set(inputKey, { text: restoreText(said, keptInput.get(inputKey).text) })
      if (result.kind === 'recheck') recheck()
      if (['gone', 'stale', 'pending'].includes(result.kind)) await reload()
      setPending(null)
      setNotice(NOTICE[result.kind])
    }
    forgetQuestions.current()
  }

  const q = questions.data?.questions.find((x) => x.code === code)
  const begun =
    data?.talk.messages.some((m) => m.role === 'student') ||
    data?.talk.slots.some((s) => s.drafts.length > 0)
  const status = q && statusOf(q)
  const head: Head | null =
    q && status ? { question: q, status: status === '미작성' && begun ? '작성 중' : status } : null

  if (!data) {
    if (!opened.isFetching && error) {
      const reason = error instanceof OpenError ? error.reason : 'failed'
      return <TalkProblem head={head} reason={reason} onRetry={() => void opened.refetch()} />
    }
    return <TalkLoading head={head} />
  }
  const until = q?.expires_at && !questions.isFetching ? deadlineDay(q.expires_at) : null
  return (
    <TalkView
      head={head}
      talk={data.talk}
      said={sending?.text}
      thinking={thinking}
      resumedUntil={data.resumed ? until : undefined}
      notice={notice}
      flash={flash}
      text={text}
      onText={(next) => keptInput.set(inputKey, { text: next })}
      onSend={() => void send()}
      onWrapup={wrapup}
    />
  )
}

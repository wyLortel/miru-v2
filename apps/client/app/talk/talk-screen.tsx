'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'

import { useAuth, usePrivateKey, usePrivateQuery } from '@/_components/auth-gate'
import { deadlineDay, fetchQuestionList, statusOf } from '@/lib/question-list'
import {
  applyTurn,
  editSlots,
  isWaiting,
  keepChips,
  MAX_TEXT,
  openTalk,
  OpenError,
  restoreText,
  sendIdFor,
  sendTurn,
  type Opened,
  type SendFailure,
  type SlotEdit,
  type Talk,
} from '@/lib/talk'
import { hiddenTalk, keptInput, pickedQuestion } from '@/lib/talk-tab'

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

const say = (text: string) => toast(text, { position: 'top-center' })

const KEPT = '쓴 글은 입력창에 그대로 있어요.'
const FAILED: Notice = { tone: 'error', title: '답을 받지 못했어요.', body: KEPT }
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
    title: '대화가 그사이 바뀌어서 최신 내용으로 다시 불러왔어요.',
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

// 같은 번호로 나가는 것은 글이 그대로일 때뿐이다. 고쳤거나 더 쓴 글과 합쳐졌으면 이 약속을 하지 않는다(AC-37.6)
const AGAIN = `${KEPT} 그대로 다시 보내도 같은 말이 두 번 남지 않아요.`

const FLASH_MS = 1_800
// 답 없이 남은 말: 10초가 지나면 대화를 읽을 때 늦음 안내가 붙어 온다(AC-32.13) → 그만큼만 다시 읽는다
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
  // 쓰던 글은 접속마다 따로다. 다른 학생의 화면에서는 이 열쇠를 만들 수 없다
  const inputKey = `${csrfToken}/${code}`
  useState(() => keptInput.open(inputKey))

  // 들어올 때만 읽는다. 그 밖에는 이 화면이 필요할 때 reload로 읽는다
  const readTalk = async () => {
    const fresh = await openTalk(code, csrfToken)
    // 새로 읽었으면 앞의 실패 안내는 옛말이다(그 말의 답이 이미 보일 수 있다). 글은 그대로 둔다
    keptInput.set(inputKey, { outdated: false, failure: null })
    return fresh
  }
  const opened = usePrivateQuery(['talk', code], readTalk, {
    staleTime: Infinity,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  const kept = useSyncExternalStore(keptInput.subscribe, () => keptInput.get(inputKey))
  const { text, sending, failure } = kept
  const hidden = useSyncExternalStore(hiddenTalk.subscribe, hiddenTalk.get)

  const [flash, setFlash] = useState<readonly string[]>([])
  const [polls, setPolls] = useState(0)

  const data = opened.data
  const waiting = data !== undefined && !sending && isWaiting(data.talk) && polls < MAX_POLLS
  // 판이 올랐으면 서버가 이미 저장해서 읽은 대화에 들어 있다 → 겹쳐 그리지 않는다
  const said = sending && data && data.talk.version <= sending.version ? sending.text : null

  // 다시 읽기는 한 번에 하나씩: 먼저 떠난 읽기가 늦게 와서 뺀 문장이나 방금 온 답을 되돌리지 않게.
  // 판 숫자로는 가를 수 없다 — 대화가 새로 열리면 판이 작아진다
  const reading = useRef<Promise<unknown>>(Promise.resolve())
  const reload = () => {
    const mine = reading.current.then(readAgain)
    reading.current = mine
    return mine
  }

  // 못 읽었으면 false
  async function readAgain() {
    try {
      const { talk } = await openTalk(code, csrfToken)
      show(talk)
      return true
    } catch (e) {
      if (e instanceof OpenError && e.reason === 'recheck') recheck()
      return false
    }
  }

  function show(talk: Talk) {
    // 그 사이 로그아웃했으면 자리가 없다. 지운 글을 되살리지 않는다
    if (!client.getQueryData(talkKey)) return
    // 먼저 떠난 읽기가 늦게 와서 새 대화를 옛것으로 덮지 않게
    void client.cancelQueries({ queryKey: talkKey, exact: true })
    client.setQueryData<Opened>(talkKey, (now) => ({
      talk: now ? keepChips(talk, now.talk) : talk,
      // 말이 늘지 않았으면(옮기기·빼기) 지워지는 날짜 줄은 그대로다(AC-37.3)
      resumed: now?.resumed === true && now.talk.messages.length === talk.messages.length,
    }))
  }

  // 대화가 바뀐 것을 안 뒤의 다시 읽기. 실패하면 옛 대화를 최신인 것처럼 두지 않는다
  async function refresh() {
    const read = await reload()
    keptInput.set(inputKey, { outdated: !read })
    return read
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

  const pollOnce = useEffectEvent(() => void reload().then(() => setPolls((n) => n + 1)))
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(pollOnce, POLL_MS)
    return () => clearTimeout(timer)
  }, [waiting, polls])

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
    if (!data || sending || waiting || text.trim() === '' || text.length > MAX_TEXT) return
    const { version } = data.talk
    const id = sendIdFor(keptInput.get(inputKey).attempt, text)
    keptInput.set(inputKey, {
      text: '',
      attempt: { id, text },
      sending: { text, version },
      failure: null,
    })
    setPolls(0)

    const result = await sendTurn({ code, csrfToken, id, version, text })
    if (result.kind === 'done') {
      // 보내는 사이 다른 화면에 다녀왔으면 대화를 이미 새로 읽었을 수 있다 → 지금 것에 붙인다
      const now = client.getQueryData<Opened>(talkKey)
      const next = now && applyTurn(now.talk, text, result.turn)
      if (next) show(next)
      else if (now) await refresh()
      keptInput.set(inputKey, { attempt: null, sending: null })
      setFlash([...new Set(result.turn.placed.map((p) => p.slot))])
    } else {
      // 글을 먼저 돌려놓는다. 그 뒤의 일이 실패해도 글은 남는다(AC-37.7)
      keptInput.set(inputKey, {
        text: restoreText(text, keptInput.get(inputKey).text),
        sending: null,
        failure: result.kind,
      })
      if (result.kind === 'recheck') recheck()
      if (['gone', 'stale', 'pending'].includes(result.kind)) await refresh()
    }
    forgetQuestions.current()
  }

  // 칸·첫마디의 인용·판이 함께 바뀌므로 화면에서 흉내 내지 않고 서버의 대화를 다시 읽는다(AC-40.19).
  // 이어서 눌러도 한 번에 하나씩: 먼저 읽은 것이 나중 것을 덮지 않게
  const editing = useRef<Promise<unknown>>(Promise.resolve())
  const edit = (change: SlotEdit) =>
    (editing.current = editing.current.then(async () => {
      const result = await editSlots({ code, csrfToken }, change)
      if (result === 'recheck') return recheck()
      if (result === 'failed') {
        const what = 'move' in change ? '옮기지' : '빼지'
        return say(`문장을 ${what} 못했어요. 잠시 뒤 다시 눌러 주세요.`)
      }
      const read = await refresh()
      if (result === 'unknown') {
        if (read) say('연결이 끊겨서 대화를 최신 내용으로 다시 불러왔어요.')
      } else if (result === 'gone') say(NOTICE.stale.title)
      else if ('move' in change) setFlash([change.to])
      forgetQuestions.current()
    }))

  const q = questions.data?.questions.find((x) => x.code === code)
  const begun =
    data?.talk.messages.some((m) => m.role === 'student') ||
    data?.talk.slots.some((s) => s.drafts.length > 0)
  const status = q && statusOf(q)
  const head: Head | null =
    q && status ? { question: q, status: status === '미작성' && begun ? '작성 중' : status } : null

  // 앞서 읽은 대화가 있어도 최신이 아니면 보이지 않는다 — 방금 한 말이 사라진 것처럼 보인다(큰일 2)
  if (kept.outdated) {
    return <TalkProblem head={head} reason="failed" onRetry={() => void refresh()} />
  }
  if (error && !opened.isFetching) {
    const reason = error instanceof OpenError ? error.reason : 'failed'
    return <TalkProblem head={head} reason={reason} onRetry={() => void opened.refetch()} />
  }
  if (!data) return <TalkLoading head={head} />

  const notice = failure && NOTICE[failure]
  const until = q?.expires_at && !questions.isFetching ? deadlineDay(q.expires_at) : null
  return (
    <TalkView
      head={head}
      talk={data.talk}
      said={said}
      thinking={sending !== null || waiting}
      resumedUntil={data.resumed ? until : undefined}
      notice={
        notice === FAILED && text === kept.attempt?.text ? { ...FAILED, body: AGAIN } : notice
      }
      flash={flash}
      hidden={hidden}
      onHide={hiddenTalk.set}
      text={text}
      onText={(next) => keptInput.set(inputKey, { text: next })}
      onSend={() => void send()}
      onWrapup={wrapup}
      onMove={(move, to) => void edit({ move, to })}
      onDrop={(remove) => void edit({ remove })}
    />
  )
}

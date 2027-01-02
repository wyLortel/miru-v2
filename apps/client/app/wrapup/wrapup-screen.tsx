'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { useAuth, usePrivateKey, usePrivateQuery } from '@/_components/auth-gate'
import { fetchQuestionList, statusOf } from '@/lib/question-list'
import { pickedQuestion } from '@/lib/talk-tab'
import {
  checkSaved,
  chosenOf,
  openWrapup,
  saveWrapup,
  WrapupError,
  type Choices,
  type OpenedWrapup,
} from '@/lib/wrapup'

import { wait, whenShown } from '../roadmap/motion'
import type { Head, Notice } from '../talk/talk-view'
import { WrapupLoading, WrapupProblem, WrapupView } from './wrapup-view'

// SC-07 배선 — docs/spec/43-wrapup-screen.md
export function WrapupScreen() {
  const router = useRouter()
  const [code] = useState(pickedQuestion) // AuthGate 안이라 늘 브라우저에서만 그린다
  useEffect(() => {
    if (!code) router.replace('/')
  }, [code, router])
  return code ? <WrappingUp code={code} /> : null
}

const KEPT = '고른 문장은 그대로 있어요.'
const NOTICE = {
  stale: {
    tone: 'info',
    title: '다른 창에서 이야기가 이어졌어요. 최신 내용으로 다시 고를게요.',
    body: '바꾼 체크는 그대로 뒀어요. 확인하고 저장해 주세요.',
  },
  pending: {
    tone: 'info',
    title: '방금 한 말에 교수님이 답하는 중이라 아직 저장하지 않았어요.',
    body: '아무것도 지워지지 않았어요. 곧 새로 담긴 말까지 다시 보여 드릴게요.',
  },
  arrived: {
    tone: 'info',
    title: '칸에 담긴 말을 다시 불러왔어요.',
    body: '아직 저장하지 않았어요. 확인하고 저장해 주세요.',
  },
  not_saved: {
    tone: 'error',
    title: '저장하지 못했어요.',
    body: `${KEPT} 잠시 뒤 다시 눌러 주세요.`,
  },
  // 저장은 초안을 함께 지우므로 다시 눌러도 같은 문장이 두 번 들어가지 않는다(스펙 41)
  unknown: {
    tone: 'error',
    title: '저장됐는지 확인하지 못했어요.',
    body: `${KEPT} 다시 눌러도 같은 문장이 두 번 저장되지 않아요.`,
  },
} satisfies Record<string, Notice>

// 서버는 답을 기다리는 말을 10초까지만 지킨다(AC-41.21) → 그만큼만 다시 읽는다
const POLL_MS = 3_000
const MAX_POLLS = 4

function WrappingUp({ code }: { code: string }) {
  const client = useQueryClient()
  const router = useRouter()
  const { me, recheck } = useAuth()
  const ask = { code, csrfToken: me.csrfToken }
  const privateKey = usePrivateKey()
  const wrapupKey = privateKey(['wrapup', code])
  const questionsKey = privateKey(['questions'])

  const questions = usePrivateQuery(['questions'], (signal) => fetchQuestionList(signal, recheck), {
    gcTime: Infinity, // 로드맵이 앞 상태와 비교한다(AC-37.20)
    refetchOnWindowFocus: false,
  })
  // 고르는 중에 목록이 저절로 바뀌지 않게 들어올 때만 읽는다. 나가면 바로 버린다(학생 글)
  const opened = usePrivateQuery(['wrapup', code], () => openWrapup(ask), {
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const [choices, setChoices] = useState<Choices>({})
  const [notice, setNotice] = useState<Notice | null>(null)
  const [saving, setSaving] = useState(false)

  const alive = useRef(false)
  const forgetQuestions = useRef(() => {})
  useEffect(() => {
    forgetQuestions.current = () => void client.invalidateQueries({ queryKey: questionsKey })
  })
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      // 여기서 대화가 새로 열렸을 수 있다 → 질문 리스트가 다시 읽는다
      forgetQuestions.current()
    }
  }, [])

  const { error } = opened
  // 세션이 끝났으면 가드가 로그인 안내로 보낸다. 같은 오류에는 한 번만(talk-screen과 같은 이유)
  const handled = useRef<Error | null>(null)
  useEffect(() => {
    if (!(error instanceof WrapupError) || error.reason !== 'recheck') return
    if (handled.current === error) return
    handled.current = error
    recheck()
  }, [error, recheck])

  // 다시 읽어 바꿔 그린다. 못 읽었으면 옛 내용과 체크를 그대로 두고 이유를 준다
  async function reload(): Promise<OpenedWrapup | WrapupError> {
    try {
      const fresh = await openWrapup(ask)
      // 그 사이 로그아웃했거나 화면을 떠났으면 지운 글을 되살리지 않는다
      if (alive.current && client.getQueryData(wrapupKey)) client.setQueryData(wrapupKey, fresh)
      return fresh
    } catch (e) {
      return e instanceof WrapupError ? e : new WrapupError('failed')
    }
  }
  // 다시 읽은 결과에 맞는 안내. 초안이 남아 있으면 저장되지 않은 것이 확실하다(저장은 초안을 모두 지운다)
  function noticeAfter(read: OpenedWrapup | WrapupError, ok: Notice): Notice {
    if (!(read instanceof WrapupError)) return ok
    if (read.reason === 'recheck') recheck()
    return read.reason === 'empty' ? NOTICE.unknown : NOTICE.not_saved
  }

  function finish(count: number) {
    // 지워진 대화가 이 탭에 남아 다시 보이지 않게(공용 PC)
    client.removeQueries({ queryKey: privateKey(['talk', code]) })
    forgetQuestions.current()
    const main = document.getElementById('main') // 가드 안쪽. 알림은 가드 밖에 떠서 보일 때까지 기다린다
    if (!alive.current || !main) return
    whenShown(main, () => {
      toast(`내 답변에 ${count}문장을 저장했어요. 교수님과 나눈 대화는 지웠어요.`, {
        position: 'top-center',
      })
      // 내 답변 화면(#135)이 생기면 그리로 간다(스펙 43 정한 것 8)
      router.push('/')
    })
  }

  async function save(wrapup: OpenedWrapup['wrapup']) {
    const ids = chosenOf(wrapup.slots, choices).map((d) => d.id)
    if (saving || ids.length === 0) return
    setSaving(true)
    setNotice(null)
    // 저장됐으면 버튼을 잠근 채 떠난다
    const next = await trySave(wrapup, ids)
    if (!next) return
    setNotice(next)
    setSaving(false)
  }

  // 저장됐으면 null, 아니면 보여 줄 안내
  async function trySave(
    wrapup: OpenedWrapup['wrapup'],
    ids: readonly string[],
  ): Promise<Notice | null> {
    const result = await saveWrapup(ask, wrapup, ids)
    switch (result.kind) {
      case 'saved':
        finish(result.count)
        return null
      case 'recheck':
        recheck()
        return NOTICE.not_saved
      case 'stale':
        return noticeAfter(await reload(), NOTICE.stale)
      case 'pending': {
        setNotice(NOTICE.pending)
        let read: OpenedWrapup | WrapupError | null = null
        for (let n = 0; n < MAX_POLLS && alive.current; n++) {
          await wait(POLL_MS)
          read = await reload()
          // 답이 오면 대화의 판이 오른다
          if (read instanceof WrapupError || read.wrapup.talk_version !== wrapup.talk_version) break
        }
        return read && noticeAfter(read, NOTICE.arrived)
      }
      case 'gone': {
        // 404만으로는 저장된 것인지 지워진 것인지 모른다(AC-43.17)
        const checked = await checkSaved(ask, wrapup, ids)
        if (checked === 'saved') {
          finish(ids.length)
          return null
        }
        if (checked === 'recheck') recheck()
        return checked === 'recheck' ? NOTICE.unknown : noticeAfter(await reload(), NOTICE.arrived)
      }
      default:
        return NOTICE[result.kind]
    }
  }

  const q = questions.data?.questions.find((x) => x.code === code)
  const status = q && statusOf(q)
  // 칸에 담긴 말이 있어야 오는 화면이라 "미작성"일 수 없다
  const head: Head | null =
    q && status ? { question: q, status: status === '미작성' ? '작성 중' : status } : null

  if (error && !opened.isFetching) {
    const reason = error instanceof WrapupError ? error.reason : 'failed'
    return <WrapupProblem head={head} reason={reason} onRetry={() => void opened.refetch()} />
  }
  if (!opened.data) return <WrapupLoading head={head} />
  const { wrapup, restarted } = opened.data
  // 대화는 있는데 담긴 말이 없다(다른 창에서 모두 뺐다)
  if (wrapup.slots.every((s) => s.drafts.length === 0) && !saving)
    return <WrapupProblem head={head} reason="empty" onRetry={() => {}} />
  return (
    <WrapupView
      head={head}
      slots={wrapup.slots}
      choices={choices}
      onChoose={(id, on) => {
        setChoices((now) => ({ ...now, [id]: on }))
      }}
      restarted={restarted}
      closed={q?.retired_mine}
      notice={notice}
      saving={saving}
      onSave={() => void save(wrapup)}
    />
  )
}

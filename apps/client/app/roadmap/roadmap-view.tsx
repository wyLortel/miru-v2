'use client'

import { CircleAlert } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  cardText,
  changesOf,
  coreCards,
  deleteDay,
  isFirstVisit,
  pickSeason,
  restingTalks,
  shortName,
  startCard,
  taggedTitle,
  TOTAL_QUESTIONS,
  type QuestionList,
  type QuestionRow,
  type Season,
} from '@/lib/roadmap'

import { EraseDialog } from '../question-list-view'

import { Board, cardIn } from './board'
import { BoardMobile } from './board-mobile'
import { playBoarding, playMoment, reducedMotion, wait, whenShown } from './motion'
import './roadmap.css'

// SC-05 로드맵 그리기 — docs/spec/19-roadmap.md. 자료를 받아 그리기만 한다(읽기는 roadmap-screen)
const MOBILE = '(max-width: 767.98px)' // design-system 기준점 768
function useMobile() {
  return useSyncExternalStore(
    (notify) => {
      const m = matchMedia(MOBILE)
      m.addEventListener('change', notify)
      return () => m.removeEventListener('change', notify)
    },
    () => matchMedia(MOBILE).matches,
    () => false,
  )
}

export type RoadmapState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; list: QuestionList }

export function RoadmapView({
  state,
  onRetry,
  onBoard,
  onErase,
  season: fixed,
}: {
  state: RoadmapState
  onRetry: () => void
  onBoard: (q: QuestionRow) => void
  onErase?: (code: string) => void // 넘기지 않으면 [지금 지우기]가 보이지 않는다(AC-18.12)
  season?: Season // 견본·시험에서만 정한다
}) {
  const mobile = useMobile()
  // 들어올 때마다 하나(AC-19.9). 다시 읽거나 카드를 골라도 바뀌지 않는다
  const [random] = useState(() => pickSeason())
  const season = fixed ?? random

  return (
    <div className={`rm-page ${mobile ? 'rm-mobile' : 'rm-pc'}`} data-season={season}>
      {state.status === 'ready' ? (
        <Ready
          list={state.list}
          season={season}
          mobile={mobile}
          onBoard={onBoard}
          onErase={onErase}
        />
      ) : (
        <>
          <div className={mobile ? 'rm-m-intro' : 'rm-intro'}>
            <Title mobile={mobile} />
          </div>
          <div className={mobile ? 'px-4' : undefined}>
            {state.status === 'loading' ? (
              <p role="status" className="py-8 text-fg-3">
                안내판을 불러오고 있어요…
              </p>
            ) : (
              <Alert variant="error" className="mt-2 mb-6">
                <CircleAlert aria-hidden="true" />
                <div>
                  <b className="block font-bold">안내판을 불러오지 못했어요.</b>내 글은 그대로
                  있어요. 잠시 뒤 다시 불러와 주세요.
                  <Button
                    variant="outline"
                    className="mt-3 flex min-h-11 text-fg"
                    onClick={onRetry}
                  >
                    다시 불러오기
                  </Button>
                </div>
              </Alert>
            )}
            <RestLink />
          </div>
        </>
      )}
    </div>
  )
}

function Ready({
  list,
  season,
  mobile,
  onBoard,
  onErase,
}: {
  list: QuestionList
  season: Season
  mobile: boolean
  onBoard: (q: QuestionRow) => void
  onErase?: (code: string) => void
}) {
  const rows = list.questions
  const cards = coreCards(rows)
  const box = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  // 학생이 고르기 전에는 늘 지금 목록으로 정한다 — 받아 둔 옛 목록으로 먼저 그려져도 [이어서 하기]와 어긋나지 않게(AC-19.4)
  const [picked, setActive] = useState<string>()
  const active = picked ?? startCard(rows, list.resume_code) ?? ''

  // 이 화면이 본 앞 상태와 견준다(AC-19.14). 저장해 두지 않는다 — 새로 들어오면 비교할 앞이 없다
  const [seen, setSeen] = useState(rows)
  const [moment, setMoment] = useState<{
    q: QuestionRow
    kind: 'saved' | 'cleared'
    before: string
  }>()
  if (seen !== rows) {
    const change = changesOf(seen, rows).at(-1)
    const now = rows.find((q) => q.code === change?.code)
    const old = seen.find((q) => q.code === change?.code)
    setSeen(rows)
    if (change && now && old) {
      setActive(change.code)
      setMoment({ q: now, kind: change.kind, before: cardText(old).label })
    }
  }
  useEffect(() => {
    if (!moment || !box.current) return
    const name = shortName(moment.q)
    let id: string | number | undefined
    // 알림은 가드 밖에 뜬다 → 로그인을 확인하느라 가린 동안에는 내보내지 않는다(공용 PC)
    const cancel = whenShown(box.current, () => {
      id = toast(
        moment.kind === 'cleared'
          ? `‘${name}’ 클리어! 작성 완료한 내 답변이 생겼어요.`
          : `‘${name}’ 저장했어요. ‘작성 완료’를 누르면 클리어예요.`,
        { position: 'top-center' },
      )
      const card = cardIn(box.current, moment.q.code)
      if (card) void playMoment(card, moment.kind, moment.before)
    })
    return () => {
      cancel()
      if (id !== undefined) toast.dismiss(id)
    }
  }, [moment])

  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const go = async (q: QuestionRow, from: HTMLElement) => {
    if (busy.current) return // 연출 동안 두 번 눌러도 한 번만 탄다
    busy.current = true
    try {
      if (q.core && q.code !== active) {
        setActive(q.code)
        if (!reducedMotion()) await wait(900) // 카드가 커지고 전철이 설 때까지
      }
      const root = box.current?.closest<HTMLElement>('.rm-page')
      if (root) await playBoarding(root, cardIn(root, q.code) ?? from)
      if (alive.current) onBoard(q)
    } finally {
      busy.current = false
    }
  }

  const first = isFirstVisit(rows)
  const resume = rows.find((q) => q.code === list.resume_code)
  const start = resume ?? cards.find((q) => q.card_state === '시작 전')
  const how = first && <How />
  const note = <RestNote rows={rows} onBoard={go} onErase={onErase} />
  const board = { season, cards, rows, active, onSelect: setActive, onBoard: go }

  if (mobile)
    return (
      <div ref={box}>
        <div className="rm-m-intro">
          <Title mobile />
          {how}
          {resume && (
            <button
              type="button"
              className="rm-m-cta"
              onClick={(e) => void go(resume, e.currentTarget)}
            >
              <b>이어서 하기</b>
              <span>
                {taggedTitle({ ...resume, title: shortName(resume) })} · {resume.filled}/
                {resume.total}칸
              </span>
              <i aria-hidden="true">›</i>
            </button>
          )}
          {note}
        </div>
        {cards.length > 0 && (
          <BoardMobile {...board}>
            <RestLink />
          </BoardMobile>
        )}
      </div>
    )

  return (
    <div ref={box}>
      <div className="rm-intro">
        <Title mobile={false} />
        <div className="rm-cta-box">
          {start && (
            <button
              type="button"
              className={`rm-cta${resume ? '' : ' rm-first'}`}
              onClick={(e) => void go(start, e.currentTarget)}
            >
              <span className="rm-cta-k">
                {resume ? '이어서 하기' : first ? '여기서 시작하기 쉬워요' : '다음 추천'}
              </span>
              <span className="rm-cta-t">{taggedTitle(start)}</span>
              {resume && (
                <span className="rm-cta-n">
                  {start.filled}/{start.total}칸
                </span>
              )}
              <span className="rm-cta-ar" aria-hidden="true">
                →
              </span>
            </button>
          )}
          {note}
        </div>
      </div>
      {how}
      {cards.length > 0 && <Board {...board} />}
      <RestLink />
    </div>
  )
}

function Title({ mobile }: { mobile: boolean }) {
  const star =
    'M12 2.8 L13.9 9.4 L21 9.6 L15.3 13.7 L17.6 20.6 L12 16.4 L6.3 20.7 L8.6 13.8 L3 9.5 L10.1 9.3 Z'
  return (
    <div>
      <h1 className="rm-title hw-title">
        <span className="rm-mk">
          로드맵
          <svg
            className="rm-mk-c"
            viewBox="0 0 200 70"
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
          >
            <path
              vectorEffect="non-scaling-stroke"
              d="M30 11 C 82 1, 168 5, 191 24 C 207 40, 184 60, 128 64 C 78 68, 20 61, 9 43 C 0 27, 22 11, 66 7 C 98 4, 126 6, 142 9"
            />
            <path
              vectorEffect="non-scaling-stroke"
              d="M152 6 C 182 12, 202 30, 189 47 C 176 63, 118 70, 68 64 C 28 59, 3 47, 8 31 C 13 17, 42 7, 92 5"
            />
          </svg>
          {[0, 1].map((i) => (
            <svg
              key={i}
              className="rm-star"
              viewBox="0 0 24 24"
              aria-hidden="true"
              focusable="false"
            >
              <path vectorEffect="non-scaling-stroke" d={star} />
            </svg>
          ))}
        </span>
      </h1>
      <p>
        {mobile
          ? '핵심 8문항 추천 길이에요. '
          : '핵심 8문항으로 가는 추천 길이에요. 어디서 시작해도 괜찮아요. '}
        전체 {TOTAL_QUESTIONS}문항은{' '}
        <Link className="rm-link" href="/">
          질문 리스트
        </Link>
        에 있어요.
      </p>
      {!mobile && (
        <p>
          <Link className="rm-link" href="/about">
            왜 하는지 알아보기 →
          </Link>
        </p>
      )}
    </div>
  )
}

function How() {
  const steps = [
    '문항 하나를 골라요. 순서는 자유예요',
    '교수님이 한 번에 하나씩 물어봐요',
    '작성 완료하면 클리어',
  ]
  return (
    <ol className="rm-how" aria-label="자기분석은 이렇게 해요">
      {steps.flatMap((s, i) => [
        i > 0 && (
          <li key={`sep${i}`} className="rm-sep" aria-hidden="true">
            ›
          </li>
        ),
        <li key={s}>
          <b>{i + 1}</b>
          {s}
        </li>,
      ])}
    </ol>
  )
}

// 쉬는 대화 안내(D-064)
function RestNote({
  rows,
  onBoard,
  onErase,
}: {
  rows: readonly QuestionRow[]
  onBoard: (q: QuestionRow, from: HTMLElement) => void
  onErase?: (code: string) => void
}) {
  const [soonest, ...more] = restingTalks(rows)
  if (!soonest) return null
  const erase = (q: QuestionRow, underline = false) =>
    onErase && <EraseDialog q={q} title={taggedTitle(q)} onErase={onErase} underline={underline} />
  return (
    <div className="rm-rest-note">
      <p className="rm-rest1">
        <span>
          이 대화는 <b>{deleteDay(soonest.expires_at!)} 밤 12시</b>에 지워져요
          <small>더 이야기하면 그날부터 다시 7일 남아요</small>
        </span>
        {erase(soonest, true)}
      </p>
      {more.length > 0 && (
        <details className="rm-more">
          <summary>이어 하던 대화 {more.length}개 더 보기 ▾</summary>
          <ul>
            {more.map((q) => (
              <li key={q.code}>
                <span className="rm-more-t">{taggedTitle(q)}</span>
                <span className="rm-more-d">{deleteDay(q.expires_at!)}까지</span>
                <button
                  type="button"
                  aria-label={`이어 하기: ${q.title}`}
                  onClick={(e) => onBoard(q, e.currentTarget)}
                >
                  이어 하기
                </button>
                {erase(q)}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="rm-rest2">칸에 담긴 말은 정리해 저장하거나 직접 뺄 때까지 남아요</p>
    </div>
  )
}

// D-067: 곁길 목록 대신 한 줄
function RestLink() {
  return (
    <p className="rm-rest-link">
      <Link href="/">
        {/* 한 덩어리로 감싼다 — 좁은 화면에서 두 줄이 되면 화살표만 따로 떨어진다 */}
        <span>
          나머지 {TOTAL_QUESTIONS - 8}문항은 질문 리스트에서 볼 수 있어요
          <span aria-hidden="true">&nbsp;→</span>
        </span>
      </Link>
    </p>
  )
}

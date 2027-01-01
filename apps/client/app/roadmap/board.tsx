'use client'

import Link from 'next/link'
import { useEffect, useRef, type KeyboardEvent } from 'react'

import { AREAS, isFirstVisit, TOTAL_QUESTIONS, type QuestionRow, type Season } from '@/lib/roadmap'

import { Banner } from './banner'
import { PcCard } from './card'
import { drawGuide, hideGuide, reducedMotion, TrainRunner } from './motion'

export const cardIn = (root: HTMLElement | null, code: string) =>
  root?.querySelector<HTMLElement>(`[data-code="${code}"]`) ?? null

// PC 안내판: 배너 + 카드 한 줄. 카드 줄은 Tab 정지가 하나다(AC-19.11)
export function Board({
  season,
  cards,
  rows,
  active,
  onSelect,
  onBoard,
}: {
  season: Season
  cards: readonly QuestionRow[]
  rows: readonly QuestionRow[]
  active: string
  onSelect: (code: string) => void
  onBoard: (q: QuestionRow, from: HTMLElement) => void
}) {
  const board = useRef<HTMLElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const train = useRef<HTMLDivElement>(null)
  const runner = useRef<TrainRunner | null>(null)
  const placed = useRef(false)
  const hover = useRef<ReturnType<typeof setTimeout>>(undefined)

  // 전철과 선은 카드 위치를 재서 따라간다. 처음에는 바로 놓고, 고른 카드가 바뀌면 달린다
  useEffect(() => {
    const b = board.current
    const card = cardIn(b, active)
    if (!b || !card || !stage.current || !train.current) return
    runner.current ??= new TrainRunner(stage.current, train.current, b)
    const run = runner.current
    let stopLine = () => {}
    const settle = () => {
      stopLine()
      void run.runTo(card, true)
      drawGuide(b, card, false)
    }
    const timers: ReturnType<typeof setTimeout>[] = []
    if (!placed.current || reducedMotion()) {
      placed.current = true
      settle()
    } else {
      // 카드 폭이 0.5초 동안 바뀐다 → 선은 끝난 뒤에 그린다
      hideGuide(b)
      timers.push(setTimeout(() => void run.runTo(card, false), 140))
      timers.push(
        setTimeout(() => {
          void run.runTo(card, false)
          stopLine = drawGuide(b, card, true)
        }, 510),
      )
    }
    const line = row.current
    window.addEventListener('resize', settle)
    line?.addEventListener('scroll', settle, { passive: true })
    // 가려진 채 그려졌다가 보일 때(AuthGate)와 글꼴이 바뀔 때도 다시 잰다
    let width = b.clientWidth
    const watch = new ResizeObserver(() => {
      if (b.clientWidth === width) return
      width = b.clientWidth
      settle()
    })
    watch.observe(b)
    return () => {
      timers.forEach(clearTimeout)
      stopLine()
      run.stop()
      watch.disconnect()
      window.removeEventListener('resize', settle)
      line?.removeEventListener('scroll', settle)
    }
  }, [active])

  useEffect(() => () => clearTimeout(hover.current), [])

  const onKeyDown = (e: KeyboardEvent) => {
    const i = cards.findIndex((q) => q.code === active)
    const to = {
      ArrowRight: i + 1,
      ArrowDown: i + 1,
      ArrowLeft: i - 1,
      ArrowUp: i - 1,
      Home: 0,
      End: cards.length - 1,
    }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const next = cards[Math.max(0, Math.min(cards.length - 1, to))]
    const el = cardIn(row.current, next.code)
    el?.focus({ preventScroll: true })
    el?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: reducedMotion() ? 'auto' : 'smooth',
    })
  }

  const first = isFirstVisit(rows)
  return (
    <>
      <section ref={board} className="rm-board" aria-labelledby="rm-board-title">
        <Banner season={season} layout="pc" stageRef={stage} trainRef={train}>
          <div className="rm-b-plate rm-b-lbl">
            <b>MIRU 여정 안내판</b>
            <span lang="ja">行き先は自由</span>
          </div>
          <div className="rm-b-plate rm-b-msg">
            <h2 id="rm-board-title">가고 싶은 문항을 골라 타세요</h2>
            <p>순서는 자유예요. 번호는 추천 길일 뿐이에요.</p>
          </div>
          <div className="rm-b-plate rm-b-leg" role="group" aria-label="영역 안내">
            {Object.entries(AREAS).map(([key, a]) => (
              <span key={key}>
                <b>{key}</b>
                {a.name}
                <i lang="ja">{a.jp}</i>
              </span>
            ))}
          </div>
        </Banner>
        <div className="rm-deck">
          <div className="rm-track" aria-hidden="true">
            <span className="rm-here">
              <i />
              여기서 출발
            </span>
          </div>
          <div
            ref={row}
            className="rm-row"
            role="listbox"
            aria-orientation="horizontal"
            aria-label="핵심 문항 8개. 좌우 방향키로 고르고 Enter로 타요"
            onKeyDown={onKeyDown}
          >
            {cards.map((q) => (
              <PcCard
                key={q.code}
                q={q}
                on={q.code === active}
                firstTag={first && q.road_order === 1}
                onSelect={() => onSelect(q.code)}
                onHover={() => {
                  clearTimeout(hover.current)
                  hover.current = setTimeout(() => onSelect(q.code), 110)
                }}
                onBoard={() => {
                  const el = cardIn(row.current, q.code)
                  if (el) onBoard(q, el)
                }}
              />
            ))}
          </div>
        </div>
        <div className="rm-band">
          <div className="rm-y">
            <span>추천 길 ① → ⑧</span>
            <span className="rm-chev" aria-hidden="true">
              ›››››
            </span>
            <span className="rm-free">따라가지 않아도 돼요</span>
          </div>
          <Link className="rm-b" href="/">
            전체 {TOTAL_QUESTIONS}문항은 질문 리스트에서 <span aria-hidden="true">›</span>
          </Link>
        </div>
        <svg className="rm-guide" aria-hidden="true">
          <path d="" />
          <circle r="5" cx="-20" cy="-20" />
        </svg>
      </section>
      <p className="rm-kbd" aria-hidden="true">
        <span>
          <kbd>←</kbd> <kbd>→</kbd> 카드 고르기
        </span>
        <span>
          <kbd>Enter</kbd> 타기
        </span>
      </p>
    </>
  )
}

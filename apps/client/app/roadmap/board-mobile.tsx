'use client'

import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'

import {
  cardText,
  isFirstVisit,
  roadMark,
  shortName,
  type QuestionRow,
  type Season,
} from '@/lib/roadmap'

import { Banner } from './banner'
import { cardIn } from './board'
import { CardBody, cardClass, cardLabel, MobileRow } from './card'
import { reducedMotion } from './motion'

// 휴대폰: 세로 목록 + 아래에 붙은 버튼(D-039). 고르지 않은 줄을 누르면 고르기만 한다 — 실수로 타지 않게
export function BoardMobile({
  season,
  cards,
  rows,
  active,
  onSelect,
  onBoard,
  children,
}: {
  season: Season
  cards: readonly QuestionRow[]
  rows: readonly QuestionRow[]
  active: string
  onSelect: (code: string) => void
  onBoard: (q: QuestionRow, from: HTMLElement) => void
  children: ReactNode
}) {
  const root = useRef<HTMLElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLSpanElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const train = useRef<HTMLDivElement>(null)
  const index = Math.max(
    0,
    cards.findIndex((q) => q.code === active),
  )
  const q = cards[index]
  const t = cardText(q)

  // 왼쪽 레일을 펼친 카드까지, 전철을 보이는 구간 안의 그 차례 자리로
  useLayoutEffect(() => {
    const place = () => {
      const s = stage.current
      const box = s?.parentElement
      const card = cardIn(list.current, active)
      if (!s || !box || !card || !train.current) return
      rail.current?.style.setProperty('--rm-rh', `${card.offsetTop + 40}px`)
      const scale = s.clientWidth / 1200
      const shown = box.clientWidth / scale
      const x = (1200 - shown) / 2 + shown * (0.18 + (0.64 * index) / 7) - 270
      train.current.style.transform = `translateX(${x * scale}px)`
    }
    place()
    const watch = new ResizeObserver(place)
    if (list.current) watch.observe(list.current)
    return () => watch.disconnect()
  }, [active, index])

  const moved = useRef(false)
  useEffect(() => {
    if (!moved.current) return
    const card = cardIn(list.current, active)
    // 누른 줄이 사라지고 카드가 되므로 포커스를 카드로 옮긴다
    card?.focus({ preventScroll: true })
    card?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
  }, [active])

  const go = () => {
    const card = cardIn(list.current, q.code)
    if (card) onBoard(q, card)
  }

  const first = isFirstVisit(rows)
  return (
    <>
      <section ref={root} className="rm-mboard rm-board" aria-labelledby="rm-board-title">
        <Banner season={season} layout="m" stageRef={stage} trainRef={train}>
          <div className="rm-b-plate">
            <h2 id="rm-board-title">가고 싶은 문항을 골라 타세요</h2>
            <span>번호는 추천 길일 뿐이에요</span>
          </div>
        </Banner>
        <div className="rm-deck">
          <div className="rm-m-sel">
            <span>
              <b>
                {roadMark(q.road_order)} {shortName(q)}
              </b>{' '}
              · {t.label}
            </span>
            <span>
              {index + 1} / {cards.length}
            </span>
          </div>
          <div className="rm-mtrack" aria-hidden="true">
            <span className="rm-here">
              <i />
              여기서 출발
            </span>
          </div>
          <div
            ref={list}
            className="rm-lst"
            role="group"
            aria-label={`핵심 문항 ${cards.length}개`}
          >
            <span ref={rail} className="rm-rail" aria-hidden="true" />
            {cards.map((c) =>
              c.code === active ? (
                <button
                  key={c.code}
                  type="button"
                  data-code={c.code}
                  aria-expanded
                  aria-label={cardLabel(c, '누르면 타요.')}
                  className={cardClass(c, true)}
                  onClick={go}
                >
                  <CardBody q={c} firstTag={first && c.road_order === 1} />
                </button>
              ) : (
                <MobileRow
                  key={c.code}
                  q={c}
                  onSelect={() => {
                    moved.current = true
                    onSelect(c.code)
                  }}
                />
              ),
            )}
          </div>
        </div>
        <p className="rm-m-route">추천 길 ①→⑧ · 따라가지 않아도 돼요</p>
        {children}
      </section>
      <div className="rm-bar">
        <button type="button" className="rm-go" aria-label={`${t.go}: ${q.title}`} onClick={go}>
          <b>{t.go} →</b>
          <small>
            {roadMark(q.road_order)} {shortName(q)}
            {q.card_state === '이야기 중' && ` · ${q.filled}/${q.total}칸`}
          </small>
        </button>
      </div>
    </>
  )
}

import type { CSSProperties } from 'react'

import {
  AREAS,
  cardText,
  destinationOf,
  roadMark,
  ROAD,
  shortName,
  type CardState,
  type QuestionRow,
} from '@/lib/roadmap'

// 안내판 카드(시안 cardHTML)와 휴대폰 한 줄(rowHTML). 학생 글은 없다 — 제목·영역·칸 수·상태만(공용 PC)
const STATE_CLASS: Record<CardState, string> = {
  '시작 전': 'rm-s-none',
  '이야기 중': 'rm-s-talk',
  저장됨: 'rm-s-saved',
  클리어: 'rm-s-clear',
  '클리어·고쳐 씀': 'rm-s-edited',
}
const HILLS = [
  'M0 70 C40 40 90 30 140 52 C190 74 230 60 300 30 L300 120 L0 120Z',
  'M0 92 C60 70 110 84 170 70 C220 58 260 74 300 64 L300 120 L0 120Z',
]

function CheckBadge() {
  return (
    <span className="rm-c-ok" aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="var(--rm-check)">
        <path
          d="M2.5 6.3l2.3 2.3L9.5 3.8"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}

// 읽는 도구가 듣는 한 문장. 보이는 짧은 이름을 그대로 넣어 음성 명령으로도 찾게 한다
export function cardLabel(q: QuestionRow, action: string) {
  const t = cardText(q)
  const rest = q.resting ? ', 이어 타기' : ''
  return `${roadMark(q.road_order)} ${shortName(q)}. ${q.title} ${q.area} ${AREAS[q.area].name}. 상태: ${t.label}, ${t.sub}${rest}. ${action}`
}
const boardAction = (q: QuestionRow) =>
  destinationOf(q) === 'answer'
    ? '누르면 이 문항의 내 답변으로 가요.'
    : '누르면 이 문항 대화로 가요.'

export function CardBody({ q, firstTag }: { q: QuestionRow; firstTag: boolean }) {
  const t = cardText(q)
  const stops = ROAD[q.code]?.stops ?? []
  const cur = q.card_state === '이야기 중' ? q.filled : -1
  return (
    <>
      <span className="rm-lamp-bar" />
      <svg className="rm-hills" viewBox="0 0 300 120" preserveAspectRatio="none" aria-hidden="true">
        {HILLS.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
      <span className="rm-c-head">
        <span className="rm-c-no">{q.road_order}</span>
        <span className="rm-c-area">
          {AREAS[q.area].name}
          <span className="rm-jp" lang="ja">
            {AREAS[q.area].jp}
          </span>
        </span>
        <CheckBadge />
      </span>
      <span className="rm-c-ttl">{shortName(q)}</span>
      <span className="rm-c-q">{q.title}</span>
      {firstTag && <span className="rm-c-tag">시작하기 쉬워요</span>}
      {q.resting && <span className="rm-c-rest">이어 타기</span>}
      {q.card_state === '저장됨' && <span className="rm-c-done">작성 완료를 누르면 출발</span>}
      <span
        className="rm-c-stops"
        aria-hidden="true"
        style={
          {
            '--rm-pct': `${Math.max(0, ((q.filled - 1) / Math.max(1, stops.length - 1)) * 100)}%`,
          } as CSSProperties
        }
      >
        {stops.map((s, i) => (
          <i
            key={s}
            className={[i < q.filled && 'rm-on', i === cur && 'rm-cur'].filter(Boolean).join(' ')}
          >
            {s}
          </i>
        ))}
      </span>
      <span className="rm-c-hint">{ROAD[q.code]?.hint}</span>
      <span className="rm-c-foot">
        <span className="rm-c-st">
          <span className="rm-fl">{t.label}</span>
          <small>{t.sub}</small>
        </span>
        <span className="rm-c-plat">
          <small>영역</small>
          <b>{q.area}</b>
        </span>
      </span>
      <span className="rm-c-go" aria-hidden="true">
        {t.go} <i>→</i>
      </span>
    </>
  )
}

export const cardClass = (q: QuestionRow, on: boolean) =>
  `rm-card ${STATE_CLASS[q.card_state]}${on ? ' rm-on' : ''}`

export function PcCard({
  q,
  on,
  firstTag,
  onSelect,
  onHover,
  onBoard,
}: {
  q: QuestionRow
  on: boolean
  firstTag: boolean
  onSelect: () => void
  onHover: () => void
  onBoard: () => void
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={on}
      tabIndex={on ? 0 : -1}
      data-code={q.code}
      aria-label={cardLabel(q, boardAction(q))}
      className={cardClass(q, on)}
      onPointerEnter={onHover}
      onFocus={onSelect}
      onClick={onBoard}
    >
      <CardBody q={q} firstTag={firstTag} />
    </button>
  )
}

export function MobileRow({ q, onSelect }: { q: QuestionRow; onSelect: () => void }) {
  const t = cardText(q)
  const state = {
    '시작 전': t.label,
    '이야기 중': t.label,
    저장됨: '저장됨 · 완료 전',
    클리어: '클리어',
    '클리어·고쳐 씀': '클리어 · 고쳐 씀',
  }[q.card_state]
  return (
    <button
      type="button"
      data-code={q.code}
      aria-expanded={false}
      aria-label={cardLabel(q, '누르면 펼쳐요.')}
      className={`rm-lrow ${STATE_CLASS[q.card_state]}`}
      onClick={onSelect}
    >
      <span className="rm-c-no">{q.road_order}</span>
      <span className="rm-tt">
        <span className="rm-t">{shortName(q)}</span>
        <span className="rm-s">
          {state}
          {q.resting && ' · 이어 타기'}
        </span>
      </span>
      <CheckBadge />
      <span className="rm-a" aria-hidden="true">
        {q.area}
      </span>
    </button>
  )
}

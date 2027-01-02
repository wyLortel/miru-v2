'use client'

import {
  ChevronDown,
  ChevronRight,
  CircleAlert,
  ListChecks,
  Map as MapIcon,
  RefreshCw,
} from 'lucide-react'
import Link from 'next/link'
import { AlertDialog, Collapsible, Tabs } from 'radix-ui'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

import { Page } from '@/_components/app-shell'
import { HandArrow, HandCheck, HandCircle, HandWave } from '@/_components/hand-marks'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import {
  AREA_NAME,
  AREAS,
  countByArea,
  countByStatus,
  deadlineDay,
  defaultArea,
  groupsOf,
  isFirstVisit,
  otherResting,
  resumeOf,
  startersOf,
  STATUSES,
  statusOf,
  type AreaTab,
  type QuestionItem,
  type QuestionList,
  type Status,
} from '@/lib/question-list'

// SC-04 그리기 부품 — docs/spec/18-question-list-screen.md, 시안 docs/design/app/sc04.html.
// 학생 글이 한 글자도 없다(BR-109): 문항 제목·수·상태만.

export type ListState =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: QuestionList }

type Actions = {
  // 문항 코드를 주소에 넣지 않으려고(P1) 링크가 아니라 버튼으로 받는다
  onOpen: (code: string) => void
  onCollection: () => void
  // 넘기지 않으면 [지금 지우기]가 보이지 않는다(AC-18.12)
  onErase?: (code: string) => void
}

export const road = (q: Pick<QuestionItem, 'road_order'>) =>
  q.road_order === null ? '' : String.fromCharCode(0x2460 + q.road_order - 1)
const titleOf = (q: QuestionItem) => `${road(q)} ${q.title}`.trim()

export function QuestionListView({
  state,
  onRetry,
  ...actions
}: { state: ListState; onRetry: () => void } & Actions) {
  const data = state.kind === 'ready' ? state.data : null
  const first = data !== null && isFirstVisit(data)

  return (
    <Page width="narrow">
      <div className="flex items-start justify-between gap-6 pt-6 max-md:flex-col max-md:gap-4 max-md:pt-2">
        <div className="max-w-full min-w-0 flex-auto max-md:w-full">
          <h1 className="mt-2 mb-4 hw-title text-fg">
            <HandCircle stars>자기분석</HandCircle>
          </h1>
          {/* 읽기 전·실패면 처음인지 다시 왔는지 모른다 → 말하지 않는다(AC-18.9) */}
          {data && (
            <p className="mt-3 text-fs-18 font-semibold text-fg max-md:text-fs-17">
              {first
                ? '오늘은 마음 가는 질문 하나만 골라 볼까요?'
                : '다시 왔네요. 이어 가도 되고, 새 질문을 골라도 돼요.'}
            </p>
          )}
          {first && (
            <Link
              href="/about"
              className="inline-flex min-h-11 items-center text-fs-16 font-semibold text-primary-700 underline underline-offset-2 max-md:text-fs-15"
            >
              왜 하는지 알아보기 →
            </Link>
          )}
          <p className={cn('text-fs-16 text-fg-3 max-md:text-fs-15', !first && 'mt-1.5')}>
            면접에서 실제로 묻는 질문이에요. 교수님이 하나씩 물어보면,
            <br className="max-md:hidden" /> 대답한 내 말이 그대로 답변이 돼요.
          </p>
          {data &&
            (first ? <Starters data={data} {...actions} /> : <Resume data={data} {...actions} />)}
        </div>
        <div className="flex flex-none flex-col gap-2 max-md:w-full">
          <Link href="/roadmap" className={sideCard}>
            <MapIcon aria-hidden="true" className="size-5.5 text-primary-600" />
            <SideText title="로드맵">핵심 8문항 추천 길</SideText>
          </Link>
          <button type="button" className={sideCard} onClick={actions.onCollection}>
            <ListChecks aria-hidden="true" className="size-5.5 text-primary-600" />
            <SideText title="내 답변 모아 보기">
              {data && !first ? '질문 순서로 읽기만 해요' : '저장한 답변을 한 화면에'}
            </SideText>
          </button>
        </div>
      </div>

      {state.kind === 'loading' && (
        <p role="status" className="mt-8 text-fs-15 text-fg-3">
          질문 리스트를 불러오고 있어요…
        </p>
      )}
      {state.kind === 'error' && (
        <Alert variant="error" className="mt-6">
          <CircleAlert aria-hidden="true" />
          <div>
            <b className="block font-bold">질문 리스트를 불러오지 못했어요.</b>내 글은 그대로
            있어요. 잠시 뒤 다시 불러와 주세요.
            <div className="mt-2">
              <Button variant="outline" size="sm" className="min-h-11" onClick={onRetry}>
                <RefreshCw aria-hidden="true" />
                다시 불러오기
              </Button>
            </div>
          </div>
        </Alert>
      )}
      {data && <Questions data={data} onOpen={actions.onOpen} />}
    </Page>
  )
}

const sideCard =
  'flex items-center gap-2.5 rounded-card border border-line bg-background px-4 py-3.5 text-left text-fg shadow-card hover:border-primary-200'

function SideText({ title, children }: { title: string; children: ReactNode }) {
  return (
    <span>
      <b className="block text-fs-15 font-bold">{title}</b>
      <small className="block text-fs-13 text-fg-3">{children}</small>
    </span>
  )
}

// ---------- 처음이라면 (DC-28) ----------
function Starters({ data, onOpen }: { data: QuestionList } & Actions) {
  return (
    <div
      role="group"
      aria-labelledby="starters"
      className="mt-5 max-w-140 rounded-banner border border-dashed border-primary-200 px-4 pt-3.5 pb-4 max-md:max-w-none"
    >
      <p id="starters" className="flex flex-wrap items-center gap-2 text-fs-15 text-fg-2">
        <HandCircle className="mr-1.5 ml-1 font-bold text-primary-700">처음이라면</HandCircle>
        <span>프로젝트가 없어도 이야기할 수 있는 질문부터 골라 보세요</span>
        <HandArrow className="ml-0.5 max-md:hidden" />
      </p>
      <div className="mt-2.5 flex flex-col gap-1.5">
        {startersOf(data.questions).map((q) => (
          <button
            key={q.code}
            type="button"
            onClick={() => onOpen(q.code)}
            className="flex min-h-11 items-center gap-2 rounded-md border border-primary-100 bg-background px-3 py-2 text-left text-fs-15 font-semibold text-fg hover:border-primary-600"
          >
            <b className="flex-none text-primary-700">{road(q)}</b>
            {q.title}
            <ChevronRight
              aria-hidden="true"
              className="ml-auto size-4.5 flex-none text-primary-700"
            />
          </button>
        ))}
      </div>
    </div>
  )
}

// ---------- 이어서 하기 (D-064) ----------
function Resume({ data, onOpen, onErase }: { data: QuestionList } & Actions) {
  const q = resumeOf(data)
  if (!q) return null
  const others = otherResting(data)
  return (
    <>
      <button
        type="button"
        onClick={() => onOpen(q.code)}
        className="mt-5 inline-flex min-h-11 max-w-full items-center gap-2 rounded-banner border border-primary-100 bg-primary-50 px-3.5 py-2 text-fs-14 text-fg hover:border-primary-200 max-md:flex max-md:w-full"
      >
        <span aria-hidden="true" className="size-2 flex-none rounded-full bg-primary-600" />
        <b className="font-bold whitespace-nowrap text-primary-700">이어서 하기</b>
        <span className="min-w-0 truncate text-fg-2">{titleOf(q)}</span>
        <ChevronRight
          aria-hidden="true"
          className="size-4.5 flex-none text-primary-700 max-md:ml-auto"
        />
      </button>
      {q.resting && q.expires_at && (
        <div className="mt-2.5 text-fs-14 text-fg-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <p className="text-fs-16 text-fg-3 max-md:text-fs-15">
              이 대화는 <b className="font-bold">{deadlineDay(q.expires_at)} 밤 12시</b>에 지워져요
              <small className="mt-px block text-fs-13 text-fg-mute">
                더 이야기하면 그날부터 다시 7일 남아요
              </small>
            </p>
            {onErase && <EraseDialog q={q} title={titleOf(q)} onErase={onErase} underline />}
          </div>
          {others.length > 0 && (
            <MoreResting questions={others} onOpen={onOpen} onErase={onErase} />
          )}
          <p className="mt-1.5 text-fs-13 text-fg-mute">
            칸에 담긴 말은 정리해 저장하거나 직접 뺄 때까지 남아요
          </p>
        </div>
      )}
    </>
  )
}

function MoreResting({
  questions,
  onOpen,
  onErase,
}: { questions: QuestionItem[] } & Pick<Actions, 'onOpen' | 'onErase'>) {
  return (
    <Collapsible.Root className="mt-2 max-w-140 rounded-md border border-line bg-background max-md:max-w-none">
      <Collapsible.Trigger className="group flex min-h-11 w-full items-center gap-1 rounded-md px-3 text-left font-semibold text-primary-700">
        이어 하던 대화 {questions.length}개 더 보기
        <ChevronDown aria-hidden="true" className="size-4.5 group-data-[state=open]:rotate-180" />
      </Collapsible.Trigger>
      <Collapsible.Content asChild>
        <ul className="m-0 list-none px-3 pb-1.5">
          {questions.map((q) => (
            <li
              key={q.code}
              className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-line py-2"
            >
              <span className="min-w-0 flex-[1_1_100%] font-semibold md:truncate text-fg">
                {titleOf(q)}
              </span>
              {q.expires_at && (
                <span className="text-fs-13 whitespace-nowrap text-fg-3">
                  {deadlineDay(q.expires_at)}까지
                </span>
              )}
              <span className="ml-auto flex gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  aria-label={`이어 하기: ${q.title}`}
                  onClick={() => onOpen(q.code)}
                >
                  이어 하기
                </Button>
                {onErase && <EraseDialog q={q} title={titleOf(q)} onErase={onErase} />}
              </span>
            </li>
          ))}
        </ul>
      </Collapsible.Content>
    </Collapsible.Root>
  )
}

// ---------- 지금 지우기 확인 (OV-10, D-065) — SC-05도 쓴다 ----------
// 지워지는 것과 남는 것을 나란히 — 다 사라지는 줄 알고 겁내거나, 안 지워진 줄 아는 일이 없게.
export function EraseDialog({
  q,
  title,
  onErase,
  underline = false,
}: {
  q: Pick<QuestionItem, 'code' | 'title' | 'expires_at' | 'drafts_left'>
  title: string // 창에 보일 제목(번호 포함)
  onErase: (code: string) => void
  underline?: boolean
}) {
  const row =
    'grid grid-cols-[minmax(6rem,34%)_1fr] gap-2.5 px-3 py-2.5 text-fs-14 leading-[1.55] max-xs:grid-cols-1 max-xs:gap-0.5'
  const [open, setOpen] = useState(false)
  // 창은 body에 그려져 로그인 가드가 화면을 가려도 밖에 남는다 → 가드가 가리는 때(탭을 떠남)에 함께 닫는다(공용 PC).
  // flushSync: 브라우저가 화면을 저장하기 전에 닫히게(auth-gate와 같다)
  useEffect(() => {
    if (!open) return
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushSync(() => setOpen(false))
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [open])
  return (
    <AlertDialog.Root open={open} onOpenChange={setOpen}>
      <AlertDialog.Trigger asChild>
        <Button
          variant="link"
          size="sm"
          className={cn('min-h-11', underline && 'px-1.5 text-fs-14 underline underline-offset-3')}
          aria-label={`지금 지우기: ${q.title}`}
        >
          지금 지우기
        </Button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-(--scrim)" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100vh-var(--sp-8))] w-[calc(100%-var(--sp-8))] max-w-110 -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-xl bg-background p-6 text-fg shadow-modal">
          <AlertDialog.Title className="text-fs-20 leading-(--lh-tight) font-bold">
            교수님과 나눈 대화를 지울까요?
          </AlertDialog.Title>
          <p className="mt-1.5 text-fs-15 font-bold">{title}</p>
          <AlertDialog.Description asChild>
            <dl className="mt-3 mb-1 divide-y divide-line overflow-hidden rounded-md border border-line">
              <div className={row}>
                <dt className="font-bold">교수님과 나눈 대화</dt>
                <dd className="text-fg-2">
                  [대화만 지우기]면 지금 지워져요
                  {q.expires_at && ` · 취소하면 ${deadlineDay(q.expires_at)} 밤 12시까지 남아요`}
                </dd>
              </div>
              <div className={row}>
                <dt className="font-bold">
                  칸에 담긴 말{q.drafts_left > 0 && ` ${q.drafts_left}문장`}
                </dt>
                <dd className="text-fg-2">어느 쪽이든 남아요 · 칸에서 ×로 뺄 수 있어요</dd>
              </div>
            </dl>
          </AlertDialog.Description>
          <div className="mt-6 flex flex-wrap justify-end gap-2 max-md:flex-col-reverse">
            <AlertDialog.Cancel asChild>
              <Button variant="outline" className="min-h-11">
                취소
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button className="min-h-11" onClick={() => onErase(q.code)}>
                대화만 지우기
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

// ---------- 영역 탭 + 상태 칩 + 한 줄 카드 (D-063) ----------
const TABS: readonly { key: AreaTab; label: string }[] = [
  { key: 'all', label: '전체' },
  ...AREAS.map((a) => ({ key: a, label: `${a} ${AREA_NAME[a]}` })),
]

// 전체 탭의 묶음 제목. B만 시안처럼 풀어 쓴다
const GROUP_NAME = { ...AREA_NAME, B: '전문성 — 개발·전공·공부', retired: '지난 문항' }

function Questions({ data, onOpen }: { data: QuestionList; onOpen: (code: string) => void }) {
  // 학생이 고르기 전에는 기본 탭을 따른다
  const [picked, setPicked] = useState<AreaTab | null>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const area = picked ?? defaultArea(data)
  const areaCount = countByArea(data.questions)
  const statusCount = countByStatus(data.questions, area)
  const groups = groupsOf(data.questions, area, status)

  // 휴대폰에서 탭 줄은 가로로 넘친다 → 켜진 탭이 밖에 숨어 있을 때만, 보일 만큼만 민다
  const tabList = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = tabList.current
    const on = row?.querySelector<HTMLElement>('[aria-selected=true]')
    if (!row || !on) return
    const right = on.offsetLeft + on.offsetWidth
    if (on.offsetLeft < row.scrollLeft) row.scrollLeft = on.offsetLeft
    else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth
  }, [area])

  return (
    <Tabs.Root value={area} onValueChange={(v) => setPicked(v as AreaTab)}>
      <HandWave className="mt-4 mb-8" />
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 max-md:flex-col max-md:items-stretch">
        <h2 className="mt-1.5 hw-label text-fg">질문 리스트</h2>
        <div className="flex max-w-full min-w-0 flex-col gap-2">
          <Tabs.List
            ref={tabList}
            aria-label="영역으로 보기"
            className="relative flex gap-0.5 overflow-x-auto rounded-md bg-(--c-gray-100) p-0.75 [scrollbar-width:none]"
          >
            {TABS.map(({ key, label }) => (
              <Tabs.Trigger
                key={key}
                value={key}
                className="group inline-flex min-h-11 flex-none items-center gap-1.5 rounded-sm px-3 text-fs-14 font-semibold whitespace-nowrap text-fg-2 focus-visible:-outline-offset-3 data-[state=active]:bg-background data-[state=active]:text-fg data-[state=active]:shadow-card"
              >
                {label}
                <b className="font-bold text-fg-3 group-data-[state=active]:text-primary-700">
                  {areaCount[key]}
                </b>
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <div role="group" aria-label="상태로 거르기" className="flex flex-wrap gap-1.5">
            {STATUSES.map((s) => (
              <Button
                key={s}
                variant="chip"
                size="chip"
                aria-pressed={status === s}
                onClick={() => setStatus(status === s ? null : s)}
                className="min-h-11 text-fs-13 aria-pressed:border-primary-600 aria-pressed:bg-primary-50 aria-pressed:text-primary-700"
              >
                {s} {statusCount[s]}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <Tabs.Content value={area} tabIndex={-1} className="flex flex-col gap-6">
        {groups.length === 0 && (
          <p className="px-4 py-10 text-center text-fg-3">이 탭에 들어갈 문항이 아직 없어요.</p>
        )}
        {groups.map(({ key, items }) => {
          const name = GROUP_NAME[key]
          const heading = area === 'all' || key === 'retired'
          return (
            <section key={key} aria-label={name}>
              {heading && (
                <h3 className="mb-3 flex items-center gap-2 text-fs-15 font-bold text-fg-2">
                  {key !== 'retired' && (
                    <b className="grid size-5.5 place-items-center rounded-sm bg-(--c-gray-100) text-fs-13">
                      {key}
                    </b>
                  )}
                  {name}
                  <small className="text-fs-13 font-medium text-fg-mute">{items.length}개</small>
                </h3>
              )}
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {items.map((q) => (
                  <li key={q.code}>
                    <QuestionCard q={q} onOpen={onOpen} />
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </Tabs.Content>

      <p className="mt-6 text-center text-fs-13 text-fg-3">
        <CourseMark /> 과제·공부 이야기로 돼요 · ①~⑧ 로드맵 추천 길
      </p>
      <p className="mt-1 text-center text-fs-13 text-fg-3">
        점 4개는 답변의 칸 네 개예요. 점수가 아니라 아직 비어 있는 칸을 보여 줘요.
      </p>
    </Tabs.Root>
  )
}

function CourseMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block rounded-full border border-line bg-surface-muted px-1.5 align-[0.125em] text-fs-13 leading-normal font-semibold text-fg-3',
        className,
      )}
    >
      과제
    </span>
  )
}

export const tag =
  'inline-flex h-6 items-center rounded-full px-2.25 text-fs-13 leading-none font-semibold whitespace-nowrap'
export const STATUS_TAG: Record<Status, string> = {
  미작성: 'bg-(--tag-none-bg) text-(--tag-none-fg)',
  '작성 중': 'bg-(--tag-talk-bg) text-(--tag-talk-fg)',
  '작성 완료': 'bg-(--tag-clear-bg) text-(--tag-clear-fg)',
}

function QuestionCard({ q, onOpen }: { q: QuestionItem; onOpen: (code: string) => void }) {
  const status = statusOf(q)
  const done = status === '작성 완료'
  return (
    <button
      type="button"
      onClick={() => onOpen(q.code)}
      className={cn(
        'flex min-h-11 w-full items-center gap-4 rounded-banner border bg-background px-4.5 py-2.5 text-left text-fg shadow-card hover:border-primary-200 max-md:flex-wrap max-md:gap-x-2.5 max-md:gap-y-1.5 max-md:px-3.5 max-md:py-3',
        done ? 'border-primary-100' : 'border-line',
      )}
    >
      <span className="min-w-0 flex-[1_1_12.5rem] text-fs-16 leading-(--lh-snug) font-bold">
        {q.road_order !== null && <span className="mr-1.5 text-primary-700">{road(q)}</span>}
        {q.title}
        {q.course && (
          <>
            <CourseMark className="ml-1.5" />
            <span className="sr-only"> 과제·공부 이야기로 돼요</span>
          </>
        )}
      </span>
      <span className="flex flex-none items-center gap-2.5 max-md:ml-auto max-md:gap-2">
        <span
          role="img"
          aria-label={`칸 ${q.total}개 중 ${q.filled}개에 말이 있어요`}
          className="inline-flex gap-1"
        >
          {Array.from({ length: q.total }, (_, i) => (
            <i
              key={i}
              className={cn(
                'size-1.75 rounded-full',
                i < q.filled ? 'bg-primary-600' : 'bg-(--c-gray-300)',
              )}
            />
          ))}
        </span>
        {q.resting && (
          <span
            className={cn(
              tag,
              'border border-dashed border-(--tag-rest-line) bg-background text-(--tag-rest-fg)',
            )}
          >
            이어 하던 대화
          </span>
        )}
        {done && <HandCheck className="-mr-1" />}
        <span className={cn(tag, STATUS_TAG[status])}>{status}</span>
        <ChevronRight aria-hidden="true" className="size-4.5 text-fg-mute max-md:hidden" />
      </span>
    </button>
  )
}

'use client'

import {
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  CircleAlert,
  Clock,
  Info,
  RefreshCw,
} from 'lucide-react'
import Link from 'next/link'
import { Dialog } from 'radix-ui'
import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'

import { Page } from '@/_components/app-shell'
import { HandStroke } from '@/_components/hand-marks'
import { Steps } from '@/_components/steps'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { AI_TRANSFER } from '@/lib/ai-transfer'
import { cn } from '@/lib/cn'
import { useMobile } from '@/lib/use-mobile'
import { AREA_NAME, type QuestionItem, type Status } from '@/lib/question-list'
import {
  askingSlot,
  filledCount,
  MAX_TEXT,
  mineIn,
  partsOf,
  quotedIn,
  type Message,
  type OpenReason,
  type Talk,
} from '@/lib/talk'
import type { Hidden } from '@/lib/talk-tab'

import { road, STATUS_TAG, tag } from '../question-list-view'
import { Cover, HideMenu, hides } from './cover'
import { SlotPanel, type SlotActions } from './slot-panel'

// SC-06 그리기 부품 — docs/spec/37-talk-screen.md, 시안 docs/design/app/sc06.html(D-051).

export type Notice = { tone: 'info' | 'error'; title: string; body: string }
export type Head = { question: Pick<QuestionItem, 'title' | 'area' | 'road_order'>; status: Status }

export type TalkViewProps = SlotActions & {
  head: Head | null // 질문 리스트를 아직 못 읽었으면 null
  talk: Talk
  said?: string | null // 보냈고 아직 답이 없는 내 말
  thinking?: boolean
  // 이어 하던 대화면 지워지는 날짜. 날짜를 아직 모르면 null, 새 대화면 undefined
  resumedUntil?: string | null
  notice?: Notice | null
  flash?: readonly string[]
  hidden?: Hidden | null // 가린 범위(스펙 45)
  onHide: (hidden: Hidden | null) => void
  text: string
  onText: (text: string) => void
  onSend: () => void
  onWrapup: () => void
}

export function TalkView({
  head,
  talk,
  said = null,
  thinking = false,
  resumedUntil,
  notice = null,
  flash = [],
  hidden = null,
  onHide,
  text,
  onText,
  onSend,
  onWrapup,
  onMove,
  onDrop,
}: TalkViewProps) {
  const [container, setContainer] = useState<HTMLElement | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const panel = {
    slots: talk.slots,
    asking: askingSlot(talk),
    flash,
    covered: hides(hidden, 'me'),
    onWrapup,
    onMove,
    onDrop,
    container,
  }
  const chips = !thinking && said === null ? (talk.messages.at(-1)?.chips ?? []) : []

  // 보기는 입력창에 넣기만 한다. 쓰던 글은 지우지 않는다(AC-37.14)
  const pick = (chip: string) => {
    input.current?.focus()
    write(text.trim() === '' ? chip : `${text} ${chip}`)
  }

  // 내 말을 가리는 동안에는 지금 쓰고 있는 글만 보인다. 떠났거나, 실패해 저절로 돌아온 글은 가린다(AC-45.10)
  const [writing, setWriting] = useState<string | null>(null)
  const write = (next: string) => {
    setWriting(next)
    onText(next)
  }

  return (
    <TalkFrame head={head}>
      <div className="grid grid-cols-[minmax(0,1fr)_17.5rem] gap-4 max-md:flex max-md:min-h-0 max-md:flex-1 max-md:flex-col max-md:gap-0">
        <section
          aria-label="교수님과 이야기하기"
          className="relative flex h-[clamp(31.25rem,calc(100vh-18.125rem),47.5rem)] flex-col overflow-hidden rounded-card border border-line bg-background shadow-card max-md:h-auto max-md:min-h-0 max-md:flex-1 max-md:rounded-none max-md:border-x-0 max-md:border-b-0 max-md:shadow-none"
        >
          <div className="flex min-h-14 flex-none items-center gap-2.5 border-b border-line py-1 pr-2 pl-4 text-fs-14 max-md:min-h-11 max-md:gap-0 max-md:p-0">
            <SlotSheet {...panel} />
            <h2 className="font-bold max-md:hidden">교수님과 이야기하기</h2>
            <span className="text-fs-13 text-fg-mute max-md:hidden">한 번에 하나만 물어봐요</span>
            <AiScope />
            <HideMenu hidden={hidden} onHide={onHide} container={container} />
          </div>
          <Messages
            talk={talk}
            said={said}
            thinking={thinking}
            resumedUntil={resumedUntil}
            chips={chips}
            onPick={pick}
            hidden={hidden}
          />
          <Composer
            inputRef={input}
            text={text}
            onText={write}
            onSend={() => {
              setWriting(null)
              onSend()
            }}
            covered={hides(hidden, 'me') && text !== '' && writing !== text}
            onWriting={(now) => setWriting(now ? text : null)}
            locked={thinking}
            notice={notice}
          />
        </section>
        <aside
          aria-labelledby="slots-title"
          className="sticky top-[calc(var(--hd-h)+var(--sp-4))] self-start rounded-card border border-line bg-background p-4 shadow-card max-md:hidden"
        >
          <h2 id="slots-title" className="float-left text-fs-15 font-bold">
            칸에 담긴 말
          </h2>
          <SlotPanel {...panel} />
        </aside>
      </div>
      {/* 반짝임은 눈으로만 보인다 → 읽는 도구에는 글로(AC-37.12) */}
      <p role="status" className="sr-only">
        {talk.slots
          .filter((s) => flash.includes(s.key))
          .map((s) => `‘${s.label}’ 칸에 내 말을 담았어요.`)
          .join(' ')}
      </p>
      {/* 시트·메뉴·창이 그려지는 곳. body에 두면 로그인 가드가 가리지 못한다(AC-37.15) */}
      <div ref={setContainer} />
    </TalkFrame>
  )
}

// 머리(뒤로·단계·문항 제목)와 틀. 휴대폰에서는 화면 높이에 딱 맞춰 대화만 구른다
// SC-07(정리 확인)도 같은 머리를 쓴다
export function TalkFrame({
  head,
  step = 1,
  className,
  children,
}: {
  head: Head | null
  step?: 1 | 2
  className?: string
  children: ReactNode
}) {
  const q = head?.question
  // 휴대폰에서 글을 쓰는 동안(키보드가 열림) 머리를 접는다(시안 body.kb-open)
  const fold = 'max-md:group-has-[textarea:focus]/talk:hidden'
  return (
    <Page
      className={cn(
        'group/talk max-w-227 max-md:flex max-md:h-[calc(100dvh-var(--hd-h-m)-var(--bw))] max-md:flex-col max-md:px-0 max-md:pt-2 max-md:pb-0',
        className,
      )}
    >
      <div
        className={cn(
          'mb-5 grid grid-cols-[1fr_auto_1fr] items-center gap-4 max-md:mb-0.5 max-md:grid-cols-[auto_1fr] max-md:gap-2 max-md:px-3',
          fold,
        )}
      >
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1 justify-self-start rounded-md px-1 text-fs-14 whitespace-nowrap max-md:px-0 font-medium text-fg-3 hover:text-fg"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          질문 리스트
        </Link>
        <div className="max-md:justify-self-end">
          <Steps current={step} />
        </div>
      </div>
      <div className={cn('mb-5 max-md:mb-2 max-md:px-4', fold)}>
        {head && q && (
          <p className="mb-2 flex flex-wrap gap-1.5 max-md:hidden">
            <span className={cn(tag, STATUS_TAG[head.status])}>{head.status}</span>
            <span className={cn(tag, STATUS_TAG['미작성'])}>
              {q.road_order !== null && `${road(q)} · `}
              {q.area} {AREA_NAME[q.area]}
            </span>
          </p>
        )}
        <h1 className="text-fs-28 leading-(--lh-tight) font-bold tracking-tight max-md:text-fs-18">
          {q?.title ?? (step === 1 ? '교수님과 이야기하기' : '정리 확인')}
        </h1>
        <HandStroke className="mt-2 max-md:mt-1.5 max-md:w-13" />
      </div>
      {children}
    </Page>
  )
}

// ---------- 휴대폰: 위 띠 + 아래 시트 ----------
function SlotSheet(panel: Parameters<typeof SlotPanel>[0]) {
  const [open, setOpen] = useState(false)
  const mobile = useMobile()
  // 연 채 가로로 돌리면 시트는 CSS로 사라지고 화면만 잠긴 채 남는다 → 넓어지면 닫는다
  if (open && !mobile) setOpen(false)
  const sheet = useRef<HTMLDivElement>(null)
  const { slots, asking, flash, container } = panel
  const now = slots.find((s) => s.key === asking)?.label ?? '다 모였어요'
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className={cn(
            'flex min-h-11 min-w-0 flex-1 items-center gap-2 bg-primary-50/40 py-1.5 pr-3 pl-4 text-left text-fs-14 text-fg-2 focus-visible:-outline-offset-3 md:hidden',
            flash.length > 0 && 'bg-primary-50',
          )}
        >
          <span className="min-w-0 flex-1 truncate">
            칸에 담긴 말{' '}
            <b className="font-bold text-fg">
              {filledCount(slots)}/{slots.length}
            </b>{' '}
            · 지금: {now}
          </span>
          <ChevronDown aria-hidden="true" className="size-4.5 flex-none" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal container={container}>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-(--scrim) md:hidden" />
        <Dialog.Content
          ref={sheet}
          tabIndex={-1}
          aria-describedby={undefined}
          // 기본은 첫 버튼인데, 화면 아래에 가려 있을 수 있다
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            sheet.current?.focus()
          }}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-auto rounded-t-2xl bg-background px-4 pt-5 pb-[calc(var(--sp-5)+env(safe-area-inset-bottom))] text-fg shadow-modal outline-none md:hidden"
        >
          <div
            aria-hidden="true"
            className="mx-auto -mt-1.5 mb-3 h-1 w-10 rounded-full bg-(--c-gray-300)"
          />
          <Dialog.Title className="float-left text-fs-15 font-bold">칸에 담긴 말</Dialog.Title>
          <SlotPanel {...panel} />
          <Dialog.Close asChild>
            <Button variant="ghost" className="mt-2 w-full">
              닫기
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// ---------- AI가 보는 범위 ----------
// 동의서와 같은 자료를 쓴다 — 따로 적으면 동의한 것과 화면이 달라진다(AC-37.17, 큰일 4)
function AiScope() {
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const id = useId()
  const close = () => {
    setOpen(false)
    opener.current?.focus()
  }
  const onEscape = useEffectEvent((e: globalThis.KeyboardEvent) => {
    if (e.key !== 'Escape') return
    // 글을 쓰던 중이면 입력창의 포커스를 빼앗지 않는다
    if (document.activeElement instanceof HTMLTextAreaElement) setOpen(false)
    else close()
  })
  useEffect(() => {
    if (!open) return
    const listen = (e: globalThis.KeyboardEvent) => onEscape(e)
    document.addEventListener('keydown', listen)
    return () => document.removeEventListener('keydown', listen)
  }, [open])
  return (
    <div className="ml-auto max-md:hidden">
      <Button
        ref={opener}
        variant="link"
        size="sm"
        className="min-h-11 px-1.5"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <Info aria-hidden="true" />
        AI가 보는 범위
      </Button>
      <div
        id={id}
        role="region"
        aria-labelledby={`${id}-title`}
        hidden={!open}
        className="absolute top-14 right-3 z-10 max-h-[calc(100%-var(--sp-16))] w-95 max-w-[calc(100%-var(--sp-6))] overflow-auto rounded-banner border border-line bg-background p-4 text-fs-14 shadow-modal"
      >
        <h3 id={`${id}-title`} className="mb-2 text-fs-15 font-bold">
          AI가 보는 범위
        </h3>
        <dl>
          <dt className="font-bold">보내는 것</dt>
          <dd className="mt-0.5 text-fg-2">{AI_TRANSFER.sent.join('. ')}.</dd>
          <dt className="mt-2 font-bold">보내지 않는 것</dt>
          <dd className="mt-0.5 text-fg-2">{AI_TRANSFER.notSent.join(', ')}.</dd>
        </dl>
        <p className="mt-2.5 text-fs-13 text-fg-3">
          대화가 길어져도 AI가 읽는 양은 늘지 않아요. 앞에서 한 말은 칸에 담겨 있어요.
        </p>
        <div className="mt-2 text-right">
          <Button variant="link" size="sm" className="min-h-11" onClick={close}>
            닫기
          </Button>
        </div>
      </div>
    </div>
  )
}

// ---------- 대화 ----------
function Messages({
  talk,
  said,
  thinking,
  resumedUntil,
  chips,
  onPick,
  hidden,
}: Required<Pick<TalkViewProps, 'talk' | 'thinking'>> &
  Pick<TalkViewProps, 'resumedUntil'> & {
    said: string | null
    chips: readonly string[]
    onPick: (chip: string) => void
    hidden: Hidden | null
  }) {
  const box = useRef<HTMLDivElement>(null)
  const count = talk.messages.length
  // 새 말이 오면 맨 아래로. 가드가 화면을 숨겼다 다시 보이면 구른 자리가 0이 되고,
  // 키보드가 열리면 높이가 줄어든다 → 크기가 바뀔 때도 맨 아래를 지킨다
  useEffect(() => {
    const el = box.current
    if (!el) return
    const toEnd = () => {
      el.scrollTop = el.scrollHeight
    }
    toEnd()
    const watch = new ResizeObserver(toEnd)
    watch.observe(el)
    return () => watch.disconnect()
  }, [count, said, thinking, chips.length])

  return (
    <div
      ref={box}
      role="log"
      aria-label="대화"
      // 넘치면 키보드로도 굴릴 수 있게(axe scrollable-region-focusable)
      tabIndex={0}
      className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 py-4.5 focus-visible:-outline-offset-3 max-md:px-3 max-md:py-3.5"
    >
      {resumedUntil !== undefined && (
        <Alert variant="neutral" role="note" className="flex-none">
          <Clock aria-hidden="true" />
          <p>
            이어 하던 대화예요.
            {resumedUntil !== null && (
              <>
                {' '}
                {resumedUntil} 밤 12시에 지워져요{' '}
                <span className="text-fg-3">(더 이야기하면 그날부터 다시 7일 남아요)</span>
              </>
            )}
          </p>
        </Alert>
      )}
      {talk.messages.map((m, i) => (
        <MessageRow key={i} message={m} hidden={hidden} />
      ))}
      {said !== null && (
        <MessageRow message={{ role: 'student', kind: null, text: said }} hidden={hidden} />
      )}
      {chips.length > 0 && (
        <div role="group" aria-label="보기 고르기" className="-mt-1.5 ml-10">
          <p className="mb-1.5 text-fs-13 text-fg-3">
            보기를 누르면 입력창에 들어가요. 고쳐서 보내도 돼요.
          </p>
          <Cover on={hides(hidden, 'ai')}>
            <div className="flex flex-wrap gap-1.5">
              {chips.map((c) => (
                <Button
                  key={c}
                  variant="chip"
                  size="chip"
                  className="min-h-11"
                  onClick={() => onPick(c)}
                >
                  {c}
                </Button>
              ))}
            </div>
          </Cover>
        </div>
      )}
      {thinking && (
        <div className="flex items-start gap-2.5">
          <Avatar />
          <div className="flex min-h-11 items-center gap-1.25 rounded-2xl rounded-tl-sm bg-(--bubble-ai) px-4">
            {[0, 1, 2].map((i) => (
              <i
                key={i}
                aria-hidden="true"
                className="size-1.75 animate-pulse rounded-full bg-(--c-gray-400) motion-reduce:hidden"
                style={{ animationDelay: `${i * 200}ms` }}
              />
            ))}
            <span className="text-fs-14 text-fg-3 motion-safe:sr-only">생각 중이에요</span>
          </div>
        </div>
      )}
    </div>
  )
}

const Avatar = ({ hidden = false }: { hidden?: boolean }) => (
  <span
    aria-hidden="true"
    className={cn(
      'grid size-7.5 flex-none place-items-center rounded-full bg-primary-600 text-fs-13 font-extrabold text-primary-foreground',
      hidden && 'invisible',
    )}
  >
    M
  </span>
)

const bubble =
  'min-w-0 rounded-2xl px-3.5 py-2.5 text-fs-15 leading-(--lh-body) whitespace-pre-wrap max-md:text-fs-16'

// data-who: 누구의 말인지. 가리기(#217)가 이 표시로 고른다(AC-37.18)
function MessageRow({ message, hidden }: { message: Message; hidden: Hidden | null }) {
  const mine = hides(hidden, 'me')
  if (message.role === 'student') {
    // 도움 버튼만 누른 말은 빈 글로 온다 — 어느 버튼인지는 API가 알려 주지 않는다
    if (message.text === '') return <SystemLine>도움 버튼을 눌렀어요</SystemLine>
    return (
      <div data-who="me" className="max-w-[88%] self-end max-md:max-w-[92%]">
        <span className="sr-only">나:</span>
        <Cover on={mine} className="rounded-2xl rounded-tr-sm">
          <p className={cn(bubble, 'rounded-tr-sm bg-(--bubble-me) text-primary-foreground')}>
            {message.text}
          </p>
        </Cover>
      </div>
    )
  }
  // 늦음·멈춤은 교수님 말이 아니라 안내다(D-075)
  if (message.kind === 'delay') return <SystemLine>{message.text}</SystemLine>

  const { text, quotes, after, help } = partsOf(message)
  // AI 말을 가리면 말풍선째 가린다. 내 말만 가리면 그 속의 내 글만 가린다(AC-45.3·45.8)
  const whole = hides(hidden, 'ai')
  const inner = mine && !whole
  const quoted = inner ? mineIn(message.kind, text) : quotedIn(message.kind, text)
  return (
    <div data-who="ai" className="flex max-w-[88%] flex-col gap-1.5 max-md:max-w-[92%]">
      {text !== '' && (
        <div className="flex items-start gap-2.5">
          <Avatar />
          <span className="sr-only">교수님:</span>
          <Cover on={whole} className="rounded-2xl rounded-tl-sm">
            <div className={cn(bubble, 'rounded-tl-sm bg-(--bubble-ai)')}>
              <p>
                {quoted ? (
                  <>
                    {quoted[0]}
                    <span data-who="me">
                      <Cover on={inner} inline>
                        {quoted[1]}
                      </Cover>
                    </span>
                    {quoted[2]}
                  </>
                ) : (
                  text
                )}
              </p>
              {quotes.length > 0 && (
                // 교수님 말풍선 안에 있어도 글은 내 말이다
                <div data-who="me" className="my-1.5 border-l-3 border-line-strong py-1.5 pl-3">
                  <Cover on={inner}>
                    <ul className="list-none">
                      {quotes.map((q, i) => (
                        <li key={i} className="my-0.5">
                          {q}
                        </li>
                      ))}
                    </ul>
                  </Cover>
                </div>
              )}
              {after !== '' && <p>{after}</p>}
            </div>
          </Cover>
        </div>
      )}
      {help.length > 0 && (
        <div className="flex items-start gap-2.5">
          <Avatar hidden={text !== ''} />
          <Cover on={whole} className="rounded-2xl rounded-tl-sm">
            <div className={cn(bubble, 'rounded-tl-sm bg-(--bubble-ai)')}>
              {help.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </Cover>
        </div>
      )}
    </div>
  )
}

const SystemLine = ({ children }: { children: ReactNode }) => (
  <p className="max-w-full self-center rounded-2xl border border-line bg-(--c-gray-50) px-3 py-1 text-center text-fs-13 whitespace-pre-wrap text-fg-3">
    {children}
  </p>
)

// ---------- 입력 ----------
function Composer({
  inputRef,
  text,
  onText,
  onSend,
  covered,
  onWriting,
  locked,
  notice,
}: Pick<TalkViewProps, 'text' | 'onText' | 'onSend'> & {
  covered: boolean
  onWriting: (now: boolean) => void // 입력창에 들어왔다 / 떠났다
  inputRef: React.RefObject<HTMLTextAreaElement | null>
  locked: boolean
  notice: Notice | null
}) {
  const mobile = useMobile()
  const over = text.length > MAX_TEXT
  const blocked = locked || over
  const send = () => {
    if (text.trim() === '') inputRef.current?.focus()
    else onSend()
  }
  const id = useId()

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey) return
    // 한글을 조합하는 중의 Enter는 글자를 끝내는 것이다. 사파리는 isComposing 대신 229로 알린다(AC-37.10)
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (mobile) return // 휴대폰에서는 줄바꿈
    e.preventDefault()
    if (!blocked) send()
  }

  return (
    <div className="flex-none border-t border-line px-3 pt-2.5 pb-2 max-md:px-2.5 max-md:pt-2 max-md:pb-[calc(var(--sp-2)+env(safe-area-inset-bottom))]">
      {notice && (
        <Alert
          variant={notice.tone}
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className="mb-2"
        >
          {notice.tone === 'error' ? (
            <CircleAlert aria-hidden="true" />
          ) : (
            <Info aria-hidden="true" />
          )}
          <p>
            <b className="block font-bold">{notice.title}</b>
            {notice.body}
          </p>
        </Alert>
      )}
      <div
        className={cn(
          'flex items-end gap-2 rounded-banner border border-input-line py-1.5 pr-1.5 pl-3 focus-within:border-primary-600 focus-within:ring-3 focus-within:ring-primary-200',
          over &&
            'border-danger ring-3 ring-danger-bg focus-within:border-danger focus-within:ring-danger-bg',
        )}
      >
        <label htmlFor={`${id}-text`} className="sr-only">
          교수님에게 보낼 말
        </label>
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <textarea
            id={`${id}-text`}
            ref={inputRef}
            rows={1}
            autoComplete="off"
            placeholder={
              mobile
                ? '짧게 여러 번 보내도 괜찮아요.'
                : '길게 써도 괜찮아요. 문장마다 나눠서 칸에 담을게요.'
            }
            value={text}
            onChange={(e) => onText(e.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => onWriting(true)}
            onClick={() => onWriting(true)} // 실패해 돌아온 글은 초점이 그대로다 → 누르면 보인다
            onBlur={() => onWriting(false)}
            aria-invalid={over || undefined}
            aria-describedby={over ? `${id}-over` : undefined}
            className={cn(
              'block field-sizing-content max-h-35 min-h-11 w-full resize-none bg-transparent py-2.5 text-fs-15 leading-normal outline-none placeholder:text-fg-mute max-md:text-fs-16',
              covered && 'blur-md',
            )}
          />
          {covered && (
            <span className="pointer-events-none absolute inset-0 grid place-items-center rounded-md bg-(--c-gray-100)/85 text-fs-13 font-medium text-fg-2">
              가렸어요. 누르면 보여요
            </span>
          )}
        </div>
        <Button
          aria-label="보내기"
          aria-disabled={blocked || undefined}
          // 입력창의 포커스를 지킨다 — 휴대폰에서 키보드가 닫히며 버튼이 움직이면 누르기가 빗나간다
          onPointerDown={(e) => e.preventDefault()}
          onClick={send}
          className="size-11 flex-none px-0"
        >
          <ArrowUp aria-hidden="true" className="size-5" />
        </Button>
      </div>
      <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-fs-13 text-fg-mute">
        {over ? (
          <p id={`${id}-over`} role="alert" className="text-danger-ink">
            1,000자까지 쓸 수 있어요. 조금 나눠서 보내 주세요.
          </p>
        ) : (
          <span className="max-md:hidden">Enter 보내기 · Shift+Enter 줄바꿈</span>
        )}
        {text.length > MAX_TEXT * 0.8 && (
          <span className={cn(over && 'font-semibold text-danger-ink')}>
            {text.length.toLocaleString('ko-KR')} / 1,000
          </span>
        )}
      </div>
    </div>
  )
}

// ---------- 못 연 때 (AC-37.4) ----------
const PROBLEM: Record<OpenReason, { title: string; body: string; retry: boolean }> = {
  failed: {
    title: '대화를 불러오지 못했어요.',
    body: '내 글은 그대로 있어요. 잠시 뒤 다시 불러와 주세요.',
    retry: true,
  },
  recheck: {
    title: '대화를 불러오지 못했어요.',
    body: '내 글은 그대로 있어요. 잠시 뒤 다시 불러와 주세요.',
    retry: true,
  },
  gone: {
    title: '이 문항을 열 수 없어요.',
    body: '질문 리스트에서 다시 골라 주세요.',
    retry: false,
  },
  retired: {
    title: '이 문항은 이제 새로 이야기를 시작할 수 없어요.',
    body: '저장한 답변은 그대로 있어요.',
    retry: false,
  },
  other_talk: {
    title: '이 문항에 쉬고 있는 다른 대화가 있어요.',
    body: '그 대화는 그대로 있어요.',
    retry: false,
  },
}

export function TalkProblem({
  head,
  reason,
  onRetry,
}: {
  head: Head | null
  reason: OpenReason
  onRetry: () => void
}) {
  const { title, body, retry } = PROBLEM[reason]
  return (
    <TalkFrame head={head}>
      <Alert variant={retry ? 'error' : 'neutral'} className="max-md:mx-4 max-md:w-auto">
        <CircleAlert aria-hidden="true" />
        <div>
          <b className="block font-bold">{title}</b>
          {body}
          <div className="mt-2 flex flex-wrap gap-2">
            {retry && (
              <Button variant="outline" size="sm" className="min-h-11" onClick={onRetry}>
                <RefreshCw aria-hidden="true" />
                다시 불러오기
              </Button>
            )}
            <Button asChild variant="outline" size="sm" className="min-h-11">
              <Link href="/">질문 리스트로</Link>
            </Button>
          </div>
        </div>
      </Alert>
    </TalkFrame>
  )
}

export function TalkLoading({ head }: { head: Head | null }) {
  return (
    <TalkFrame head={head}>
      <p role="status" className="text-fs-15 text-fg-3 max-md:px-4">
        대화를 불러오는 중이에요
      </p>
    </TalkFrame>
  )
}

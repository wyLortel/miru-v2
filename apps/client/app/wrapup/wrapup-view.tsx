'use client'

import { Check, CircleAlert, Clock, Eye, EyeOff, Info, RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, type ReactNode } from 'react'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import {
  chosenOf,
  isChosen,
  type Choices,
  type WrapupDraft,
  type WrapupReason,
  type WrapupSlot,
} from '@/lib/wrapup'

import { Cover } from '../talk/cover'
import { TalkFrame, type Head, type Notice } from '../talk/talk-view'

// SC-07 그리기 부품 — docs/spec/43-wrapup-screen.md, 시안 docs/design/app/sc07.html.

// 대화 화면은 휴대폰에서 화면 높이에 맞추지만, 여기는 글이 길면 화면 전체가 구른다
function Frame({ head, children }: { head: Head | null; children: ReactNode }) {
  return (
    <TalkFrame
      head={head}
      step={2}
      className="max-w-[calc(var(--content)+var(--sp-12))] max-md:block max-md:h-auto"
    >
      {children}
    </TalkFrame>
  )
}

export type WrapupViewProps = {
  head: Head | null
  slots: readonly WrapupSlot[]
  choices: Choices
  onChoose: (draftId: string, on: boolean) => void
  restarted?: boolean // 지워진 뒤 새로 열린 대화(AC-43.5)
  closed?: boolean // 은퇴 문항 — 새 이야기를 권하지 않는다
  notice?: Notice | null
  saving?: boolean
  covered?: boolean // 내 말을 가리는 동안(스펙 45)
  onShow?: () => void
  onSave: () => void
}

export function WrapupView({
  head,
  slots,
  choices,
  onChoose,
  restarted = false,
  closed = false,
  notice = null,
  saving = false,
  covered = false,
  onShow,
  onSave,
}: WrapupViewProps) {
  const count = chosenOf(slots, choices).length
  const busy = saving && !notice // 안내가 떠 있으면 저장하는 중이 아니라 다시 읽는 중이다
  // 내용이 바뀌었다는 안내는 위에 두고 그리로 옮긴다: 다시 골라야 한다.
  // 저장이 안 됐다는 안내는 누른 버튼 곁에 둔다
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (notice?.tone !== 'info') return
    top.current?.focus()
    // focus()가 반쯤 보이는 곳까지 굴려 줄지는 브라우저마다 다를 수 있다 → 헤더에 가리지 않는 곳까지 직접 굴린다
    top.current?.scrollIntoView({ block: 'nearest' })
  }, [notice])

  const title = useRef<HTMLHeadingElement>(null)

  return (
    <Frame head={head}>
      {covered && (
        <Alert
          variant="neutral"
          role="note"
          className="mb-4 items-center max-md:mx-4 max-md:w-auto"
        >
          <EyeOff aria-hidden="true" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>대화에서 가린 내 말을 여기서도 가렸어요.</p>
            <Button
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => {
                onShow?.()
                title.current?.focus() // 이 버튼은 사라진다
              }}
            >
              <Eye aria-hidden="true" />
              다시 보기
            </Button>
          </div>
        </Alert>
      )}
      {notice?.tone === 'info' && (
        <Alert
          ref={top}
          tabIndex={-1}
          variant="info"
          role="status"
          className="mb-4 scroll-mt-[calc(var(--hd-h)+var(--sp-4))] max-md:mx-4 max-md:w-auto"
        >
          <RefreshCw aria-hidden="true" />
          <NoticeText {...notice} />
        </Alert>
      )}
      {restarted && (
        <Alert variant="neutral" role="note" className="mb-4 max-md:mx-4 max-md:w-auto">
          <Info aria-hidden="true" />
          <p>칸에 담기지 않은 말은 교수님과 나눈 대화와 함께 사라졌어요.</p>
        </Alert>
      )}
      <section
        aria-labelledby="wrapup-title"
        // 휴대폰에서는 상자를 없앤다 — 아래에 붙는 영역이 이 상자 안에 갇혀 화면 밖으로 밀리지 않게
        className="max-md:contents md:rounded-card md:border md:border-line md:bg-background md:p-6 md:shadow-card"
      >
        <div className="max-md:mx-4 max-md:rounded-banner max-md:border max-md:border-line max-md:p-4 max-md:shadow-card">
          <h2
            id="wrapup-title"
            ref={title}
            tabIndex={-1}
            className="text-fs-20 leading-(--lh-tight) font-bold outline-none"
          >
            남길 문장만 체크하면 돼요
          </h2>
          <p className="mt-1 text-fs-15 text-fg-3">
            체크한 문장만 답변에 들어가요. AI가 새 문장을 만들지 않아요.
          </p>
          {slots.map((s) => (
            <SlotBlock
              key={s.key}
              slot={s}
              choices={choices}
              onChoose={onChoose}
              locked={saving || covered}
              covered={covered}
            />
          ))}
        </div>
        {/* 휴대폰에서는 늘 아래에 붙어 있다(엄지 자리) */}
        <div
          data-slot="save-bar"
          className="mt-6 border-t border-line bg-background pt-5 max-md:sticky max-md:bottom-0 max-md:z-30 max-md:mt-4 max-md:flex max-md:max-h-[70dvh] max-md:flex-col max-md:px-3 max-md:pt-2.5 max-md:pb-[calc(var(--sp-3)+env(safe-area-inset-bottom))]"
        >
          {/* 자리가 모자라면 이 안내만 구른다. 오류와 저장 버튼은 늘 보인다 */}
          <div className="max-md:min-h-0 max-md:overflow-y-auto">
            <div className="text-fs-14 text-fg-2 max-md:text-fs-13">
              <p className="font-semibold">체크하지 않은 말은 저장하면 사라져요.</p>
              <p className="mt-1">
                저장하면 교수님과 나눈 대화는 바로 지워져요. 칸에 담기지 않은 말도 함께 사라져요.
              </p>
            </div>
            <details className="group text-fs-13 text-fg-3">
              <summary className="block min-h-11 cursor-pointer list-none py-3 leading-normal [&::-webkit-details-marker]:hidden">
                <Clock aria-hidden="true" className="mr-1 inline size-3.5 align-[-0.125em]" />
                지운 글은 가장 길게는 30일 동안 복구·감시 기록에 남을 수 있어요 ·{' '}
                <span className="font-semibold whitespace-nowrap text-primary-700 underline">
                  자세히
                </span>
              </summary>
              <ul className="mb-2 list-disc pl-4.5 leading-relaxed">
                <li>지운 글도 복구용 DB 기록에 7일(유료 요금제면 30일) 남을 수 있어요.</li>
                <li>AI에 보낸 글은 AI 회사의 감시 기록에 보낸 때부터 최대 30일 남을 수 있어요.</li>
              </ul>
            </details>
          </div>
          {covered && (
            <p className="text-fs-14 text-fg-2">다시 보기를 누르면 고르고 저장할 수 있어요.</p>
          )}
          {count === 0 && (
            <p role="status" className="flex items-center gap-1.5 text-fs-14 text-danger-ink">
              <CircleAlert aria-hidden="true" className="size-4 flex-none" />한 문장 이상 골라
              주세요.
            </p>
          )}
          {notice?.tone === 'error' && (
            <Alert variant="error" className="mt-2 flex-none">
              <CircleAlert aria-hidden="true" />
              <NoticeText {...notice} />
            </Alert>
          )}
          <div className="mt-4 flex justify-end gap-2 max-md:mt-2 max-md:items-center">
            {!(restarted && closed) && (
              <Button
                asChild
                variant="outline"
                // 저장하는 중에는 지우고 있는 대화로 보내지 않는다
                aria-disabled={busy || undefined}
                className="min-h-11 max-md:border-transparent max-md:px-2"
              >
                <Link href="/talk">
                  {restarted ? (
                    '이어서 이야기하기'
                  ) : (
                    <span>
                      대화로 <span className="max-md:sr-only">돌아가기</span>
                    </span>
                  )}
                </Link>
              </Button>
            )}
            <Button
              className="min-h-11 max-md:min-h-12 max-md:flex-1"
              aria-disabled={count === 0 || saving || covered || undefined}
              onClick={onSave}
            >
              {busy ? '저장하고 있어요' : `고른 ${count}문장 저장하기`}
            </Button>
          </div>
        </div>
      </section>
    </Frame>
  )
}

const NoticeText = ({ title, body }: Notice) => (
  <p>
    <b className="block font-bold">{title}</b>
    {body}
  </p>
)

// 좁은 화면에서 학생 글의 자리를 빼앗지 않게 표시는 글 아래 줄로 내린다
const marked = 'flex gap-2.5 max-md:flex-col max-md:gap-1'
const mark =
  'flex-none self-start rounded-full bg-(--c-gray-100) px-2 py-0.5 text-fs-12 font-semibold text-fg-3'

function SlotBlock({
  slot,
  choices,
  onChoose,
  locked,
  covered,
}: { slot: WrapupSlot; locked: boolean; covered: boolean } & Pick<
  WrapupViewProps,
  'choices' | 'onChoose'
>) {
  const id = `slot-${slot.key}`
  return (
    <div role="group" aria-labelledby={id} className="mt-5">
      <h3
        id={id}
        className="flex flex-wrap items-baseline gap-2 text-fs-14 font-bold text-primary-700"
      >
        {slot.label}
        {slot.guide !== '' && (
          <small className="text-fs-13 font-medium text-fg-mute">{slot.guide}</small>
        )}
      </h3>
      {slot.existing.map((s) => (
        <div key={s.id} className={cn('mt-1.5 px-3 py-2.5', marked)}>
          <p data-who="me" className="min-w-0 flex-1 text-fs-15 whitespace-pre-wrap text-fg-2">
            <Cover on={covered} inline className="block">
              {s.text}
            </Cover>
          </p>
          <span className={mark}>저장한 문장</span>
        </div>
      ))}
      {slot.drafts.map((d) => (
        <DraftRow
          key={d.id}
          draft={d}
          on={isChosen(choices, d.id)}
          locked={locked}
          covered={covered}
          onChange={(on) => onChoose(d.id, on)}
        />
      ))}
      {slot.existing.length + slot.drafts.length === 0 && (
        <p className="mt-1 text-fs-14 text-fg-mute">비어 있어요</p>
      )}
    </div>
  )
}

// 체크 상자가 줄 전체를 덮는다 → 줄 어디를 눌러도 되고, 포커스 테두리도 줄에 생긴다
function DraftRow({
  draft,
  on,
  covered,
  locked, // 저장하는 중에 바꾼 체크는 저장에 들어가지 않는다
  onChange,
}: {
  draft: WrapupDraft
  on: boolean
  covered: boolean
  locked: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <label
      className={cn(
        'relative mt-1.5 flex min-h-11 items-start gap-2.5 rounded-lg border border-line px-3 py-2.5',
        !on && 'bg-surface-faint',
      )}
    >
      <input
        type="checkbox"
        checked={on}
        disabled={locked}
        onChange={(e) => onChange(e.target.checked)}
        // 키보드로 옮겨 온 줄이 헤더나 휴대폰 아래 영역(최대 70dvh)에 가리지 않게 굴린다
        className="absolute inset-0 size-full cursor-pointer scroll-mt-(--hd-h) appearance-none rounded-lg max-md:scroll-mb-[70dvh]"
      />
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 grid size-5 flex-none place-items-center rounded-sm border border-input-line bg-background',
          on && 'border-primary-600 bg-primary-600 text-primary-foreground',
        )}
      >
        {on && <Check className="size-3.5 stroke-3" />}
      </span>
      <span className={cn('min-w-0 flex-1', marked)}>
        <span
          data-who="me"
          className={cn(
            'min-w-0 flex-1 text-fs-15 whitespace-pre-wrap',
            !on && 'text-fg-mute line-through',
          )}
        >
          <Cover on={covered} inline className="block">
            {draft.text}
          </Cover>
        </span>
        {draft.skipped && <span className={mark}>넘긴 이야기</span>}
      </span>
    </label>
  )
}

// ---------- 못 연 때 (AC-43.6) ----------
const AGAIN = {
  title: '정리할 말을 불러오지 못했어요.',
  body: '칸에 담긴 말은 그대로 있어요. 잠시 뒤 다시 불러와 주세요.',
  retry: true,
}
const PROBLEM: Record<WrapupReason, { title: string; body: string; retry: boolean }> = {
  failed: AGAIN,
  recheck: AGAIN,
  empty: {
    title: '지금은 정리할 말이 없어요.',
    body: '이미 저장했거나, 칸에 담긴 말이 아직 없어요.',
    retry: false,
  },
  other_talk: {
    title: '이 문항에 쉬고 있는 다른 대화가 있어요.',
    body: '그 대화는 그대로 있어요.',
    retry: false,
  },
}

export function WrapupProblem({
  head,
  reason,
  onRetry,
}: {
  head: Head | null
  reason: WrapupReason
  onRetry: () => void
}) {
  const { title, body, retry } = PROBLEM[reason]
  return (
    <Frame head={head}>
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
    </Frame>
  )
}

export function WrapupLoading({ head }: { head: Head | null }) {
  return (
    <Frame head={head}>
      <p role="status" className="text-fs-15 text-fg-3 max-md:px-4">
        칸에 담긴 말을 불러오는 중이에요
      </p>
    </Frame>
  )
}

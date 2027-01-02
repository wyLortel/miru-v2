'use client'

import { ArrowRightLeft, X } from 'lucide-react'
import { AlertDialog, DropdownMenu } from 'radix-ui'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { filledCount, type Draft, type Slot } from '@/lib/talk'

import { Cover } from './cover'

// 칸에 담긴 말(SC-06 오른쪽, 휴대폰은 아래 시트) — docs/spec/37-talk-screen.md, 시안 app.css .panel·.slot·.sent

export type SlotActions = {
  // API-16·17(스펙 40). 넘기지 않으면 버튼이 보이지 않는다(AC-37.16)
  onMove?: (draftId: string, to: string) => void
  onDrop?: (draftId: string) => void
}

export type SlotPanelProps = SlotActions & {
  slots: readonly Slot[]
  asking: string | null
  flash: readonly string[] // 방금 담긴 칸
  covered?: boolean // 내 말을 가리는 동안(스펙 45)
  onWrapup: () => void
  // 메뉴와 창을 그릴 곳. 로그인 가드가 가리는 곳 안이어야 한다(AC-37.15)
  container: HTMLElement | null
}

export function SlotPanel({ slots, asking, flash, onWrapup, ...rest }: SlotPanelProps) {
  const filled = filledCount(slots)
  return (
    <>
      <p className="float-right flex items-center gap-1.5 text-fs-13 text-fg-mute">
        <span aria-hidden="true" className="inline-flex gap-0.75">
          {slots.map((s) => (
            <i
              key={s.key}
              className={cn(
                'size-1.5 rounded-full',
                s.drafts.length > 0 ? 'bg-primary-600' : 'bg-(--c-gray-200)',
              )}
            />
          ))}
        </span>
        <span className="sr-only">말이 담긴 칸 </span>
        {filled}/{slots.length}
      </p>
      <ul className="m-0 flex list-none flex-col gap-2 clear-both p-0 pt-2.5">
        {slots.map((s) => (
          <SlotBox
            key={s.key}
            slot={s}
            others={slots.filter((x) => x.key !== s.key)}
            now={s.key === asking}
            flash={flash.includes(s.key)}
            {...rest}
          />
        ))}
      </ul>
      <Button
        className="mt-3.5 w-full min-h-11"
        aria-disabled={filled === 0 || undefined}
        onClick={onWrapup}
      >
        여기까지 정리하기
      </Button>
      <p className="mt-2 text-center text-fs-13 text-fg-mute">
        칸에 담긴 말 중 남길 말은 다음 화면에서 골라요
      </p>
    </>
  )
}

function SlotBox({
  slot,
  others,
  now,
  flash,
  covered = false,
  onMove,
  onDrop,
  container,
}: Pick<SlotPanelProps, 'covered' | 'onMove' | 'onDrop' | 'container'> & {
  slot: Slot
  others: readonly Slot[]
  now: boolean
  flash: boolean
}) {
  const tinted = now || flash
  return (
    <li
      data-flash={flash || undefined}
      className={cn(
        'rounded-banner border border-line px-3 py-2.5 transition-colors duration-(--dur-3)',
        now && 'border-primary-200 bg-primary-50/40',
        flash && 'border-primary-600 bg-primary-50 ring-3 ring-primary-100',
      )}
    >
      <h3 className="flex flex-wrap items-center gap-1.5 text-fs-14 font-bold">
        {slot.label}
        {now && (
          <span className="rounded-full bg-primary-50 px-1.75 py-0.5 text-fs-12 font-semibold text-primary-700">
            지금 묻는 중
          </span>
        )}
        {slot.drafts.length > 0 && (
          <span className={cn('text-fs-12 font-medium', tinted ? 'text-fg-3' : 'text-fg-mute')}>
            {slot.drafts.length}문장
          </span>
        )}
      </h3>
      {slot.drafts.length === 0 && (
        <p className={cn('mt-0.5 text-fs-13', tinted ? 'text-fg-3' : 'text-fg-mute')}>
          비어 있어요
        </p>
      )}
      {slot.drafts.map((d) => (
        <div key={d.id} className="mt-1.5 flex items-start gap-1 text-fs-14 text-fg-2">
          <div data-who="me" className="min-w-0 flex-1 leading-normal whitespace-pre-wrap">
            <Cover on={covered}>
              <p>{d.text}</p>
            </Cover>
          </div>
          {/* 못 보는 문장을 빼면 되돌릴 수 없다 → 가린 동안에는 버튼을 두지 않는다(AC-45.9) */}
          {!covered && onMove && (
            <MoveMenu draft={d} others={others} onMove={onMove} container={container} />
          )}
          {!covered && onDrop && <DropDialog draft={d} onDrop={onDrop} container={container} />}
        </div>
      ))}
    </li>
  )
}

// 글자는 그대로 두고 칸만 바꾼다(D-007). AI가 칸을 틀릴 수 있어서 둔다(D-012)
function MoveMenu({
  draft,
  others,
  onMove,
  container,
}: {
  draft: Draft
  others: readonly Slot[]
  onMove: NonNullable<SlotActions['onMove']>
  container: HTMLElement | null
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="다른 칸으로 옮기기"
          title="다른 칸으로 옮기기"
          className="-mt-1 gap-0.5 text-fs-13 text-fg-3 max-md:w-auto max-md:px-1"
        >
          <ArrowRightLeft aria-hidden="true" />
          <span aria-hidden="true" className="md:hidden">
            옮기기
          </span>
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal container={container}>
        <DropdownMenu.Content
          align="end"
          collisionPadding={8}
          className="z-60 min-w-45 rounded-banner border border-line bg-popover p-1 shadow-modal"
        >
          <DropdownMenu.Label className="px-3 py-2 text-fs-13 text-fg-3">
            어느 칸으로 옮길까요?
          </DropdownMenu.Label>
          {others.map((s) => (
            <DropdownMenu.Item
              key={s.key}
              onSelect={() => onMove(draft.id, s.key)}
              className="flex min-h-11 cursor-pointer items-center rounded-md px-3 text-fs-14 font-semibold outline-none data-highlighted:bg-primary-50 data-highlighted:text-primary-700"
            >
              {s.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

// 뺀 말을 되돌리는 길이 없어 한 번 묻는다
function DropDialog({
  draft,
  onDrop,
  container,
}: {
  draft: Draft
  onDrop: NonNullable<SlotActions['onDrop']>
  container: HTMLElement | null
}) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="이 문장 빼기"
          title="이 문장 빼기"
          className="-mt-1 text-fg-3"
        >
          <X aria-hidden="true" />
        </Button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal container={container}>
        <AlertDialog.Overlay className="fixed inset-0 z-60 bg-(--scrim)" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-60 max-h-[calc(100dvh-var(--sp-8))] w-[calc(100%-var(--sp-8))] max-w-110 -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-xl bg-background p-6 text-fg shadow-modal">
          <AlertDialog.Title className="text-fs-20 leading-(--lh-tight) font-bold">
            이 문장을 칸에서 뺄까요?
          </AlertDialog.Title>
          <p
            data-who="me"
            className="mt-3 border-l-3 border-line-strong pl-3 text-fs-15 whitespace-pre-wrap text-fg-2"
          >
            {draft.text}
          </p>
          <AlertDialog.Description className="mt-3 text-fs-14 text-fg-3">
            칸에서 빼면 되돌릴 수 없어요. 대화에 있는 말은 그대로 남아요.
          </AlertDialog.Description>
          <div className="mt-6 flex flex-wrap justify-end gap-2 max-md:flex-col-reverse">
            <AlertDialog.Cancel asChild>
              <Button variant="outline" className="min-h-11">
                취소
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button className="min-h-11" onClick={() => onDrop(draft.id)}>
                칸에서 빼기
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

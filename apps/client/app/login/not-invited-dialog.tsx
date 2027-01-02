'use client'

import { Info } from 'lucide-react'
import { AlertDialog } from 'radix-ui'
import { useState, type RefObject } from 'react'

import { Button } from '@/components/ui/button'
import { GOOGLE_LOGIN_PATH } from '@/lib/login'

// 테스트 참여자 아님 안내 창 — docs/spec/30-not-invited-dialog.md. 창 모양은 시안 overlay.css .modal.
// 띠로 두면 눈에 안 띄어 왜 안 들어가지는지 몰랐다(#201 우영). 잘못이 아니라 안내라 노란 톤이다(D-039).
export function NotInvitedDialog({
  title,
  body,
  startLabel,
  onStart,
  returnFocusTo,
}: {
  title: string
  body: string
  startLabel: string
  onStart?: () => void
  // 닫으면 포커스가 갈 곳. 창을 연 버튼이 없어(주소로 열림) Radix가 돌아갈 곳을 모른다(AC-1.4)
  returnFocusTo: RefObject<HTMLElement | null>
}) {
  const [open, setOpen] = useState(true)

  return (
    <AlertDialog.Root open={open} onOpenChange={setOpen}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-(--scrim)" />
        <AlertDialog.Content
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            returnFocusTo.current?.focus()
          }}
          className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100vh-var(--sp-8))] w-[calc(100%-var(--sp-8))] max-w-110 -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-xl bg-background p-6 text-fg shadow-modal"
        >
          <div
            aria-hidden="true"
            className="mb-3.5 grid size-13 place-items-center rounded-banner bg-warning-bg text-warning"
          >
            <Info className="size-6" />
          </div>
          <AlertDialog.Title className="mb-2 text-fs-20 text-balance leading-(--lh-tight) font-bold">
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description className="text-fs-15 text-fg-3">{body}</AlertDialog.Description>
          <div className="mt-6 flex flex-col gap-2">
            {/* 글꼴 120%·310px에서 두 줄이 되면 글자가 버튼 가장자리에 붙어 위아래 여백을 준다 */}
            <Button asChild size="lg" className="w-full py-2">
              <a
                href={GOOGLE_LOGIN_PATH}
                onClick={() => {
                  // 로딩은 화면의 시작 버튼이 보여 준다(스펙 30 AC-1.2) → 창은 닫고 떠난다
                  setOpen(false)
                  onStart?.()
                }}
              >
                {startLabel}
              </a>
            </Button>
            {/* Radix는 첫 포커스를 Cancel에 둔다 — Enter를 이어 눌러도 곧장 Google로 가지 않는다(스펙 30 "정한 것" 2) */}
            <AlertDialog.Cancel asChild>
              <Button variant="outline" size="lg" className="w-full">
                닫기
              </Button>
            </AlertDialog.Cancel>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

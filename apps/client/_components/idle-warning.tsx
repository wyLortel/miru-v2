'use client'

import { Clock } from 'lucide-react'
import { AlertDialog } from 'radix-ui'

import { Button } from '@/components/ui/button'
import { formatRemaining } from '@/lib/idle'

// OV-01 자동 로그아웃 경고 — docs/spec/09-idle-logout.md AC-2.1~2.5, 시안 docs/design/app/app.js ov01(),
// 캡처 08-05. 창 뒤는 흐리게 가린다(SC-DC3 — 경고 2분 동안 자리를 뜬 학생의 글이 보이지 않게).
// 흐림을 못 쓰는 브라우저는 뒤를 흰색으로 덮는다(반투명 회색만으로는 글이 읽힌다).
// 키·클릭·터치로 닫는 것은 AuthGate의 활동 감지가 맡는다. 여기서는 [계속하기]와 Esc만 받는다.
export function IdleWarningView({
  open,
  remainingMs,
  onContinue,
}: {
  open: boolean
  remainingMs: number
  onContinue: () => void
}) {
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onContinue()
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay
          data-testid="idle-scrim"
          className="fixed inset-0 z-100 bg-(--c-gray-100)/55 backdrop-blur-lg supports-[not(backdrop-filter:blur(0))]:bg-background"
        />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-100 max-h-[calc(100vh-var(--sp-8))] w-[calc(100%-var(--sp-8))] max-w-110 -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-xl bg-background p-6 text-fg shadow-modal">
          <div
            aria-hidden="true"
            className="mb-3.5 grid size-13 place-items-center rounded-banner bg-(--c-gray-100) text-fg-3"
          >
            <Clock className="size-6" />
          </div>
          <AlertDialog.Title className="mb-2 text-fs-20 font-bold">
            2분 뒤 자동으로 로그아웃돼요
          </AlertDialog.Title>
          <AlertDialog.Description className="text-fs-15 text-fg-3">
            13분 동안 활동이 없어서 화면의 글을 흐리게 가렸어요. 계속 쓰려면 아래 버튼을 눌러
            주세요.
          </AlertDialog.Description>
          {/* 남은 시간은 글자로(움직임 줄이기에도 보임, SC-DC3). 1초마다 바뀌어 읽어 주지 않는다(aria-live 없음) */}
          <p className="mt-3.5 text-fs-15">
            남은 시간 <b className="tabular-nums">{formatRemaining(remainingMs)}</b>
          </p>
          <div className="mt-6 flex">
            <AlertDialog.Cancel asChild>
              <Button size="lg" className="w-full" onClick={onContinue}>
                계속하기
              </Button>
            </AlertDialog.Cancel>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

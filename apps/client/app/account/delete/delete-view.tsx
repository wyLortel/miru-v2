import { ChevronLeft, CircleAlert, Trash2, TriangleAlert } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef } from 'react'

import { Page } from '@/_components/app-shell'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { canWithdraw, WITHDRAW_WORD } from '@/lib/account'
import { ACCOUNT_HREF } from '@/lib/nav'

// SC-14 탈퇴 확인 그리기 부품 — docs/spec/12-account-screens.md, 시안 docs/design/app/sc14.html.
// 약속 화면: 손그림 없음(키트 4-1). 빨강은 [탈퇴하고 모두 지우기] 하나뿐(09 화면 규칙 3). 문구는 시안 그대로, 감시 기록의 예외만 다르다(AC-12.7, 스펙 12 "정한 것" 5).

// 지우는 것(시안 sc14). 서버는 학생 번호가 있는 모든 표를 지운다(스펙 10 AC-10.1)
const ERASED = [
  '모든 문항의 내 답변',
  '칸에 담긴 말, 이어 하던 대화',
  '면접 연습 대화, 모티베이션 그래프(점·장면·공통점), AI 이용 동의 기록',
  '로그인 기록과 계정',
] as const

export function DeleteView({
  text,
  onText,
  busy,
  error,
  onWithdraw,
}: {
  text: string
  onText: (text: string) => void
  // 보내는 중: 다시 눌러도 아무 일도 하지 않는다(AC-12.9)
  busy: boolean
  error: string | null
  onWithdraw: () => void
}) {
  // "탈퇴"를 쓰기 전·보내는 중에는 꺼짐. aria-disabled라 포커스는 남고 눌러도 onClick이 돌지 않는다(AC-12.8)
  const off = busy || !canWithdraw(text)

  // 휴대폰: 버튼이 아래에 붙어 있어 오류 띠가 그 뒤에 가려질 수 있다 → 띠가 생기면 화면 가운데로(AC-12.12, #116 화면 평가 [2])
  const errorRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'center' })
  }, [error])

  return (
    <Page width="narrow">
      <Link
        href={ACCOUNT_HREF}
        className="mb-5 inline-flex min-h-11 items-center gap-1 text-fs-14 font-semibold text-fg-2 hover:text-fg max-md:mb-3"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />내 계정으로
      </Link>

      <section
        aria-labelledby="withdraw-title"
        className="mx-auto max-w-150 rounded-card border border-line bg-background p-6 shadow-card max-md:p-4"
      >
        <div
          aria-hidden="true"
          className="mb-3 grid size-13 place-items-center rounded-banner bg-(--c-gray-100) text-fg-3"
        >
          <Trash2 className="size-6" />
        </div>
        <h1 id="withdraw-title" className="text-fs-24 font-bold text-fg">
          탈퇴하면 모두 지워요
        </h1>
        <p className="mt-1.5 text-fg-3">지우는 것</p>
        <ul className="mt-2 list-disc pl-5 leading-[1.8] text-fg-2">
          {ERASED.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>

        {/* 세 시계(BR-515): MIRU 바로 / 복구용 DB 기록 7일(유료 30일) / AI 회사 감시 기록 보통 최대 30일(예외 있음) */}
        <Alert variant="warn" role={undefined} className="mt-4">
          <TriangleAlert aria-hidden="true" />
          <div>
            <b className="block font-bold">되돌릴 수 없어요.</b>
            MIRU에서는 바로 지워요. 지운 글도 복구용 DB 기록에 7일(유료 요금제면 30일), AI에 보낸
            글은 AI 회사의 감시 기록에 보낸 때부터 보통 최대 30일 남을 수 있어요. 법이나 안전 때문에
            더 오래 남는 예외가 있어요.
          </div>
        </Alert>

        <div className="mt-4.5">
          <label
            htmlFor="withdraw-confirm"
            className="mb-1.5 block text-fs-14 font-semibold text-fg-2"
          >
            확인하려면 <b className="text-fg">{WITHDRAW_WORD}</b>라고 써 주세요
          </label>
          <Input
            id="withdraw-confirm"
            value={text}
            onChange={(e) => onText(e.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
          />
        </div>

        {error && (
          <Alert ref={errorRef} variant="error" className="mt-4">
            <CircleAlert aria-hidden="true" />
            <div>{error}</div>
          </Alert>
        )}

        {/* 휴대폰: 화면 아래에 붙고 [취소]가 맨 아래(엄지 쪽, 09 SC-14 📱) — DOM은 [취소, 탈퇴], 위아래를 뒤집는다 */}
        <div className="mt-5 flex flex-wrap justify-end gap-2 max-md:sticky max-md:bottom-0 max-md:-mx-4 max-md:flex-col-reverse max-md:border-t max-md:border-line max-md:bg-background max-md:px-4 max-md:pt-2.5 max-md:pb-[calc(var(--sp-2)+env(safe-area-inset-bottom))] max-md:[&>*]:w-full">
          <Button asChild variant="outline" size="lg">
            <Link href={ACCOUNT_HREF}>취소</Link>
          </Button>
          <Button variant="destructive" size="lg" aria-disabled={off} onClick={onWithdraw}>
            탈퇴하고 모두 지우기
          </Button>
        </div>
      </section>
    </Page>
  )
}

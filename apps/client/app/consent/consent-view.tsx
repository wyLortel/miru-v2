import { CircleAlert, Cloud, Info, Server } from 'lucide-react'
import Link from 'next/link'
import { Fragment, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { AI_TRANSFER, CHANGED_LINES } from '@/lib/ai-transfer'
import type { ConsentForm } from '@/lib/consent'
import { ACCOUNT_DELETE_HREF, ACCOUNT_HREF } from '@/lib/nav'

// SC-03 가입 동의 그리기 부품 — docs/spec/06-consent-screen.md, 시안 docs/design/app/sc03.html.
// 약속 화면이라 손그림 없음(키트 4-1, AC-1.6). 동의서 본문 문구는 시안 그대로, 스펙 06 "정한 것" 9의 글만 다르다(AC-1.5).
// AI로 가는 글은 lib/ai-transfer.ts 한 곳에서 온다(처리방침과 같은 글, AC-1.8).
// 본문을 바꾸면 lib/consent.ts와 서버의 CONSENT_VERSION을 함께 올린다(모두 다시 동의, D-074-6).

export const WITHDRAW_HREF = ACCOUNT_DELETE_HREF // SC-14(#116). 스펙 06 "정한 것" 2

function H2({ children }: { children: ReactNode }) {
  return <h2 className="mt-6 mb-2 text-fs-16 font-bold text-fg">{children}</h2>
}

// 앞 판과 달라진 글 앞에만 글자로 "바뀜"을 붙인다(AC-1.7, 색만으로 알리지 않는다).
// 글 앞에 둔다: 뒤에 붙이면 "내 답변 바뀜"으로 읽히고, 좁은 화면에서 표시만 다음 줄로 떨어진다
function ChangedMark({ line }: { line: string }) {
  if (!CHANGED_LINES.includes(line)) return null
  return (
    <>
      <span className="inline-block rounded-full border border-primary-100 bg-info-bg px-1.5 text-fs-12 leading-normal font-semibold text-primary-800">
        바뀜
      </span>{' '}
    </>
  )
}

// markChanged: 새 판 모양에서만 켠다
function List({ items, markChanged = false }: { items: readonly string[]; markChanged?: boolean }) {
  return (
    <ul className="m-0 list-disc pl-4.5 text-fs-14 leading-[1.7] text-fg-2">
      {items.map((t) => (
        <li key={t}>
          {markChanged && <ChangedMark line={t} />}
          {t}
        </li>
      ))}
    </ul>
  )
}

function RouteBox({
  icon,
  title,
  children,
  optional = false,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
  optional?: boolean
}) {
  return (
    <div
      className={
        optional
          ? 'rounded-banner border border-dashed border-primary-600 bg-primary-50 p-3.5'
          : 'rounded-banner border border-line bg-background p-3.5'
      }
    >
      <h3 className="mb-1 flex items-center gap-1.5 text-fs-14 font-bold text-fg">
        {icon}
        {title}
      </h3>
      <p className="text-fs-14 text-fg-2">{children}</p>
    </div>
  )
}

// D-055-2(도움 안내 미리 알림)·D-074(철회 = 탈퇴)
const KNOW = [
  AI_TRANSFER.retention,
  '본문에 직접 쓴 이름은 다 찾아 빼지 못해요.',
  '힘든 이야기가 나오면 도움받을 곳을 알려 드려요.',
  AI_TRANSFER.withdrawal,
  AI_TRANSFER.askAgain,
] as const

// 스펙 06 "정한 것" 1 — 새 판 학생은 이미 계정이 있어 "계정도 만들지 않아요"를 빼다(시안과 일부러 다름)
const REFUSE_LINE = {
  signup: '동의하지 않으면 MIRU를 쓸 수 없어요. 계정도 만들지 않아요.',
  renew: '동의하지 않으면 MIRU를 쓸 수 없어요.',
} as const

// view: 내 계정의 [무엇을 보내는지 보기](시안 sc03 `view`, 스펙 12 AC-12.4·12.5) — 같은 본문, 돌아가기 버튼 하나, 서버 요청 없음
export function ConsentView({
  mode,
  busy = false,
  error = null,
  onAgree,
  onLeave,
}: {
  mode: ConsentForm['mode'] | 'view'
  // 보내는 중: 모든 버튼이 눌러도 아무 일도 하지 않는다(AC-2.5)
  busy?: boolean
  error?: string | null
  onAgree?: () => void
  onLeave?: () => void
}) {
  const renew = mode === 'renew'
  const view = mode === 'view'
  return (
    <div className="mx-auto max-w-180">
      {renew && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2.5 rounded-banner border border-primary-100 bg-info-bg px-3.5 py-3 text-fs-14 leading-[1.55] text-primary-800"
        >
          <Info aria-hidden="true" className="mt-0.5 size-4 flex-none" />
          <div className="min-w-0 flex-1">
            <b className="block font-bold">동의 내용이 바뀌었어요.</b>
            달라진 곳을 읽고 다시 동의해 주세요. 그동안 쓴 글은 그대로 있어요.
          </div>
        </div>
      )}

      <section
        aria-labelledby="consent-title"
        className="rounded-card border border-line bg-background p-6 shadow-card max-md:p-4"
      >
        <p className="mb-1.5 text-fs-13 text-fg-mute">
          {view ? '지금 동의한 내용이에요' : '시작하기 전에 한 번만 읽어 주세요'}
        </p>
        <h1 id="consent-title" className="text-fs-24 font-bold text-fg">
          MIRU는 교수님(AI)과 이야기하는 서비스예요
        </h1>
        {/* D-055-5: AI임을 화면에서 한 번 밝힌다 */}
        <p className="mt-1.5 text-fg-3">
          {AI_TRANSFER.purpose.map((sentence) => (
            <Fragment key={sentence}>
              {renew && <ChangedMark line={sentence} />}
              {sentence}{' '}
            </Fragment>
          ))}
          그래서 MIRU를 쓰려면 AI 이용에 동의해야 해요.
        </p>

        <H2>글이 지나가는 곳</H2>
        {/* 늘 지나가는 곳 ↔ 동의할 때만 가는 곳을 둘로 나눠 밝힌다(09 SC-03 요소) */}
        <div className="mt-4 grid grid-cols-2 gap-3 max-md:grid-cols-1">
          <RouteBox
            icon={<Server aria-hidden="true" className="size-4" />}
            title="MIRU를 돌리는 곳"
          >
            MIRU 서버(Cloudflare)·화면 서버(Vercel). 서비스를 돌리려고 지나가요. 저장은 잠가서만
            해요.
          </RouteBox>
          <RouteBox
            optional
            icon={<Cloud aria-hidden="true" className="size-4" />}
            title="교수님(AI)이 있는 곳"
          >
            {`AI 회사(${AI_TRANSFER.receiver}, ${AI_TRANSFER.country})`}. 아래 &quot;보내는
            것&quot;만 보내요.
          </RouteBox>
        </div>

        <div className="mt-1 grid grid-cols-2 gap-3 max-md:grid-cols-1">
          <div>
            <H2>보내는 것</H2>
            <List items={AI_TRANSFER.sent} markChanged={renew} />
          </div>
          <div>
            <H2>보내지 않는 것</H2>
            <List items={AI_TRANSFER.notSent} markChanged={renew} />
          </div>
        </div>
        <p className="mt-2 text-fs-14 text-fg-3">
          대화가 길어져도 AI가 읽는 양은 늘지 않아요. 앞에서 한 말은 칸에 담겨 있어요.
        </p>

        <H2>MIRU를 만드는 사람</H2>
        {/* D-048-3 확정 문장. 11 3-11 운영 절차 ㉠~㉣과 1:1 — 문장만 고치지 않는다 */}
        <p className="mt-3 rounded-banner bg-muted px-4 py-3.5 text-fs-15 text-fg-2">
          MIRU를 만드는 사람은 지금 같은 학과 학생 우영 1명이에요. 고장을 고치려고 글을 여는 열쇠를
          갖고 있어서, 기술적으로는 글을 열 수 있어요. 하지만 글을 열어 보는 도구를 만들지 않았고,
          열어 보지 않아요. 만드는 사람이 보는 것은 &apos;언제, 어느 문항에서, 몇 문장, 대화가 어떤
          상태인지&apos; 같은 번호와 시각뿐이에요. 글에 문제가 생기면 여러분 화면에서 함께 봐요.
        </p>

        <H2>알아 둘 것</H2>
        <List items={KNOW} markChanged={renew} />

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-banner border border-danger-bg bg-danger-bg px-3.5 py-3 text-fs-14 leading-[1.55] text-danger-ink"
          >
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 flex-none" />
            <div className="min-w-0 flex-1">{error}</div>
          </div>
        )}

        {mode !== 'view' && <p className="mt-6 text-fs-14 text-fg-3">{REFUSE_LINE[mode]}</p>}

        {/* 모바일: 위아래로 쌓아 화면 아래에 붙는다(AC-5.1). 순서는 시안 app.css(column-reverse)대로 주 버튼이 맨 위 —
            09 SC-03 📱의 "주 버튼이 아래"보다 시안·캡처를 따른다(스펙 06 정한 것 6) */}
        <div className="mt-3 flex flex-wrap justify-end gap-2.5 max-md:sticky max-md:bottom-0 max-md:-mx-4 max-md:flex-col-reverse max-md:border-t max-md:border-line max-md:bg-background max-md:px-4 max-md:pt-2.5 max-md:pb-[calc(var(--sp-2)+env(safe-area-inset-bottom))] max-md:[&>*]:w-full">
          {view ? (
            <Button asChild variant="outline" size="lg">
              <Link href={ACCOUNT_HREF}>내 계정으로 돌아가기</Link>
            </Button>
          ) : renew ? (
            <>
              <Button
                asChild
                variant="ghost"
                size="lg"
                className="font-medium text-fg-2"
                aria-disabled={busy || undefined}
              >
                <Link href={WITHDRAW_HREF} onClick={busy ? (e) => e.preventDefault() : undefined}>
                  탈퇴하기
                </Link>
              </Button>
              <Button variant="outline" size="lg" aria-disabled={busy} onClick={onLeave}>
                로그아웃
              </Button>
              <Button size="lg" aria-disabled={busy} onClick={onAgree}>
                동의하고 계속하기
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" size="lg" aria-disabled={busy} onClick={onLeave}>
                동의하지 않고 나가기
              </Button>
              <Button size="lg" aria-disabled={busy} onClick={onAgree}>
                동의하고 시작하기
              </Button>
            </>
          )}
        </div>
      </section>
    </div>
  )
}

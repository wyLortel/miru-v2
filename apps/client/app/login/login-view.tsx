'use client'

import { CircleAlert, Lock } from 'lucide-react'
import { useRef } from 'react'

import { GoogleMark } from '@/_components/google-mark'
import { HandUnderline } from '@/_components/hand-underline'
import { Solo } from '@/_components/solo'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { GOOGLE_LOGIN_PATH, loginNotice, startLabel } from '@/lib/login'

import { NotInvitedDialog } from './not-invited-dialog'

// SC-01 로그인 그리기 부품 — docs/spec/08-login-logout-screens.md, 시안 docs/design/app/sc01.html.
// 모음·설정 화면: 갈림길 그림 + 손글씨 제목, "자기분석"에만 겹밑줄(D-068, 키트 4-1).
export function LoginView({
  code,
  busy,
  onStart,
}: {
  // 서버가 보낸 ?error= 값(없으면 null)
  code: string | null
  // 누른 뒤 Google로 가는 중(AC-2.5)
  busy: boolean
  // 없으면 누를 때 할 일 없음(빌드 때 미리 그리는 기본 모양)
  onStart?: () => void
}) {
  const notice = loginNotice(code)
  const label = startLabel(code)
  // 시작 버튼은 로딩 때 링크에서 버튼으로 바뀐다 → 지금 그려진 쪽을 가리킨다
  const startRef = useRef<HTMLElement>(null)
  const setStart = (el: HTMLElement | null) => {
    startRef.current = el
  }

  return (
    <Solo>
      {/* 장식 그림(alt 비움). 흰 바탕에 섞이게 곱하기(시안 hand.css .il) */}
      {/* eslint-disable-next-line @next/next/no-img-element -- 정적 내보내기(D-070)라 next/image 최적화를 못 쓴다 */}
      <img
        src="/img/il-crossroads.png"
        width={600}
        height={400}
        alt=""
        decoding="async"
        className="mx-auto mb-2 block h-auto w-[min(18.75rem,78%)] mix-blend-multiply select-none"
      />
      <h1 className="mt-2 mb-2 hw-title text-fg">
        MIRU와 <HandUnderline>자기분석</HandUnderline> 시작하기
      </h1>
      <p className="text-fg-3">
        교수님(AI)이 하나씩 물어보면, 대답한 내 말이 그대로 면접 답변이 돼요.
      </p>

      <div className="mt-6 flex flex-col items-stretch gap-2">
        {busy ? (
          // 누른 뒤에는 링크 대신 잠긴 버튼 — 두 번 눌러 로그인 시도가 겹치지 않게(AC-2.5)
          <>
            <Button
              ref={setStart}
              size="lg"
              className="w-full"
              aria-disabled="true"
              aria-busy="true"
            >
              <span
                aria-hidden="true"
                className="size-4.5 animate-spin rounded-full border-2 border-disabled-fg/40 border-t-disabled-fg"
              />
              {label}
            </Button>
            <p role="status" className="text-fs-13 text-fg-mute">
              Google로 이동하고 있어요…
            </p>
          </>
        ) : (
          <Button asChild size="lg" className="w-full gap-2.5">
            <a ref={setStart} href={GOOGLE_LOGIN_PATH} onClick={onStart}>
              <GoogleMark />
              {label}
            </a>
          </Button>
        )}
      </div>

      {notice?.tone === 'error' && (
        <Alert variant="error" className="mt-5">
          <CircleAlert aria-hidden="true" />
          <div>{notice.body}</div>
        </Alert>
      )}
      {/* 노란 안내(테스트 참여자 아님)는 띠가 아니라 창이다(스펙 30) */}
      {notice?.tone === 'warn' && (
        <NotInvitedDialog
          title={notice.title}
          body={notice.body}
          startLabel={label}
          onStart={onStart}
          returnFocusTo={startRef}
        />
      )}

      {/* D-015 공용 PC 안내 — 늘 보인다(AC-1.2). 경고가 아니라 안내라 role 없음 */}
      <Alert variant="neutral" role={undefined} className="mt-5">
        <Lock aria-hidden="true" />
        {/* 시안의 둘째 줄 "비밀번호는 만들지 않아요…"는 뺐다(스펙 08 "정한 것" 5, 우영) */}
        <div>학교 PC라면 게스트 창에서 열어 주세요.</div>
      </Alert>
    </Solo>
  )
}

import { TriangleAlert, Lock } from 'lucide-react'

import { GoogleMark } from '@/_components/google-mark'
import { Solo } from '@/_components/solo'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { GOOGLE_LOGOUT_URL, loggedOutCopy } from '@/lib/logged-out'
import { GOOGLE_LOGIN_PATH } from '@/lib/login'
import { startIdleClockNow } from '@/lib/idle'

// SC-02 로그아웃 완료 그리기 부품 — docs/spec/08-login-logout-screens.md, 시안 docs/design/app/sc02.html.
// 약속 화면: 손그림 없음(키트 4-1). "가렸다"고만 말한다 — 복사해 둔 글까지 지웠다고 하지 않는다(09 SC-02).
export function LoggedOutView({ state }: { state: string | null }) {
  const copy = loggedOutCopy(state)

  return (
    <Solo>
      <div
        aria-hidden="true"
        className="mx-auto grid size-13 place-items-center rounded-banner bg-primary-50 text-primary-600"
      >
        <Lock className="size-6" />
      </div>
      <h1 className="mt-4 mb-2 text-fs-24 font-bold text-fg">{copy.title}</h1>
      <p className="text-fg-3">
        {copy.lines.map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </p>

      {/* D-015 공용 PC — MIRU에서 나가도 Google 로그인은 남는다. 휴대폰은 짧게(09 SC-02 📱) */}
      <Alert variant="warn" role={undefined} className="mt-5">
        <TriangleAlert aria-hidden="true" />
        <div>
          <span className="max-md:hidden">
            <b className="block font-bold">
              공용 PC라면 Google에서도 로그아웃하고 게스트 창을 닫아 주세요.
            </b>
            MIRU에서 나가도 Google 로그인은 브라우저에 남아 있어요.
          </span>
          <b className="hidden font-bold max-md:block">
            공용 기기라면 Google에서도 로그아웃해 주세요.
          </b>
        </div>
      </Alert>

      <div className="mt-6 flex flex-col items-stretch gap-2">
        {copy.relogin && (
          <Button asChild size="lg" className="w-full gap-2.5">
            {/* 시계를 새로 건다 — 안 걸면 로그인 직후 `/`에서 곧장 자동 로그아웃된다(스펙 09 AC-1.4) */}
            <a href={GOOGLE_LOGIN_PATH} onClick={startIdleClockNow}>
              <GoogleMark />
              Google로 다시 로그인
            </a>
          </Button>
        )}
        {/* 바깥 사이트라 새 창. MIRU는 Google에 아무것도 보내지 않는다(그냥 여는 링크) */}
        <Button asChild variant="outline" size="lg" className="w-full">
          <a href={GOOGLE_LOGOUT_URL} target="_blank" rel="noopener noreferrer">
            Google에서 로그아웃
          </a>
        </Button>
      </div>
    </Solo>
  )
}

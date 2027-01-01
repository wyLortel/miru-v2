import { LogOut } from 'lucide-react'
import Link from 'next/link'

import { Page } from '@/_components/app-shell'
import { Button } from '@/components/ui/button'
import { ACCOUNT_CONSENT_HREF, ACCOUNT_DELETE_HREF } from '@/lib/nav'

// SC-13 내 계정 그리기 부품 — docs/spec/12-account-screens.md, 시안 docs/design/app/sc13.html.
// 모음·설정 화면: 손글씨 제목만(D-068). 동의 스위치·기기 목록은 없다(D-074, D-045-6 — AC-12.2).
// 동의한 날·판도 쓰지 않는다 — 옛 판이면 SC-03으로 먼저 가서 여기 오는 학생은 늘 지금 판(스펙 12 정한 것 1).
export function AccountView({ onLogoutAll }: { onLogoutAll: () => void }) {
  return (
    <Page width="narrow">
      <h1 className="mb-5 hw-title text-fg">내 계정</h1>

      <section
        aria-labelledby="account-settings"
        className="rounded-card border border-line bg-background px-6 py-2 shadow-card max-md:px-4"
      >
        <h2 id="account-settings" className="sr-only">
          설정
        </h2>
        <ul className="m-0 list-none p-0">
          <li className="flex items-center gap-4 border-b border-line py-4.5">
            <div className="min-w-0 flex-1">
              <b className="block text-fs-15 font-bold text-fg">AI 이용 동의</b>
              <span className="mt-0.5 block text-fs-14 text-fg-3">
                가입할 때 동의했어요. 교수님(AI)이 내 말에 맞춰 물어봐요.
              </span>
              <span className="mt-0.5 block text-fs-14 text-fg-3">
                그만 쓰고 싶으면 아래 &quot;탈퇴와 전체 삭제&quot;를 눌러 주세요.
              </span>
              {/* 글자 링크도 누르는 칸은 44px(design-system 3절) */}
              <Link
                href={ACCOUNT_CONSENT_HREF}
                className="inline-flex min-h-11 items-center text-fs-14 text-primary-700 underline underline-offset-2"
              >
                무엇을 보내는지 보기
              </Link>
            </div>
          </li>
          <li className="flex items-center gap-4 py-4.5 max-md:flex-col max-md:items-stretch">
            <div className="min-w-0 flex-1">
              <b className="block text-fs-15 font-bold text-fg">모든 기기에서 로그아웃</b>
              <span className="mt-0.5 block text-fs-14 text-fg-3">
                학교 PC 등 다른 곳에 로그인이 남았을까 걱정되면 눌러 주세요. 이 기기도 로그아웃돼요.
              </span>
            </div>
            {/* PC 기본 40px → 누르는 칸 44px(design-system 3절, harness:screen) */}
            <Button variant="outline" className="min-h-11" onClick={onLogoutAll}>
              <LogOut aria-hidden="true" />
              모든 기기에서 로그아웃
            </Button>
          </li>
        </ul>
      </section>

      {/* 아래 멀리(09 SC-13). 빨강은 SC-14의 버튼 하나뿐이라 여기는 회색 글자 버튼(09 화면 규칙 3) */}
      <div className="mt-10 text-center">
        <Button asChild variant="ghost" className="min-h-11 font-semibold text-fg-2">
          <Link href={ACCOUNT_DELETE_HREF}>탈퇴와 전체 삭제</Link>
        </Button>
      </div>
    </Page>
  )
}

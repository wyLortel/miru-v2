'use client'

import { LogOut, Menu, UserRound } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Dialog } from 'radix-ui'
import { useRef, useState, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import type { Viewer } from '@/lib/public-view'
import { ACCOUNT_HREF, activeNav, FOOTER_LINKS, NAV } from '@/lib/nav'

import { useAuth } from './auth-gate'

// 공통 껍데기 — docs/spec/01-app-shell.md, 시안 docs/design/app/app.js(header·footer)·app.css(헤더·본문 틀).
// 로그인한 껍데기는 AuthGate 안에서만 쓴다([로그아웃]이 useAuth의 "가리기 먼저" 로그아웃을 부른다, 공용 PC).

const hdBtn =
  'inline-flex min-h-10 items-center gap-1.5 rounded-md px-3 text-fs-14 font-semibold whitespace-nowrap text-fg-2 hover:bg-muted hover:text-fg max-md:min-h-11 max-md:px-2.5'

function Logo({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="flex flex-none items-center gap-2 text-fs-20 font-extrabold tracking-tight text-fg max-md:min-h-11 max-md:min-w-11 max-md:text-fs-18"
    >
      <span
        aria-hidden="true"
        className="grid size-5.5 place-items-center rounded-sm bg-primary-600 text-fs-12 font-extrabold text-primary-foreground max-xs:hidden"
      >
        M
      </span>
      MIRU
    </Link>
  )
}

function HeaderFrame({ children }: { children: ReactNode }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-background">
      {/* AC-1.5: PC 64 · 768 미만 56 */}
      <div className="mx-auto flex h-(--hd-h) max-w-310 items-center gap-8 px-6 max-md:h-(--hd-h-m) max-md:gap-1 max-md:pr-2 max-md:pl-3.5">
        {children}
      </div>
    </header>
  )
}

// AC-1.4: 로그인 전에는 로고만 — 메뉴·로그아웃·내 계정이 없다
export function GuestHeader() {
  return (
    <HeaderFrame>
      <Logo href="/login" label="MIRU 처음 화면" />
    </HeaderFrame>
  )
}

// 그리기만 하는 헤더. 로그아웃은 받아서 쓴다 — 실제 화면은 AppShell이 useAuth().logout을 넘기고, 스토리북은 가짜를 넘긴다.
export function AppHeaderView({ onLogout }: { onLogout: () => void }) {
  const pathname = usePathname()
  const active = activeNav(pathname)
  const logout = onLogout

  return (
    <>
      {/* AC-1.8 */}
      <a
        href="#main"
        className="absolute -top-20 left-3 z-200 rounded-md bg-primary px-3.5 py-2.5 font-bold text-primary-foreground focus:top-2.5"
      >
        본문으로 건너뛰기
      </a>
      <HeaderFrame>
        <Logo href="/" label="MIRU 질문 리스트로" />
        {/* AC-1.1·1.2 */}
        <nav aria-label="주 메뉴" className="flex h-full gap-6 max-md:hidden">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active === n.href ? 'page' : undefined}
              className="-mb-px flex items-center border-b-2 border-transparent px-0.5 text-fs-14 font-semibold text-fg-2 hover:text-fg aria-[current=page]:border-primary-600 aria-[current=page]:text-primary-700"
            >
              {n.label}
            </Link>
          ))}
        </nav>
        {/* AC-1.3 */}
        <div className="ml-auto flex items-center gap-2">
          <button type="button" className={hdBtn} onClick={logout}>
            <LogOut aria-hidden="true" className="size-4.5" />
            <span>로그아웃</span>
          </button>
          <Link
            href={ACCOUNT_HREF}
            aria-current={pathname?.replace(/\/+$/, '') === ACCOUNT_HREF ? 'page' : undefined}
            className={cn(hdBtn, 'max-md:hidden')}
          >
            <UserRound aria-hidden="true" className="size-4.5" />
            <span>내 계정</span>
          </Link>
          <MobileMenu active={active} onLogout={logout} />
        </div>
      </HeaderFrame>
    </>
  )
}

// AC-1.6·1.7: 768 미만의 메뉴 창. Radix Dialog가 포커스 가두기 · Esc · 연 버튼으로 돌아가기를 맡는다(09 4-7 2번).
// 열림을 직접 쥔다: next/link가 클릭을 먼저 가로채 Radix의 닫기가 건너뛰어지고, 같은 화면 메뉴를 누르면 창이 남았다.
// 창은 body에 따로 그려져 AuthGate의 가리기(hidden·inert)를 받지 않는다 → 로그아웃은 창을 먼저 닫고 부른다.
function MobileMenu({ active, onLogout }: { active: string | null; onLogout: () => void }) {
  const [open, setOpen] = useState(false)
  const firstLink = useRef<HTMLAnchorElement>(null)
  const close = () => setOpen(false)

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label="메뉴 열기"
          className="hidden size-11 place-items-center rounded-md text-fg-3 hover:bg-muted max-md:grid"
        >
          <Menu aria-hidden="true" className="size-5" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-(--scrim)" />
        <Dialog.Content
          aria-describedby={undefined}
          // Radix는 처음 포커스에서 링크를 건너뛰어 [로그아웃]에 둔다 → 열자마자 Enter로 로그아웃되지 않게 첫 메뉴로
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            firstLink.current?.focus()
          }}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[88vh] overflow-auto rounded-t-2xl bg-background px-4 pt-5 pb-[calc(var(--sp-5)+env(safe-area-inset-bottom))] shadow-modal"
        >
          <div
            aria-hidden="true"
            className="mx-auto -mt-1.5 mb-3 h-1 w-10 rounded-full bg-(--c-gray-300)"
          />
          <Dialog.Title className="mb-4 text-fs-20 font-bold text-fg">메뉴</Dialog.Title>
          <div className="flex flex-col gap-2">
            {NAV.map((n, i) => (
              <Button asChild variant="outline" className="w-full" key={n.href}>
                <Link
                  ref={i === 0 ? firstLink : undefined}
                  href={n.href}
                  onClick={close}
                  aria-current={active === n.href ? 'page' : undefined}
                >
                  {n.label}
                </Link>
              </Button>
            ))}
            <Button asChild variant="outline" className="w-full">
              <Link href={ACCOUNT_HREF} onClick={close}>
                내 계정
              </Link>
            </Button>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                close()
                onLogout()
              }}
            >
              <LogOut aria-hidden="true" />
              로그아웃
            </Button>
            <Dialog.Close asChild>
              <Button variant="ghost" className="w-full">
                닫기
              </Button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// AC-2.1·2.2
export function AppFooter({ flush = false, focus = false }: { flush?: boolean; focus?: boolean }) {
  return (
    <footer
      className={cn(
        'border-t border-line bg-background px-4 pt-6 pb-8 text-center text-fs-13 text-fg-3 max-md:pb-[calc(var(--sp-8)+env(safe-area-inset-bottom))]',
        // flush: 마지막 칠판 띠에 바로 붙는다(SC-15, 시안 .lp-body .app-ft)
        !flush && 'mt-10 max-md:mt-8',
        // focus: 대화 화면은 휴대폰에서 입력창이 맨 아래에 온다(SC-06, 시안 body.is-talk .app-ft)
        focus && 'max-md:hidden',
      )}
    >
      <nav
        aria-label="아래 메뉴"
        className="mb-1.5 flex flex-wrap justify-center gap-6 max-md:gap-4"
      >
        {FOOTER_LINKS.map((l) => (
          <Link
            key={l.label}
            href={l.href}
            className="text-fg-3 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
          >
            {l.label}
          </Link>
        ))}
      </nav>
      <small className="text-fs-12 text-fg-mute">© 2026 MIRU</small>
    </footer>
  )
}

// AC-3.1: 넓은 쪽 1080(--content-wide), 좁은 쪽 830 + 좌우 여백 24×2(--content, app.css .page.narrow)
export function Page({
  children,
  width = 'wide',
  className,
}: {
  children: ReactNode
  width?: 'wide' | 'narrow'
  className?: string
}) {
  return (
    <div
      className={cn(
        'mx-auto w-full px-6 pt-6 pb-12 max-md:px-4 max-md:pt-4 max-md:pb-10',
        width === 'wide' ? 'max-w-(--content-wide)' : 'max-w-[calc(var(--content)+var(--sp-12))]',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function AppShellView({
  children,
  onLogout,
  focus,
}: {
  children: ReactNode
  onLogout: () => void
  focus?: boolean
}) {
  return (
    <>
      <AppHeaderView onLogout={onLogout} />
      <main id="main" className="flex-[1_0_auto]">
        {children}
      </main>
      <AppFooter focus={focus} />
    </>
  )
}

// 로그인한 화면의 껍데기. AuthGate 안에서 쓴다([로그아웃] = 가리기 먼저 로그아웃, 공용 PC).
export function AppShell({ children, focus }: { children: ReactNode; focus?: boolean }) {
  const { logout } = useAuth()
  return (
    <AppShellView onLogout={logout} focus={focus}>
      {children}
    </AppShellView>
  )
}

// 로그인 전 화면의 껍데기(로그인·약관·안내)
export function GuestShell({ children }: { children: ReactNode }) {
  return (
    <>
      <GuestHeader />
      <main id="main" className="flex-[1_0_auto]">
        {children}
      </main>
      <AppFooter />
    </>
  )
}

// 로그인 전에도 여는 화면의 껍데기(SC-15, 스펙 15 AC-15.3·15.4). PublicGate 안에서 쓴다.
// 헤더만 바꾼다 — 껍데기를 통째로 바꾸면 본문이 새로 만들어져 펼친 질문과 읽던 자리를 잃는다
export function PublicShell({
  children,
  viewer,
  onLogout,
}: {
  children: ReactNode
  viewer: Viewer
  onLogout: () => void
}) {
  return (
    <>
      {viewer === 'member' ? <AppHeaderView onLogout={onLogout} /> : <GuestHeader />}
      <main id="main" className="flex-[1_0_auto]">
        {children}
      </main>
      <AppFooter flush />
    </>
  )
}

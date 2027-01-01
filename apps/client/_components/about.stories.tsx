import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getRouter } from '@storybook/nextjs-vite/navigation.mock'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import { AboutScreen } from '@/app/about/about-screen'
import { AboutView } from '@/app/about/about-view'
import { IDLE_KEY } from '@/lib/idle'

import preview from '../.storybook/preview'

import { PublicShell } from './app-shell'

// SC-15 — docs/spec/15-about-ask.md. 위쪽은 그리기 부품, 아래쪽(Wired…)은 가짜 서버로 PublicGate 배선까지 본다.

const meta = preview.meta({
  title: 'Screens/SC-15 자기분석이란?',
  component: AboutView,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/about' } },
  },
  args: { viewer: 'member' },
  render: (args) => (
    <PublicShell viewer={args.viewer} onLogout={fn()}>
      <AboutView {...args} />
    </PublicShell>
  ),
})

export const Member = meta.story({
  name: '[AC-15.3] 로그인했으면 메뉴 헤더와 질문 리스트로 가는 시작 버튼을 보인다',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('navigation', { name: '주 메뉴' })).toBeInTheDocument()
    await expect(c.getByRole('button', { name: '로그아웃' })).toBeInTheDocument()
    const starts = c.getAllByRole('link', { name: '첫 질문 시작하기' })
    await expect(starts.map((a) => a.getAttribute('href'))).toEqual(['/', '/'])
    await expect(c.getByRole('link', { name: '로드맵에서 추천 길 보기' })).toHaveAttribute(
      'href',
      '/roadmap',
    )
  },
})

export const Guest = meta.story({
  name: '[AC-15.2] 로그인 전이면 시작 버튼이 로그인으로 가고 로드맵 링크가 없다',
  args: { viewer: 'guest' },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const starts = c.getAllByRole('link', { name: '로그인하고 시작하기' })
    await expect(starts.map((a) => a.getAttribute('href'))).toEqual(['/login', '/login'])
    await expect(c.queryByRole('link', { name: '로드맵에서 추천 길 보기' })).toBeNull()
    await expect(c.queryByRole('button', { name: '로그아웃' })).toBeNull()
  },
})

export const Unknown = meta.story({
  name: '[AC-15.4] 로그인을 아직 모르면 글은 그대로이고 헤더는 로고만이다',
  args: { viewer: 'unknown' },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(c.queryByRole('navigation', { name: '주 메뉴' })).toBeNull()
    await expect(c.getAllByRole('link', { name: '첫 질문 시작하기' })[0]).toHaveAttribute(
      'href',
      '/',
    )
  },
})

export const Outline = meta.story({
  name: '[AC-15.8] 제목은 하나이고 목차 여덟 개가 시안 순서의 구역을 가리킨다',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    const ids = within(c.getByRole('navigation', { name: '이 페이지에서' }))
      .getAllByRole('link')
      .map((a) => a.getAttribute('href')!.slice(1))
    await expect(ids).toEqual(['why', 'what', 'how', 'tips', 'talk', 'words', 'not', 'faq'])
    // 목차 순서 = 화면 순서
    const sections = [...canvasElement.querySelectorAll('section.lp-sec')].map((s) => s.id)
    await expect(sections).toEqual(ids)
  },
})

export const DrawOnce = meta.story({
  name: '[AC-15.9] 손그림은 화면에 들어올 때 그려진다 — 아직 안 들어온 것은 기다린다',
  play: async ({ canvasElement }) => {
    const root = canvasElement.querySelector('.lp')!
    const marks = [...canvasElement.querySelectorAll('.lp-draw')]
    await expect(root).toHaveClass('lp-anim')
    await waitFor(() => expect(marks[0]).toHaveClass('is-in'))
    await expect(marks.at(-1)).not.toHaveClass('is-in')
    marks.at(-1)!.scrollIntoView()
    await waitFor(() => expect(marks.at(-1)).toHaveClass('is-in'))
    // 다 그린 뒤에는 점선이 풀려 틈이 없어야 한다(굵기 고정 SVG는 점선 길이를 화면 크기로 재서 끝이 비었다)
    const path = marks.at(-1)!.querySelector('svg:not(.lp-star) path')!
    await waitFor(() => expect(getComputedStyle(path).strokeDasharray).toBe('none'), {
      timeout: 3000,
    })
  },
})

const realMatchMedia = globalThis.matchMedia
export const ReducedMotion = meta.story({
  name: '[AC-15.9] 움직임 줄이기면 처음부터 다 그려져 있다',
  beforeEach: () => {
    globalThis.matchMedia = ((q: string) =>
      q.includes('reduced-motion')
        ? ({ matches: true } as MediaQueryList)
        : realMatchMedia.call(globalThis, q)) as typeof matchMedia
    return () => {
      globalThis.matchMedia = realMatchMedia
    }
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.lp')).not.toHaveClass('lp-anim')
    const path = canvasElement.querySelector('#end-h .lp-draw > svg path')!
    await expect(getComputedStyle(path).strokeDashoffset).toBe('0px')
  },
})

export const HandFont = meta.story({
  name: '[AC-15.10] 손글씨는 30px 이상이고 서브셋 글꼴을 쓴다',
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ canvasElement }) => {
    const hand = [...canvasElement.querySelectorAll('.lp *')].filter((el) =>
      getComputedStyle(el).fontFamily.startsWith('"MIRU Hand"'),
    )
    await expect(hand.length).toBeGreaterThan(10)
    for (const el of hand)
      await expect(parseFloat(getComputedStyle(el).fontSize)).toBeGreaterThanOrEqual(30)
    await expect(canvasElement.innerHTML).not.toContain('fonts.googleapis.com')
  },
})

export const Art = meta.story({
  name: '[AC-15.11] 그림은 칠판 띠에 없고 대체 글은 비어 있다',
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll('.lp-board img')).toHaveLength(0)
    const art = [...canvasElement.querySelectorAll('.lp img')]
    await expect(art).toHaveLength(3)
    for (const img of art) await expect(img).toHaveAttribute('alt', '')
  },
})

// ---------- 배선 ----------
// 가드는 탭에 하나라 이야기 사이에 상태가 남는다 → 손님(로그인을 본 적 없음)이 먼저다.
const ok = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
const ME = { loggedIn: true, consent: 'current', csrfToken: 'test' }

function server(handler: (path: string) => Response) {
  const calls: string[] = []
  const real = globalThis.fetch
  const start = (lastActive: number) => () => {
    calls.length = 0
    localStorage.setItem(IDLE_KEY, String(lastActive))
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input instanceof Request ? input.url : input)
      if (!path.includes('/api/v2/')) return real(input, init)
      calls.push(path)
      return handler(path)
    }) as typeof fetch
    return () => {
      globalThis.fetch = real
      localStorage.removeItem(IDLE_KEY)
    }
  }
  return { calls, start }
}

const screen = () => (
  <QueryClientProvider client={new QueryClient()}>
    <AboutScreen />
  </QueryClientProvider>
)

const guestServer = server(() => new Response(null, { status: 401 }))
const MINUTE = 60_000

export const WiredGuest = meta.story({
  name: '[AC-15.1] 401이어도 글을 읽고, 어디로도 보내지지 않고, 시계를 건드리지 않는다 [AC-15.7] /me만 부른다',
  render: screen,
  beforeEach: () => guestServer.start(Date.now() - MINUTE)(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await c.findAllByRole('link', { name: '로그인하고 시작하기' })
    await expect(c.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(getRouter().replace).not.toHaveBeenCalled()
    // AC-15.6: 손님의 클릭은 활동으로 세지 않는다
    const before = localStorage.getItem(IDLE_KEY)
    await userEvent.click(c.getByText('시간이 얼마나 걸려요?'))
    await expect(localStorage.getItem(IDLE_KEY)).toBe(before)
    // AC-15.7
    await expect(new Set(guestServer.calls)).toEqual(new Set(['/api/v2/me']))
  },
})

// 앞 학생이 로그아웃하지 않고 떠난 자리: 세션은 살아 있고 시계는 끝났다. 첫 로그아웃 요청은 서버가 실패한다
let leftSession = true
const leftServer = server((path) => {
  if (!path.endsWith('/logout')) return leftSession ? ok(ME) : new Response(null, { status: 401 })
  const first = leftServer.calls.filter((p) => p.endsWith('/logout')).length === 1
  if (!first) leftSession = false
  return new Response(null, { status: first ? 500 : 204 })
})
export const WiredLeftSession = meta.story({
  name: '[AC-15.6] 시계가 끝난 앞 학생의 세션은 끊고, 실패하면 한 번 더 시도한다 — 앞 학생의 헤더는 보이지 않는다',
  render: screen,
  beforeEach: () => {
    leftSession = true
    return leftServer.start(Date.now() - 16 * MINUTE)()
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await waitFor(() => expect(leftSession).toBe(false), { timeout: 4000 })
    await expect(leftServer.calls.filter((p) => p.endsWith('/logout'))).toHaveLength(2)
    await expect(c.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(c.queryByRole('button', { name: '로그아웃' })).toBeNull()
    await expect(getRouter().replace).not.toHaveBeenCalled()
  },
})

const idleServer = server(() => ok(ME))
export const WiredIdleWarning = meta.story({
  name: '[AC-15.6] 로그인한 채 13분이 지나면 이 화면에서도 경고가 뜬다',
  render: screen,
  beforeEach: () => idleServer.start(Date.now() - 14 * MINUTE)(),
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    await body.findByRole('alertdialog', { name: '2분 뒤 자동으로 로그아웃돼요' })
    await userEvent.click(body.getByRole('button', { name: '계속하기' }))
    await waitFor(() => expect(body.queryByRole('alertdialog')).toBeNull())
    await expect(new Set(idleServer.calls)).toEqual(new Set(['/api/v2/me']))
  },
})

const outdatedServer = server(() => ok({ ...ME, consent: 'outdated', csrfToken: 'test-old' }))
export const WiredOutdated = meta.story({
  name: '[AC-15.3] 동의서 판이 옛것인 학생도 여기서 로그아웃할 수 있고, 동의 화면으로 보내지지 않는다',
  render: screen,
  beforeEach: () => outdatedServer.start(Date.now())(),
  play: async ({ canvasElement }) => {
    // 앞 이야기의 로그인이 남아 첫 그림에는 늘 버튼이 있다 → /me 답이 들어간 뒤를 본다
    await waitFor(() => expect(outdatedServer.calls).toContain('/api/v2/me'))
    await new Promise((r) => setTimeout(r, 100))
    await expect(
      within(canvasElement).getByRole('button', { name: '로그아웃' }),
    ).toBeInTheDocument()
    await expect(getRouter().replace).not.toHaveBeenCalled()
  },
})

// 다른 곳에서 세션이 끊긴 뒤 이 화면으로 돌아온 경우
let alive = true
const returnServer = server(() => (alive ? ok(ME) : new Response(null, { status: 401 })))
const startAlive = () => {
  alive = true
  return returnServer.start(Date.now())()
}
// 이야기를 만드는 도우미로 묶지 않는다 — Storybook이 파일을 글자로 읽어 meta.story(…)를 직접 쓴 것만 시험으로 돌린다
async function endsOnReturn(canvasElement: HTMLElement, comeBack: () => void) {
  await within(canvasElement).findByRole('button', { name: '로그아웃' })
  await waitFor(() => expect(returnServer.calls).toContain('/api/v2/me'))
  await new Promise((r) => setTimeout(r, 100))
  alive = false
  comeBack()
  await waitFor(() => expect(getRouter().replace).toHaveBeenCalledWith('/logged-out?state=expired'))
  await expect(within(canvasElement).queryByRole('button', { name: '로그아웃' })).toBeNull()
}
export const WiredTabReturn = meta.story({
  name: '[AC-15.5] 탭으로 돌아왔을 때 로그인이 끝나 있으면 SC-02로 보낸다',
  render: screen,
  beforeEach: startAlive,
  play: ({ canvasElement }) =>
    endsOnReturn(canvasElement, () => document.dispatchEvent(new Event('visibilitychange'))),
})
export const WiredBackForward = meta.story({
  name: '[AC-15.5] 뒤로 가기로 복원됐을 때 로그인이 끝나 있으면 SC-02로 보낸다',
  render: screen,
  beforeEach: startAlive,
  play: ({ canvasElement }) =>
    endsOnReturn(canvasElement, () =>
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
    ),
})

let logoutStatus = 500
const memberServer = server((path) =>
  path.endsWith('/logout') ? new Response(null, { status: logoutStatus }) : ok(ME),
)
export const WiredLogout = meta.story({
  name: '[AC-15.5] 로그아웃이 실패하면 알리고, 다시 시도해 되면 SC-02로 보낸다',
  render: screen,
  beforeEach: () => {
    logoutStatus = 500
    return memberServer.start(Date.now())()
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(await c.findByRole('button', { name: '로그아웃' }))
    await c.findByText(/로그아웃하지 못했어요/)
    await expect(c.queryByRole('heading', { level: 1 })).toBeNull()
    await expect(getRouter().replace).not.toHaveBeenCalled()
    logoutStatus = 204
    await userEvent.click(c.getByRole('button', { name: '다시 시도' }))
    await waitFor(() => expect(getRouter().replace).toHaveBeenCalledWith('/logged-out'))
  },
})

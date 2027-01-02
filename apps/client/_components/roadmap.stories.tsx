import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getRouter } from '@storybook/nextjs-vite/navigation.mock'
import { useState } from 'react'
import { expect, fn, spyOn, userEvent, waitFor, within } from 'storybook/test'

import Page from '@/app/roadmap/page'
import { RoadmapView, type RoadmapState } from '@/app/roadmap/roadmap-view'
import { Toaster } from '@/components/ui/sonner'
import { IDLE_KEY } from '@/lib/idle'
import { clearTalkTab, pickedQuestion } from '@/lib/talk-tab'
import { ROAD, type CardState, type QuestionList, type QuestionRow } from '@/lib/roadmap'

import preview from '../.storybook/preview'

import { AppShellView } from './app-shell'

// SC-05 — docs/spec/19-roadmap.md. 위쪽은 그리기, 아래쪽(Wired…)은 가짜 서버로 가드와 읽기 배선까지 본다.
// 자료는 모두 합성이다(D-048-4). 제목은 서버 문항 파일과 같은 말을 쓴다.

const TITLES: Record<string, [string, QuestionRow['area']]> = {
  why_japan: ['왜 일본에서 일하고 싶나요?', 'A'],
  why_engineer: ['왜 엔지니어가 되고 싶나요?', 'A'],
  engineer_vision: ['어떤 엔지니어가 되고 싶나요?', 'D'],
  job_hunting_axis: ['회사를 고를 때 나의 기준은 무엇인가요?', 'A'],
  learning_struggle: ['프로그래밍을 공부하다 가장 막혔던 때는 언제였나요?', 'B'],
  choice_in_assignment: ['과제나 공부에서 내가 직접 고른 방법이 있나요? 왜 그걸 골랐나요?', 'B'],
  gakuchika: ['학생 때 가장 힘을 쏟은 일은 무엇인가요?', 'C'],
  strength: ['나의 강점은 무엇이고, 그게 드러난 경험은?', 'C'],
}

type Patch = Partial<QuestionRow>
function listOf(patches: Record<string, Patch> = {}, resume_code: string | null = null) {
  const questions: QuestionRow[] = Object.keys(ROAD).map((code, i) => ({
    code,
    title: TITLES[code][0],
    area: TITLES[code][1],
    core: true,
    road_order: i + 1,
    card_state: '시작 전',
    filled: 0,
    total: 4,
    drafts_left: 0,
    resting: false,
    ...patches[code],
  }))
  return { questions, resume_code } satisfies QuestionList
}
const at = (card_state: CardState, filled = 4, more: Patch = {}): Patch => ({
  card_state,
  filled,
  ...more,
})
// 한국 0시 = 앞날 밤 12시
const SOON = '2027-01-07T15:00:00.000Z'
const LATER = '2027-01-08T15:00:00.000Z'

const FIRST = listOf()
const MIXED = listOf(
  {
    why_japan: at('클리어'),
    why_engineer: at('클리어·고쳐 씀'),
    engineer_vision: at('이야기 중', 2, { resting: true, expires_at: SOON }),
    job_hunting_axis: at('저장됨'),
    learning_struggle: at('이야기 중', 1, { resting: true, expires_at: LATER }),
  },
  'engineer_vision',
)
const ready = (list: QuestionList): RoadmapState => ({ status: 'ready', list })

const meta = preview.meta({
  title: 'Screens/SC-05 로드맵',
  component: RoadmapView,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/roadmap' } },
  },
  args: { state: ready(MIXED), season: 'spring', onRetry: fn(), onBoard: fn(), onErase: fn() },
  render: (args) => (
    <AppShellView onLogout={fn()}>
      <RoadmapView {...args} />
      <Toaster />
    </AppShellView>
  ),
})

const selected = (c: ReturnType<typeof within>) => c.getByRole('option', { selected: true })
const code = (el: HTMLElement) => el.dataset.code
const matchMediaFor = (feature: string) => () => {
  const real = globalThis.matchMedia
  globalThis.matchMedia = ((q: string) =>
    q.includes(feature)
      ? ({
          matches: true,
          addEventListener: () => {},
          removeEventListener: () => {},
        } as unknown as MediaQueryList)
      : real.call(globalThis, q)) as typeof matchMedia
  return () => {
    globalThis.matchMedia = real
  }
}

// ---------- 그리기 ----------
export const Spring = meta.story({
  name: '[AC-19.1] 핵심 8문항이 추천 길 순서의 카드로 보이고 상태마다 글자가 다르다 [AC-19.2]',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const cards = c.getAllByRole('option')
    await expect(cards.map(code)).toEqual(Object.keys(ROAD))
    const states = cards.slice(0, 4).map((el) => el.querySelector('.rm-c-st')!.textContent)
    await expect(new Set(states).size).toBe(4)
    // 좁은 카드에서도 상태 글자가 영역 글자 위로 넘치지 않는다(우영 2027-01-02)
    for (const el of cards) {
      const st = el.querySelector('.rm-c-st')!
      const end = st.getBoundingClientRect().left + st.scrollWidth
      await expect(end).toBeLessThanOrEqual(
        el.querySelector('.rm-c-plat')!.getBoundingClientRect().left,
      )
    }
    // AC-19.3: 쉬는 대화는 꼬리표만 붙는다
    await expect(cards[2]).toHaveTextContent('이야기 중 2/4')
    await expect(cards[2]).toHaveTextContent('이어 타기')
    await expect(cards[3].querySelector('.rm-c-rest')).toBeNull()
  },
})
export const Summer = meta.story({ args: { season: 'summer' } })
export const Autumn = meta.story({ args: { season: 'autumn' } })
export const Winter = meta.story({ args: { season: 'winter' } })

export const FirstVisit = meta.story({
  name: '[AC-19.7] 첫 방문이면 3단계 안내와 [여기서 시작하기 쉬워요]가 보인다 [AC-19.5]',
  args: { state: ready(FIRST), season: 'summer' },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('list', { name: '자기분석은 이렇게 해요' })).toBeVisible()
    await expect(c.getByRole('button', { name: /여기서 시작하기 쉬워요/ })).toHaveTextContent('①')
    await expect(code(selected(c))).toBe('why_japan')
  },
})

export const Resume = meta.story({
  name: '[AC-19.4] 이어서 하기 문항이 골라져 있다 [AC-19.6] 가장 먼저 지워질 대화의 날짜와 더 보기 [AC-19.8] 곁길 목록 없이 링크 한 줄',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(code(selected(c))).toBe('engineer_vision')
    await expect(c.getByRole('button', { name: /이어서 하기/ })).toHaveTextContent('2/4칸')
    await expect(c.queryByRole('list', { name: '자기분석은 이렇게 해요' })).toBeNull()
    await expect(c.getByText('1월 7일(목) 밤 12시')).toBeVisible()
    await userEvent.click(c.getByText(/이어 하던 대화 1개 더 보기/))
    await expect(c.getByText('1월 8일(금)까지')).toBeVisible()
    await expect(c.getByRole('link', { name: /나머지 28문항은 질문 리스트에서/ })).toHaveAttribute(
      'href',
      '/',
    )
  },
})

export const Keyboard = meta.story({
  name: '[AC-19.11] 카드 줄은 Tab 정지가 하나이고 방향키·Home·End로 고르고 Enter로 탄다',
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    const stops = c.getAllByRole('option').filter((el) => el.tabIndex === 0)
    await expect(stops).toHaveLength(1)
    stops[0].focus()
    await userEvent.keyboard('{ArrowRight}')
    await expect(code(selected(c))).toBe('job_hunting_axis')
    await expect(selected(c)).toHaveFocus()
    await userEvent.keyboard('{End}')
    await expect(code(selected(c))).toBe('strength')
    await userEvent.keyboard('{ArrowRight}')
    await expect(code(selected(c))).toBe('strength')
    await userEvent.keyboard('{Home}')
    await expect(code(selected(c))).toBe('why_japan')
    await expect(args.onBoard).not.toHaveBeenCalled()
    await userEvent.keyboard('{Enter}{Enter}')
    await waitFor(() => expect(args.onBoard).toHaveBeenCalled(), { timeout: 4000 })
    // 연출 중에 또 눌러도 한 번만 탄다
    await expect(args.onBoard).toHaveBeenCalledTimes(1)
    await expect(args.onBoard).toHaveBeenCalledWith(expect.objectContaining({ code: 'why_japan' }))
  },
})

// 그림이 늦게 시작되는 때를 늘 만든다: 바쁜 컴퓨터에서 색 덮기가 몇 초씩 시작되지 않아 [AC-19.16]이 가끔 깨졌다(#222)
export const StalledWipe = meta.story({
  name: '[AC-19.16] 색 덮기 그림이 시작되지 않아도 타면 다음으로 넘어간다',
  play: async ({ canvasElement, args }) => {
    const real = Element.prototype.animate
    const wipes: Animation[] = []
    const animate = spyOn(Element.prototype, 'animate').mockImplementation(function (
      this: Element,
      ...how
    ) {
      const animation = real.apply(this, how)
      if (this.classList.contains('rm-wipe')) {
        animation.pause()
        wipes.push(animation)
      }
      return animation
    })
    await userEvent.click(within(canvasElement).getByRole('button', { name: /이어서 하기/ }))
    await waitFor(() => expect(args.onBoard).toHaveBeenCalledTimes(1), { timeout: 4000 })
    await expect(wipes.map((w) => w.playState)).toEqual(['paused'])
    animate.mockRestore()
  },
})

export const Mobile = meta.story({
  name: '[AC-19.12] 휴대폰은 고른 카드만 펼친 세로 목록이고, 줄을 누르면 고르기만 하고 아래 버튼으로 탄다',
  beforeEach: matchMediaFor('max-width: 767.98px'),
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  args: { season: 'winter' },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    const list = within(c.getByRole('group', { name: '핵심 문항 8개' }))
    await expect(list.getAllByRole('button', { expanded: true })).toHaveLength(1)
    const rows = list.getAllByRole('button', { expanded: false })
    await expect(rows).toHaveLength(7)
    for (const r of rows) await expect(r.offsetHeight).toBeGreaterThanOrEqual(56)
    await userEvent.click(rows[0])
    const open = list.getByRole('button', { expanded: true })
    await expect(code(open)).toBe('why_japan')
    await expect(open).toHaveFocus()
    await expect(args.onBoard).not.toHaveBeenCalled()
    await userEvent.click(c.getByRole('button', { name: /^다시 보기: / }))
    await waitFor(() => expect(args.onBoard).toHaveBeenCalledTimes(1), { timeout: 4000 })
  },
})
export const MobileFirstVisit = meta.story({
  beforeEach: matchMediaFor('max-width: 767.98px'),
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  name: '[AC-19.12] 휴대폰 첫 방문은 ①이 펼쳐지고 시작하기 쉬워요가 보인다',
  args: { state: ready(FIRST), season: 'autumn' },
  play: async ({ canvasElement }) => {
    const open = within(canvasElement).getByRole('button', { expanded: true })
    await expect(code(open)).toBe('why_japan')
    await expect(open).toHaveTextContent('시작하기 쉬워요')
  },
})

// 새 자료가 오는 순간을 단추로 흉내 낸다. covered: 로그인 확인이 끝날 때까지 가린 화면(AuthGate)
function Changing({
  from = listOf({ why_japan: at('이야기 중', 3) }, 'why_japan'),
  to,
  covered = false,
  ...args
}: { from?: QuestionList; to: QuestionList; covered?: boolean } & Parameters<
  typeof RoadmapView
>[0]) {
  const [state, setState] = useState(ready(from))
  const [hidden, setHidden] = useState(covered)
  return (
    <>
      <button type="button" onClick={() => setState(ready(to))}>
        새 자료
      </button>
      <button type="button" onClick={() => setHidden(false)}>
        확인 끝
      </button>
      <div hidden={hidden}>
        <RoadmapView {...args} state={state} />
      </div>
      <Toaster />
    </>
  )
}
const FLIP = 'rotateX(-90deg)'
const flips = (calls: readonly unknown[][]) =>
  calls.filter(([frames]) => JSON.stringify(frames).includes(FLIP)).length
// 뒤집기의 뒤 절반까지 본다. 앞 절반만 보고 끝내면 120ms 뒤의 뒤 절반이 다음 스토리의 감시에 잡힌다(#208)
const flipEnds = (calls: readonly unknown[][]) =>
  calls.filter(([frames]) => JSON.stringify(frames).includes('rotateX(90deg)')).length

export const ClearedMoment = meta.story({
  name: '[AC-19.14] 클리어로 바뀐 것을 본 때 글자판이 뒤집히고 알린다',
  render: (args) => <Changing {...args} to={listOf({ why_japan: at('클리어') })} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const animate = spyOn(Element.prototype, 'animate')
    await expect(flips(animate.mock.calls)).toBe(0)
    await userEvent.click(c.getByRole('button', { name: '새 자료' }))
    await within(document.body).findByText(/‘왜 일본’ 클리어!/)
    await expect(flips(animate.mock.calls)).toBe(1)
    await waitFor(() => expect(flipEnds(animate.mock.calls)).toBe(1))
    animate.mockRestore()
  },
})
export const SavedMoment = meta.story({
  name: '[AC-19.14] 저장됨으로 바뀐 때는 뒤집지 않고 빛만 지나간다',
  render: (args) => <Changing {...args} to={listOf({ why_japan: at('저장됨') })} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const animate = spyOn(Element.prototype, 'animate')
    await userEvent.click(c.getByRole('button', { name: '새 자료' }))
    await within(document.body).findByText(/‘왜 일본’ 저장했어요/)
    await expect(animate).toHaveBeenCalledTimes(1)
    await expect(flips(animate.mock.calls)).toBe(0)
    animate.mockRestore()
  },
})
export const CoveredMoment = meta.story({
  name: '[AC-19.14] 로그인을 확인하느라 가린 동안에는 알리지 않고, 보이는 때에 연출한다',
  render: (args) => <Changing {...args} covered to={listOf({ why_japan: at('클리어') })} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const animate = spyOn(Element.prototype, 'animate')
    await userEvent.click(c.getByRole('button', { name: '새 자료' }))
    await new Promise((r) => setTimeout(r, 300))
    await expect(within(document.body).queryByText(/클리어!/)).toBeNull()
    await expect(flips(animate.mock.calls)).toBe(0)
    await userEvent.click(c.getByRole('button', { name: '확인 끝' }))
    await within(document.body).findByText(/‘왜 일본’ 클리어!/)
    await expect(flips(animate.mock.calls)).toBe(1)
    await waitFor(() => expect(flipEnds(animate.mock.calls)).toBe(1))
    animate.mockRestore()
  },
})
export const StaleThenFresh = meta.story({
  name: '[AC-19.4] 받아 둔 옛 목록으로 열려도 새 목록의 이어서 하기 카드가 골라진다 — 직접 고른 뒤에는 그대로',
  render: (args) => (
    <Changing
      {...args}
      from={FIRST}
      to={listOf({ learning_struggle: at('이야기 중', 2) }, 'learning_struggle')}
    />
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(code(selected(c))).toBe('why_japan')
    await userEvent.click(c.getByRole('button', { name: '새 자료' }))
    await expect(code(selected(c))).toBe('learning_struggle')
    selected(c).focus()
    await userEvent.keyboard('{Home}')
    await userEvent.click(c.getByRole('button', { name: '새 자료' }))
    await expect(code(selected(c))).toBe('why_japan')
  },
})
export const ReducedMotion = meta.story({
  name: '[AC-19.13] 움직임 줄이기면 클리어로 바뀌어도, 타도 움직임이 하나도 없다',
  beforeEach: matchMediaFor('reduced-motion'),
  render: (args) => <Changing {...args} to={listOf({ why_japan: at('클리어') })} />,
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    const animate = spyOn(Element.prototype, 'animate')
    await userEvent.click(c.getByRole('button', { name: '새 자료' }))
    await within(document.body).findByText(/‘왜 일본’ 클리어!/)
    await userEvent.click(c.getByRole('button', { name: /다음 추천/ }))
    await waitFor(() => expect(args.onBoard).toHaveBeenCalledTimes(1))
    await expect(animate).not.toHaveBeenCalled()
    animate.mockRestore()
  },
})

export const LoadError = meta.story({
  name: '[AC-19.15] 못 읽으면 내 글은 그대로라고 말하고 다시 불러오기를 준다',
  args: { state: { status: 'error' } },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('alert')).toHaveTextContent('내 글은 그대로 있어요')
    await expect(c.queryByRole('listbox')).toBeNull()
    await userEvent.click(c.getByRole('button', { name: '다시 불러오기' }))
    await expect(args.onRetry).toHaveBeenCalledTimes(1)
  },
})
export const Loading = meta.story({ args: { state: { status: 'loading' } } })

// ---------- 배선 ----------
const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
const ME = { loggedIn: true, consent: 'current', csrfToken: 'test' }

function server(
  questions: () => Response,
  me: () => Response | Promise<Response> = () => json(ME),
) {
  const calls: string[] = []
  const start = () => {
    const real = globalThis.fetch
    calls.length = 0
    localStorage.setItem(IDLE_KEY, String(Date.now()))
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input instanceof Request ? input.url : input)
      if (!path.includes('/api/v2/')) return real(input, init)
      calls.push(path)
      return path.endsWith('/questions') ? questions() : me()
    }) as typeof fetch
    return () => {
      globalThis.fetch = real
      localStorage.removeItem(IDLE_KEY)
    }
  }
  return { calls, start }
}
const wired = () => (
  <QueryClientProvider client={new QueryClient()}>
    <Page />
    <Toaster />
  </QueryClientProvider>
)

const goodServer = server(() => json(MIXED))
export const WiredBoard = meta.story({
  name: '[AC-19.16] 타면 대화로 가고, 주소와 요청에 문항 코드가 없다',
  render: wired,
  beforeEach: goodServer.start,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(await c.findByRole('button', { name: /이어서 하기/ }))
    await waitFor(() => expect(getRouter().push).toHaveBeenCalledExactlyOnceWith('/talk'), {
      timeout: 4000,
    })
    await expect(pickedQuestion()).toBe('engineer_vision')
    await expect([location.href, ...goodServer.calls].join()).not.toContain('engineer_vision')
    // AC-19.9: 고른 계절을 브라우저에 남기지 않는다(공용 PC)
    const season = canvasElement.querySelector<HTMLElement>('.rm-page')!.dataset.season!
    await expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain(season)
    clearTalkTab()
  },
})

let broken = true
const retryServer = server(() => (broken ? new Response(null, { status: 500 }) : json(FIRST)))
export const WiredRetry = meta.story({
  name: '[AC-19.15] 실패 뒤 다시 불러오면 안내판이 보인다',
  render: wired,
  beforeEach: () => {
    broken = true
    return retryServer.start()
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const retry = await c.findByRole('button', { name: '다시 불러오기' })
    broken = false
    await userEvent.click(retry)
    await expect(await c.findAllByRole('option')).toHaveLength(8)
  },
})

const eraseServer = server(
  () => json(MIXED),
  () => json(eraseServer.calls.at(-1)!.endsWith('/question/talk') ? { drafts_left: 0 } : ME),
)
export const WiredErase = meta.story({
  name: '[AC-39.15] 쉬는 대화마다 지금 지우기가 있고 확인 창에서 눌러야만 지운다 [AC-39.16] 목록을 다시 읽는다',
  render: wired,
  beforeEach: eraseServer.start,
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    const count = (path: string) => eraseServer.calls.filter((p) => p.endsWith(path)).length
    await userEvent.click(await body.findByText(/이어 하던 대화 1개 더 보기/))
    const buttons = body.getAllByRole('button', { name: /^지금 지우기: / })
    await expect(buttons).toHaveLength(2)
    for (const b of buttons) {
      await expect(b.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
    }
    await userEvent.click(buttons[0])
    const dialog = await body.findByRole('alertdialog', { name: '교수님과 나눈 대화를 지울까요?' })
    await expect(within(dialog).getByText('③ 어떤 엔지니어가 되고 싶나요?')).toBeVisible()
    await expect(count('/question/talk')).toBe(0)
    const read = count('/questions')
    await userEvent.click(within(dialog).getByRole('button', { name: '대화만 지우기' }))
    await body.findByText('대화는 지웠어요.')
    await expect(count('/question/talk')).toBe(1)
    await waitFor(() => expect(count('/questions')).toBe(read + 1))
    await expect([location.href, ...eraseServer.calls].join()).not.toContain('engineer_vision')
  },
})

let down = false
const flakyServer = server(() => (down ? new Response(null, { status: 500 }) : json(MIXED)))
export const WiredKeepsBoard = meta.story({
  name: '[AC-19.15] 이미 보이는 안내판은 다시 읽기에 실패해도 지우지 않는다',
  render: wired,
  beforeEach: () => {
    down = false
    return flakyServer.start()
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await c.findAllByRole('option')
    const reads = () => flakyServer.calls.filter((p) => p.endsWith('/questions')).length
    const before = reads()
    down = true
    window.dispatchEvent(new Event('visibilitychange')) // 창으로 돌아오면 다시 읽는다
    await waitFor(() => expect(reads()).toBe(before + 1))
    await new Promise((r) => setTimeout(r, 200))
    await expect(c.getAllByRole('option')).toHaveLength(8)
    await expect(c.queryByRole('alert')).toBeNull()
  },
})

let session = true
const endedServer = server(
  () => {
    session = false
    return new Response(null, { status: 401 })
  },
  // 진짜 서버처럼 늦게 답한다 — 바로 답하면 재확인이 끝없이 도는 결함이 가려진다
  async () => {
    const live = session
    await new Promise((r) => setTimeout(r, 50))
    return live ? json(ME) : new Response(null, { status: 401 })
  },
)
export const WiredSignedOut = meta.story({
  name: '[AC-19.15] 401이면 /me가 늦게 와도 한 번만 다시 확인하고 내보낸다',
  render: wired,
  beforeEach: () => {
    session = true
    return endedServer.start()
  },
  play: async () => {
    await waitFor(
      () => expect(getRouter().replace).toHaveBeenCalledWith('/logged-out?state=expired'),
      { timeout: 4000 },
    )
    await expect(endedServer.calls.filter((p) => p.endsWith('/me'))).toHaveLength(2)
  },
})

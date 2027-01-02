import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getRouter } from '@storybook/nextjs-vite/navigation.mock'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import Home from '@/app/page'
import { QuestionListView } from '@/app/question-list-view'
import { Toaster } from '@/components/ui/sonner'
import { IDLE_KEY } from '@/lib/idle'
import { clearTalkTab, pickedQuestion } from '@/lib/talk-tab'

import preview from '../.storybook/preview'

import { AppShellView } from './app-shell'
import { BACK, FIRST, RESTING, RETIRED_ONLY } from './question-list.fixture'

// SC-04 — docs/spec/18-question-list-screen.md. 위쪽은 그리기 부품(시안 캡처 02-01~02-06과 같은 상태),
// 아래쪽(Wired…)은 가짜 서버로 로그인 가드·읽기 배선까지 본다.
const meta = preview.meta({
  title: 'Screens/SC-04 질문 리스트',
  component: QuestionListView,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/' } },
  },
  args: {
    state: { kind: 'ready', data: FIRST },
    onRetry: fn(),
    onOpen: fn(),
    onCollection: fn(),
    onErase: fn(),
  },
  render: (args) => (
    <AppShellView onLogout={fn()}>
      <QuestionListView {...args} />
    </AppShellView>
  ),
})

const cards = (root: HTMLElement) =>
  within(within(root).getByRole('tabpanel')).queryAllByRole('button')

export const First = meta.story({
  name: '[AC-18.3] 첫 방문이면 처음이라면 세 문항과 왜 하는지 알아보기가 보이고 이어서 하기는 없다',
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { level: 1, name: '자기분석' })).toHaveClass('hw-title')
    const box = within(c.getByRole('group', { name: /처음이라면/ }))
    await expect(box.getAllByRole('button').map((b) => b.textContent)).toEqual([
      '①왜 일본에서 일하고 싶나요?',
      '②왜 엔지니어가 되고 싶나요?',
      '⑤프로그래밍을 공부하다 가장 막혔던 때는 언제였나요?',
    ])
    await expect(c.getByRole('link', { name: /왜 하는지 알아보기/ })).toHaveAttribute(
      'href',
      '/about',
    )
    await expect(c.queryByRole('button', { name: /이어서 하기/ })).toBeNull()
    await userEvent.click(box.getAllByRole('button')[2]!)
    await expect(args.onOpen).toHaveBeenCalledExactlyOnceWith('learning_struggle')
  },
})

export const Tabs = meta.story({
  name: '[AC-18.7] 영역 탭은 첫 방문에 A가 켜져 있고 화살표 키로 옮겨 다닌다 [AC-18.8] 칩은 다시 누르면 풀린다',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      '전체36',
      'A 지원동기8',
      'B 전문성15',
      'C 강점8',
      'D 커리어5',
    ])
    await expect(c.getByRole('tab', { selected: true })).toHaveTextContent('A 지원동기')
    await expect(cards(canvasElement)).toHaveLength(8)
    await userEvent.click(c.getByRole('tab', { selected: true }))
    await userEvent.keyboard('{ArrowRight}')
    await expect(c.getByRole('tab', { selected: true })).toHaveTextContent('B 전문성')
    await expect(cards(canvasElement)).toHaveLength(15)
    const done = c.getByRole('button', { name: '작성 완료 0' })
    await userEvent.click(done)
    await expect(c.getByText('이 탭에 들어갈 문항이 아직 없어요.')).toBeVisible()
    await userEvent.click(done)
    await expect(cards(canvasElement)).toHaveLength(15)
  },
})

export const Resting = meta.story({
  name: '[AC-18.4] 쉬는 대화가 있으면 이어서 하기 아래에 지워지는 때와 남는 것을 알린다',
  args: { state: { kind: 'ready', data: RESTING } },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByText('12월 29일(화) 밤 12시')).toBeVisible()
    await expect(c.getByText('더 이야기하면 그날부터 다시 7일 남아요')).toBeVisible()
    await expect(
      c.getByText('칸에 담긴 말은 정리해 저장하거나 직접 뺄 때까지 남아요'),
    ).toBeVisible()
    await expect(c.queryByRole('group', { name: /처음이라면/ })).toBeNull()
    await expect(c.queryByRole('link', { name: /왜 하는지 알아보기/ })).toBeNull()
    await expect(c.getByRole('tab', { selected: true })).toHaveTextContent('B 전문성')
    await userEvent.click(c.getByRole('button', { name: /이어서 하기/ }))
    await expect(args.onOpen).toHaveBeenCalledExactlyOnceWith('learning_struggle')
  },
})

export const More = meta.story({
  name: '[AC-18.6] 이어 하던 대화 더 보기는 접혀 있다가 펼치면 나머지 둘을 날짜와 함께 보인다',
  args: { state: { kind: 'ready', data: RESTING } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const more = c.getByRole('button', { name: '이어 하던 대화 2개 더 보기' })
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    await expect(c.queryByText('12월 31일(목)까지')).toBeNull()
    await userEvent.click(more)
    const rows = within(more.parentElement!).getAllByRole('listitem')
    await expect(rows).toHaveLength(2)
    await expect(rows[0]).toHaveTextContent('② 왜 엔지니어가 되고 싶나요?12월 31일(목)까지')
    await expect(rows[1]).toHaveTextContent(
      '모르는 게 생기면 보통 어떻게 해결하나요?1월 1일(금)까지',
    )
    await userEvent.click(c.getByRole('tab', { name: /전체/ }))
    await userEvent.click(c.getByRole('button', { name: '작성 중 5' }))
    await expect(cards(canvasElement)).toHaveLength(5)
  },
})

export const Erase = meta.story({
  name: '[AC-18.11] 지금 지우기 창은 지워지는 것과 남는 것을 나란히 보이고 취소에 포커스를 둔다',
  args: { state: { kind: 'ready', data: RESTING } },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body)
    const open = body.getByRole('button', { name: /^지금 지우기: 프로그래밍/ })
    await userEvent.click(open)
    const dialog = await body.findByRole('alertdialog', { name: '교수님과 나눈 대화를 지울까요?' })
    const d = within(dialog)
    await expect(d.getByText('⑤ 프로그래밍을 공부하다 가장 막혔던 때는 언제였나요?')).toBeVisible()
    await expect(d.getByText('칸에 담긴 말 5문장')).toBeVisible()
    await expect(d.getByText(/취소하면 12월 29일\(화\) 밤 12시까지 남아요/)).toBeVisible()
    await waitFor(() => expect(d.getByRole('button', { name: '취소' })).toHaveFocus())
    await userEvent.click(d.getByRole('button', { name: '취소' }))
    await waitFor(() => expect(body.queryByRole('alertdialog')).toBeNull())
    await expect(args.onErase).not.toHaveBeenCalled()
    await userEvent.click(open)
    await userEvent.click(await body.findByRole('button', { name: '대화만 지우기' }))
    await expect(args.onErase).toHaveBeenCalledExactlyOnceWith('learning_struggle')
  },
})

export const EraseHidden = meta.story({
  name: '[AC-18.15] 지금 지우기 창을 연 채 탭을 떠나면 창이 닫힌다',
  args: { state: { kind: 'ready', data: RESTING } },
  play: async ({ canvasElement }) => {
    const doc = canvasElement.ownerDocument
    const body = within(doc.body)
    await userEvent.click(body.getByRole('button', { name: /^지금 지우기: 프로그래밍/ }))
    await expect(await body.findByRole('alertdialog')).toBeVisible()
    Object.defineProperty(doc, 'visibilityState', { configurable: true, value: 'hidden' })
    try {
      doc.dispatchEvent(new Event('visibilitychange'))
      await waitFor(() => expect(body.queryByRole('alertdialog')).toBeNull())
    } finally {
      // 덮어쓴 값을 지우면 브라우저의 진짜 값으로 돌아간다
      Reflect.deleteProperty(doc, 'visibilityState')
    }
  },
})

// 시안 02-04 캡처용 — 창이 열린 채로 끝난다
export const EraseOpen = meta.story({
  name: '[AC-18.11] 지금 지우기 창이 열린 모습',
  args: { state: { kind: 'ready', data: RESTING } },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(body.getByRole('button', { name: /^지금 지우기: 프로그래밍/ }))
    await expect(await body.findByRole('alertdialog')).toBeVisible()
  },
})

export const Done = meta.story({
  name: '[AC-18.1] 다시 온 학생의 카드는 미작성·작성 중·작성 완료 글자와 칸 점을 보인다 [AC-18.14]',
  args: { state: { kind: 'ready', data: BACK } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('tab', { name: /A 지원동기/ }))
    const shown = cards(canvasElement)
    await expect(shown[0]).toHaveTextContent('작성 완료')
    await expect(shown[1]).toHaveTextContent('작성 중')
    await expect(shown[3]).toHaveTextContent('미작성')
    await expect(
      within(shown[1]!).getByRole('img', { name: '칸 4개 중 3개에 말이 있어요' }),
    ).toBeVisible()
    // 쉬는 대화가 없으면 지워지는 때도 없다(AC-18.4)
    await expect(c.queryByText(/밤 12시/)).toBeNull()
  },
})

export const Retired = meta.story({
  name: '[AC-18.13] 은퇴 문항에만 글이 있으면 지난 문항 묶음에 보이고 처음이라면은 없다 [AC-18.2]',
  args: { state: { kind: 'ready', data: RETIRED_ONLY } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('tab', { selected: true })).toHaveTextContent('전체')
    const regions = c.getAllByRole('region').map((r) => r.getAttribute('aria-label'))
    await expect(regions).toEqual([
      '지원동기',
      '전문성 — 개발·전공·공부',
      '강점',
      '커리어',
      '지난 문항',
    ])
    await expect(c.queryByRole('group', { name: /처음이라면/ })).toBeNull()
    await expect(c.queryByRole('button', { name: /이어서 하기/ })).toBeNull()
  },
})

export const Failed = meta.story({
  name: '[AC-18.9] 목록을 못 읽으면 알리고 다시 불러오기를 둔다 — 첫 방문인지 말하지 않는다',
  args: { state: { kind: 'error' } },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('alert')).toHaveTextContent('질문 리스트를 불러오지 못했어요.')
    await expect(c.queryByText(/다시 왔네요|마음 가는 질문/)).toBeNull()
    await expect(c.queryByRole('tablist')).toBeNull()
    await userEvent.click(c.getByRole('button', { name: '다시 불러오기' }))
    await expect(args.onRetry).toHaveBeenCalledOnce()
  },
})

// ---------- 배선 ----------
let questionsReply: () => Response | Promise<Response>
let eraseReply: (init: RequestInit) => Response | Promise<Response>
let session: string
let meReply: Promise<Response> | null // 있으면 로그인 확인이 이것을 기다린다
const calls: string[] = []
const realFetch = globalThis.fetch
// 이야기마다 다른 접속 — 가드는 탭에 하나라 앞 이야기의 확인이 남는다
function serve(csrfToken: string) {
  calls.length = 0
  session = csrfToken
  meReply = null
  localStorage.setItem(IDLE_KEY, String(Date.now()))
  let alive = true
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input instanceof Request ? input.url : input)
    if (!path.includes('/api/v2/')) return realFetch(input, init)
    calls.push(path)
    if (path === '/api/v2/questions') {
      const reply = await questionsReply()
      if (reply.status === 401) alive = false
      return reply
    }
    if (path === '/api/v2/question/talk') return eraseReply(init!)
    if (meReply) return meReply
    return alive
      ? Response.json({ loggedIn: true, consent: 'current', csrfToken: session })
      : new Response(null, { status: 401 })
  }) as typeof fetch
  return () => {
    globalThis.fetch = realFetch
    localStorage.removeItem(IDLE_KEY)
  }
}
const home = () => (
  <QueryClientProvider client={new QueryClient()}>
    <Home />
    <Toaster />
  </QueryClientProvider>
)

export const WiredLoad = meta.story({
  name: '[AC-18.10] 첫 화면은 /me와 /questions만 부르고, 카드를 눌러도 주소에 문항 코드가 없다 [AC-39.15] 쉬는 대화마다 지우기 버튼이 있다',
  render: home,
  beforeEach: () => {
    questionsReply = () => Response.json(RESTING)
    return serve('test-load')
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await c.findByText('12월 29일(화) 밤 12시')
    await expect(new Set(calls)).toEqual(new Set(['/api/v2/me', '/api/v2/questions']))
    await userEvent.click(c.getByRole('button', { name: /이어 하던 대화 2개/ }))
    await expect(c.getAllByRole('button', { name: /^지금 지우기: / })).toHaveLength(3)
    const before = location.href
    await userEvent.click(cards(canvasElement)[0]!)
    // [AC-37.1] 문항 코드는 주소가 아니라 이 탭의 저장소로 넘긴다
    await expect(getRouter().push).toHaveBeenCalledExactlyOnceWith('/talk')
    await expect(pickedQuestion()).toBeTruthy()
    await expect(location.href).toBe(before)
    clearTalkTab()
    await expect(getRouter().replace).not.toHaveBeenCalled()
  },
})

const erased = {
  ...RESTING,
  questions: RESTING.questions.map((q) =>
    q.code === 'learning_struggle' ? { ...q, resting: false, expires_at: undefined } : q,
  ),
}
async function eraseFirst(root: HTMLElement) {
  const body = within(root.ownerDocument.body)
  // 앞 이야기의 토스트를 내 것으로 잘못 보지 않게
  await waitFor(() => expect(body.queryByText(/^대화[는를] 지/)).toBeNull(), { timeout: 8000 })
  await userEvent.click(await body.findByRole('button', { name: /^지금 지우기: 프로그래밍/ }))
  await userEvent.click(await body.findByRole('button', { name: '대화만 지우기' }))
  return body
}
const eraseCalls = () => calls.filter((path) => path === '/api/v2/question/talk')

export const WiredEraseFailed = meta.story({
  name: '[AC-39.16] 지우지 못하면 지웠다고 말하지 않고 대화가 목록에 남는다',
  render: home,
  beforeEach: () => {
    questionsReply = () => Response.json(RESTING)
    eraseReply = () => new Response(null, { status: 500 })
    return serve('test-erase-failed')
  },
  play: async ({ canvasElement }) => {
    const body = await eraseFirst(canvasElement)
    await body.findByText('대화를 지우지 못했어요. 잠시 뒤 다시 눌러 주세요.')
    await expect(body.queryByText(/대화는 지웠어요/)).toBeNull()
    await expect(body.getByRole('button', { name: /^지금 지우기: 프로그래밍/ })).toBeVisible()
    await expect(eraseCalls()).toHaveLength(1) // 저절로 다시 보내지 않는다
  },
})

export const WiredEraseForbidden = meta.story({
  name: '[AC-39.16] 위조 방지 값이 달라 403이면 지우지 못했다고 알린다',
  render: home,
  beforeEach: () => {
    questionsReply = () => Response.json(RESTING)
    eraseReply = () => new Response(null, { status: 403 })
    return serve('test-erase-forbidden')
  },
  play: async ({ canvasElement }) => {
    const body = await eraseFirst(canvasElement)
    await body.findByText('대화를 지우지 못했어요. 잠시 뒤 다시 눌러 주세요.')
    await waitFor(() => expect(calls.slice(-3)).toContain('/api/v2/me')) // 접속도 다시 확인한다
  },
})

export const WiredEraseOddBody = meta.story({
  name: '[AC-39.16] 200이라도 drafts_left가 없으면 지웠다고 말하지 않는다',
  render: home,
  beforeEach: () => {
    questionsReply = () => Response.json(RESTING)
    eraseReply = () => new Response('<html></html>')
    return serve('test-erase-odd')
  },
  play: async ({ canvasElement }) => {
    const body = await eraseFirst(canvasElement)
    await body.findByText('대화를 지우지 못했어요. 잠시 뒤 다시 눌러 주세요.')
    await expect(body.queryByText(/대화는 지웠어요/)).toBeNull()
  },
})

// 지우기 응답이 늦는 사이 탭을 떠났다 돌아와 가드가 화면을 가린 때를 만든다
async function answerWhileCovered(root: HTMLElement) {
  let answerMe!: (reply: Response) => void
  let answerErase!: (reply: Response) => void
  eraseReply = () => new Promise((resolve) => (answerErase = resolve))
  const body = await eraseFirst(root)
  await waitFor(() => expect(eraseCalls()).toHaveLength(1))
  meReply = new Promise((resolve) => (answerMe = resolve))
  document.dispatchEvent(new Event('visibilitychange'))
  await body.findByText('로그인 상태를 확인하고 있어요…')
  answerErase(Response.json({ drafts_left: 5 }))
  await new Promise((r) => setTimeout(r, 300))
  await expect(body.queryByText(/대화는 지웠어요/)).toBeNull()
  return { body, answerMe }
}

export const WiredEraseCovered = meta.story({
  name: '[AC-39.16] 화면을 가린 동안 온 지우기 알림은 본인 확인 뒤에 뜬다',
  render: home,
  beforeEach: () => {
    questionsReply = () => Response.json(RESTING)
    return serve('test-erase-covered')
  },
  play: async ({ canvasElement }) => {
    const { body, answerMe } = await answerWhileCovered(canvasElement)
    answerMe(Response.json({ loggedIn: true, consent: 'current', csrfToken: session }))
    await body.findByText('대화는 지웠어요. 칸에 담긴 말 5문장은 남아 있어요.')
  },
})

export const WiredEraseSignedOut = meta.story({
  name: '[AC-39.16] 응답이 오기 전에 로그아웃하면 지우기 알림이 뜨지 않는다',
  render: home,
  beforeEach: () => {
    questionsReply = () => Response.json(RESTING)
    return serve('test-erase-signed-out')
  },
  play: async ({ canvasElement }) => {
    const { body, answerMe } = await answerWhileCovered(canvasElement)
    answerMe(new Response(null, { status: 401 }))
    await waitFor(() =>
      expect(getRouter().replace).toHaveBeenCalledWith('/logged-out?state=expired'),
    )
    await new Promise((r) => setTimeout(r, 300))
    await expect(body.queryByText(/대화는 지웠어요/)).toBeNull()
  },
})

export const WiredErase = meta.story({
  name: '[AC-39.15] 확인 창에서 눌러야만 그 문항 하나를 지우고 [AC-39.16] 목록을 다시 읽는다',
  render: home,
  beforeEach: () => {
    let sent: Headers | undefined
    questionsReply = () => Response.json(sent ? erased : RESTING)
    eraseReply = ({ method, headers }) => {
      sent = new Headers(headers)
      const right =
        method === 'DELETE' &&
        sent.get('x-question-code') === 'learning_struggle' &&
        sent.get('x-csrf-token') === 'test-erase'
      return right ? Response.json({ drafts_left: 5 }) : new Response(null, { status: 500 })
    }
    return serve('test-erase')
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('button', { name: /^지금 지우기: 프로그래밍/ }))
    await userEvent.click(await body.findByRole('button', { name: '취소' }))
    await expect(eraseCalls()).toHaveLength(0)
    await eraseFirst(canvasElement)
    await body.findByText('대화는 지웠어요. 칸에 담긴 말 5문장은 남아 있어요.')
    await waitFor(() =>
      expect(body.queryByRole('button', { name: /^지금 지우기: 프로그래밍/ })).toBeNull(),
    )
    await expect(eraseCalls()).toHaveLength(1)
    await expect(location.href).not.toContain('learning_struggle')
  },
})

export const WiredRetry = meta.story({
  name: '[AC-18.9] 서버가 실패하면 띠를 보이고, 다시 불러오면 목록이 나온다',
  render: home,
  beforeEach: () => {
    questionsReply = () => new Response(null, { status: 503 })
    return serve('test-retry')
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const retry = await c.findByRole('button', { name: '다시 불러오기' })
    questionsReply = () => Response.json(FIRST)
    await userEvent.click(retry)
    await c.findByRole('tablist')
    await expect(c.queryByRole('alert')).toBeNull()
  },
})

export const WiredExpired = meta.story({
  name: '[AC-18.9] 목록이 401이면 로그인 확인을 다시 하고 SC-02로 보낸다',
  render: home,
  beforeEach: () => {
    questionsReply = () => new Response(null, { status: 401 })
    return serve('test-expired')
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(getRouter().replace).toHaveBeenCalledWith('/logged-out?state=expired'),
    )
    await expect(within(canvasElement).queryByRole('heading', { level: 1 })).toBeNull()
  },
})

let answerB: (reply: Response) => void
export const WiredSwitched = meta.story({
  name: '[I6] 접속이 바뀌면 앞 학생의 질문 리스트가 남지 않는다 — 새 목록이 늦게 와도',
  render: home,
  beforeEach: () => {
    questionsReply = () => Response.json(RESTING)
    return serve('test-student-a')
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await c.findByText('12월 29일(화) 밤 12시')
    // 다른 탭에서 B가 로그인한 뒤 이 탭으로 돌아온다
    session = 'test-student-b'
    questionsReply = () => new Promise((resolve) => (answerB = resolve))
    calls.length = 0
    document.dispatchEvent(new Event('visibilitychange'))
    await waitFor(() => expect(calls).toContain('/api/v2/questions'))
    await c.findByText('질문 리스트를 불러오고 있어요…')
    await expect(c.queryByText('12월 29일(화) 밤 12시')).toBeNull()
    await expect(c.queryByRole('tablist')).toBeNull()
    answerB(Response.json(FIRST))
    await c.findByRole('group', { name: /처음이라면/ })
    await expect(c.queryByRole('button', { name: /이어서 하기/ })).toBeNull()
  },
})

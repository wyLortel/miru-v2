import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getRouter } from '@storybook/nextjs-vite/navigation.mock'
import { useState } from 'react'
import { toast } from 'sonner'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import type { Head } from '@/app/talk/talk-view'
import Page from '@/app/wrapup/page'
import { WrapupProblem, WrapupView, type WrapupViewProps } from '@/app/wrapup/wrapup-view'
import { Toaster } from '@/components/ui/sonner'
import { IDLE_KEY } from '@/lib/idle'
import { clearTalkTab, hiddenTalk, pickQuestion } from '@/lib/talk-tab'
import type { Wrapup, WrapupDraft, WrapupSlot } from '@/lib/wrapup'

import preview from '../.storybook/preview'

import { AppShellView } from './app-shell'
import { RESTING } from './question-list.fixture'

// SC-07 — docs/spec/43-wrapup-screen.md. 위쪽은 그리기(시안 캡처 04-01·04-03과 같은 상태),
// 아래쪽(Wired…)은 가짜 서버로 로그인 가드·열기·저장 배선까지 본다.
// 글은 시안 sc07.html의 합성 각본이다(D-048-4).
const CODE = 'learning_struggle'
const HEAD: Head = {
  question: {
    title: '프로그래밍을 공부하다 가장 막혔던 때는 언제였나요?',
    area: 'B',
    road_order: 5,
  },
  status: '작성 중',
}
const slot = (
  key: string,
  label: string,
  guide: string,
  texts: (string | Partial<WrapupDraft>)[],
  existing: string[] = [],
): WrapupSlot => ({
  key,
  label,
  guide,
  existing: existing.map((text, i) => ({ id: `old-${key}-${i}`, text })),
  drafts: texts.map((t, i) => ({
    id: `${key}-${i}`,
    text: '',
    ...(typeof t === 'string' ? { text: t } : t),
  })),
})
const T1 = '2학년 1학기 자바 수업에서 도서 대출 프로그램 과제를 할 때요.'
const T2 = '실행하면 계속 NullPointerException이 났어요.'
const T3 = '에러 메시지 줄 번호부터 보고, 변수마다 println을 찍어 봤어요.'
const T6 = '확실해서라기보다는, 수업에서 배운 방법이라 믿을 수 있었어요.'
const T7 = '그 뒤로는 에러가 나면 줄 번호부터 보는 습관이 생겼어요.'
const SLOTS = [
  slot('scene', '막혔던 장면', '이럴 때', [T1, T2]),
  slot('action', '풀려고 내가 한 일', '이렇게 했고', [
    T3,
    '선배가 알려 준 방법은 다 안 돼서 결국 혼자 찾았어요.',
    '대출 목록을 만들기 전에 꺼내 쓰고 있던 걸 찾았어요.',
  ]),
  slot('reason', '그 방법을 고른 이유', '그때 생각은', [T6]),
  slot('meaning', '배운 것·다음엔', '', [T7]),
]

const meta = preview.meta({
  title: 'Screens/SC-07 정리 확인',
  component: WrapupView,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/wrapup' } },
  },
  args: { head: HEAD, slots: SLOTS, choices: {}, onChoose: fn(), onSave: fn() },
  render: (args) => <Shown {...args} />,
})

function Shown(args: WrapupViewProps) {
  const [choices, setChoices] = useState(args.choices)
  return (
    <AppShellView onLogout={fn()}>
      <WrapupView
        {...args}
        choices={choices}
        onChoose={(id, on) => {
          args.onChoose(id, on)
          setChoices((now) => ({ ...now, [id]: on }))
        }}
      />
    </AppShellView>
  )
}

const mobile = { viewport: { value: 'mobile1' } }
const saveButton = (root: HTMLElement) =>
  within(root).getByRole('button', { name: /문장 저장하기$/ })
const box = (root: HTMLElement, name: string | RegExp) =>
  within(root).getByRole<HTMLInputElement>('checkbox', { name })

// ---------- 그리기 ----------
export const Default = meta.story({
  name: '04-01 정리 확인 [AC-43.8] 모두 체크된 채로 시작하고 [AC-43.10] 끄면 문장 수가 준다 [AC-43.7] 글은 내 말 표시 안에 있다',
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(saveButton(canvasElement)).toHaveTextContent('고른 7문장 저장하기')
    await expect(c.getByRole('group', { name: /^막혔던 장면\s*이럴 때$/ })).toBeVisible()
    for (const s of SLOTS.flatMap((x) => x.drafts))
      await expect(c.getByText(s.text)).toHaveAttribute('data-who', 'me')
    await userEvent.click(box(canvasElement, T7))
    await expect(args.onChoose).toHaveBeenCalledWith('meaning-0', false)
    await expect(saveButton(canvasElement)).toHaveTextContent('고른 6문장 저장하기')
    await expect(c.getByRole('link', { name: '대화로 돌아가기' })).toHaveAttribute('href', '/talk')
    await userEvent.click(saveButton(canvasElement))
    await expect(args.onSave).toHaveBeenCalledTimes(1)
  },
})

export const Warned = meta.story({
  name: '[AC-43.11] 무엇이 사라지는지 누르기 전에 접지 않은 글로 보이고, 기록 안내는 펼쳐 본다',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('체크하지 않은 말은 저장하면 사라져요.')).toBeVisible()
    await expect(
      c.getByText(
        '저장하면 교수님과 나눈 대화는 바로 지워져요. 칸에 담기지 않은 말도 함께 사라져요.',
      ),
    ).toBeVisible()
    const more = c.getByText(/^지운 글도 복구용 DB 기록에/)
    await expect(more).not.toBeVisible()
    await userEvent.click(c.getByText('자세히'))
    await expect(more).toBeVisible()
  },
})

export const Zero = meta.story({
  name: '[AC-43.10] 하나도 고르지 않으면 저장 버튼이 꺼지고 이유를 보인다',
  args: { slots: [SLOTS[3]], choices: { 'meaning-0': false } },
  play: async ({ canvasElement, args }) => {
    await expect(within(canvasElement).getByText('한 문장 이상 골라 주세요.')).toBeVisible()
    await userEvent.click(saveButton(canvasElement))
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})

export const Restarted = meta.story({
  name: '04-03 지워진 뒤 바로 정리 [AC-43.5] 사라진 말이 있다고 알리고 [이어서 이야기하기]를 보인다',
  args: { restarted: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('note')).toHaveTextContent(
      '칸에 담기지 않은 말은 교수님과 나눈 대화와 함께 사라졌어요.',
    )
    await expect(c.getByRole('link', { name: '이어서 이야기하기' })).toHaveAttribute(
      'href',
      '/talk',
    )
  },
})

export const RetiredQuestion = meta.story({
  name: '[AC-43.5] 은퇴 문항에서 새로 열린 대화면 이야기하러 가는 버튼이 없다',
  args: { restarted: true, closed: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('link', { name: /이야기하기/ })).toBeNull()
    await expect(saveButton(canvasElement)).toBeVisible()
  },
})

export const Mixed = meta.story({
  name: '[AC-43.8] 넘긴 이야기는 표시가 붙고 체크돼 있다 [AC-43.9] 저장한 문장은 읽기만 한다 [AC-43.7] 안내가 없는 칸',
  args: {
    slots: [
      slot('scene', '막혔던 장면', '이럴 때', [{ text: T1, skipped: true }], [T2]),
      slot('action', '풀려고 내가 한 일', '', [T3]),
      slot('reason', '그 방법을 고른 이유', '그때 생각은', []),
    ],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(box(canvasElement, `${T1} 넘긴 이야기`)).toBeChecked()
    await expect(c.getAllByRole('checkbox')).toHaveLength(2)
    await expect(c.getByText('저장한 문장').parentElement).toHaveTextContent(T2)
    await expect(c.getByText('비어 있어요')).toBeVisible()
    await expect(saveButton(canvasElement)).toHaveTextContent('고른 2문장 저장하기')
  },
})

export const Mobile = meta.story({
  name: '[AC-43.11] 휴대폰에서는 사라지는 것의 안내와 저장 버튼이 아래에 붙어 늘 보인다',
  globals: mobile,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    window.scrollTo(0, 0)
    for (const el of [
      saveButton(canvasElement),
      c.getByText(/^저장하면 교수님과 나눈 대화는 바로 지워져요/),
    ]) {
      const { top, bottom } = el.getBoundingClientRect()
      await expect(top).toBeGreaterThan(0)
      await expect(bottom).toBeLessThanOrEqual(window.innerHeight)
    }
    await expect(c.getByRole('link', { name: '대화로 돌아가기' })).toBeVisible()
  },
})

export const Empty = meta.story({
  name: '[AC-43.6] 정리할 말이 없으면 없다고 말하고 돌아가는 길을 보인다',
  render: () => (
    <AppShellView onLogout={fn()}>
      <WrapupProblem head={HEAD} reason="empty" onRetry={fn()} />
    </AppShellView>
  ),
  play: async ({ canvasElement }) => {
    const alert = within(within(canvasElement).getByRole('alert'))
    await expect(alert.getByText('지금은 정리할 말이 없어요.')).toBeVisible()
    await expect(alert.getByRole('link', { name: '질문 리스트로' })).toHaveAttribute('href', '/')
    await expect(alert.queryByRole('button')).toBeNull()
  },
})

// ---------- 배선 ----------
type Reply = () => Response | Promise<Response>
type Call = { path: string; code: string | null; body: Record<string, unknown> }
const calls: Call[] = []
const at = (end: string) => calls.filter((c) => c.path.endsWith(end))
const saves = () => at('/wrapup/save')
let onOpen: Reply
let onRead: Reply
let onSave: Reply
let onAnswer: Reply
let onQuestions: Reply
const json = (status: number, body: unknown) => Response.json(body, { status })
const fail = (status: number, code: string) => json(status, { error: { code } })
const talkOf = (...roles: string[]) =>
  json(200, { talk: { messages: roles.map((role) => ({ role })) } })
const wrapupOf = (patch: Partial<Wrapup> = {}): Wrapup => ({
  talk_version: 5,
  answer_version: null,
  slots: SLOTS,
  ...patch,
})

const realFetch = globalThis.fetch
// 접속은 모두 같다 — 가드는 탭에 하나라, 접속이 바뀌면 계정이 바뀐 것으로 보고 고른 문항을 지운다
function serve(code: string | null = CODE) {
  calls.length = 0
  onOpen = () => talkOf('ai', 'student')
  onRead = () => json(200, wrapupOf())
  onSave = () => json(200, { answer_version: 1, saved_sentences: 7 })
  onAnswer = () => fail(404, 'NOT_FOUND')
  onQuestions = () => json(200, RESTING)
  let alive = true
  localStorage.setItem(IDLE_KEY, String(Date.now()))
  if (code) pickQuestion(code)
  globalThis.fetch = (async (to: RequestInfo | URL, init?: RequestInit) => {
    const path = String(to instanceof Request ? to.url : to)
    if (!path.includes('/api/v2/')) return realFetch(to, init)
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    calls.push({ path, code: new Headers(init?.headers).get('x-question-code'), body })
    const routes: [string, Reply][] = [
      ['/question/talk', onOpen],
      ['/question/wrapup', onRead],
      ['/question/wrapup/save', onSave],
      ['/question/answer', onAnswer],
      ['/questions', onQuestions],
    ]
    const reply = await (routes.find(([end]) => path.endsWith(end))?.[1]() ??
      (alive
        ? json(200, { loggedIn: true, consent: 'current', csrfToken: 'test' })
        : new Response(null, { status: 401 })))
    if (reply.status === 401) alive = false
    return reply
  }) as typeof fetch
  return () => {
    globalThis.fetch = realFetch
    localStorage.removeItem(IDLE_KEY)
    clearTalkTab()
    toast.dismiss() // 알림은 스토리 밖(모듈)에 남아 다음 스토리에 다시 그려진다
  }
}
const newClient = () => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } })
function Wired({ client: given }: { client?: QueryClient }) {
  const [client] = useState(() => given ?? newClient())
  return (
    <QueryClientProvider client={client}>
      <Page />
      <Toaster />
    </QueryClientProvider>
  )
}
const wired = () => <Wired />
const ready = async (root: HTMLElement) => {
  await within(root).findByText(T1)
  return within(root)
}
// 하나를 끄고 저장을 누른다
const dropAndSave = async (root: HTMLElement) => {
  await ready(root)
  await userEvent.click(box(root, T2))
  await userEvent.click(saveButton(root))
}
// 그 문장들이 저장된 답변(API-21)
const answered = () =>
  json(200, {
    slots: SLOTS.map((s) => ({
      key: s.key,
      sentences: s.drafts
        .filter((d) => d.text !== T2)
        .map((d) => ({ id: `n-${d.id}`, text: d.text })),
    })),
  })
const UNSURE = '저장됐는지 확인하지 못했어요.'
const STALE = '다른 창에서 이야기가 이어졌어요. 최신 내용으로 다시 고를게요.'
const DONE = '내 답변에 6문장을 저장했어요. 교수님과 나눈 대화는 지웠어요.'
const notSaved = async (root: HTMLElement) => {
  await expect(within(root).queryByText(/문장을 저장했어요/)).toBeNull()
  await expect(getRouter().push).not.toHaveBeenCalled()
  await expect(box(root, T2)).not.toBeChecked()
  await expect(box(root, T1)).toBeChecked()
}

const savedClient = newClient()
export const WiredSave = meta.story({
  name: '[AC-43.12] 체크한 번호와 보인 번호 전부를 보낸다 [AC-43.13] 저장되면 알리고 받아 둔 대화를 버린다 [AC-43.1] 주소에 문항 코드가 없다',
  render: () => <Wired client={savedClient} />,
  beforeEach: () => {
    savedClient.clear()
    savedClient.setQueryData(['private', 'test', ['talk', CODE]].flat(), { talk: T1 })
    return serve()
  },
  play: async ({ canvasElement }) => {
    onSave = () => json(200, { answer_version: 1, saved_sentences: 6 })
    await dropAndSave(canvasElement)
    await within(canvasElement).findByText(DONE)
    await waitFor(() => expect(getRouter().push).toHaveBeenCalledWith('/'))
    const ids = SLOTS.flatMap((s) => s.drafts.map((d) => d.id))
    await expect(saves()).toHaveLength(1)
    await expect(saves()[0]).toMatchObject({
      code: CODE,
      body: {
        talk_version: 5,
        answer_version: null,
        selected_draft_ids: ids.filter((id) => id !== 'scene-1'),
        shown_draft_ids: ids,
      },
    })
    await expect(JSON.stringify(saves()[0].body)).not.toContain(T1)
    await expect([location.href, ...calls.map((x) => x.path)].join()).not.toContain(CODE)
    const talks = savedClient.getQueryCache().getAll()
    await expect(talks.filter((x) => x.queryKey.includes('talk'))).toHaveLength(0)
  },
})

export const WiredOnce = meta.story({
  name: '[AC-43.12] 저장하는 동안 다시 눌러도 한 번만 보내고 체크와 대화로 돌아가는 길도 잠긴다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    onSave = () => new Promise(() => {})
    const c = await ready(canvasElement)
    await userEvent.click(saveButton(canvasElement))
    await userEvent.click(c.getByRole('button', { name: '저장하고 있어요' }))
    await expect(saves()).toHaveLength(1)
    await expect(box(canvasElement, T1)).toBeDisabled()
    // 지우는 중인 대화로 보내지 않는다 — 떠나면 저장됐다는 알림도 못 본다
    const back = c.getByRole('link', { name: '대화로 돌아가기' })
    await expect(back).toHaveAttribute('aria-disabled', 'true')
    const went = fn()
    window.addEventListener('click', (e) => went(e.defaultPrevented), { once: true })
    await userEvent.click(back)
    await expect(went).toHaveBeenCalledWith(true)
  },
})

export const WiredFailed = meta.story({
  name: '[AC-43.14] 저장하지 못하면 고른 것이 그대로 있고, 다시 눌러 저장한다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    onSave = () => fail(503, 'KEY_UNAVAILABLE')
    await dropAndSave(canvasElement)
    await within(canvasElement).findByText('저장하지 못했어요.')
    await notSaved(canvasElement)
    onSave = () => json(200, { answer_version: 1, saved_sentences: 6 })
    await userEvent.click(saveButton(canvasElement))
    await within(canvasElement).findByText(DONE)
  },
})

export const WiredLost = meta.story({
  name: '[AC-43.18] 응답이 끊기면 저장됐는지 모른다고 말하고, 다시 눌러 404면 답변과 대조해 저장됐다고 알린다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    onSave = () => Promise.reject(new TypeError('끊김'))
    await dropAndSave(canvasElement)
    await c.findByText('저장됐는지 확인하지 못했어요.')
    await notSaved(canvasElement)
    onSave = () => fail(404, 'NOT_FOUND')
    onAnswer = answered
    await userEvent.click(saveButton(canvasElement))
    await c.findByText(DONE)
    await expect(at('/question/answer')[0].code).toBe(CODE)
  },
})

export const WiredGone = meta.story({
  name: '[AC-43.17] 404인데 초안이 남아 있으면 저장되지 않았다고 알리고 체크를 지킨 채 다시 보인다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = await ready(canvasElement)
    onSave = () => fail(404, 'NOT_FOUND')
    onOpen = () => talkOf('ai') // 대화가 지워져 새로 열렸다
    await dropAndSave(canvasElement)
    await c.findByText(/^아직 저장하지 않았어요\./)
    await expect(c.getByRole('link', { name: '이어서 이야기하기' })).toBeVisible()
    await notSaved(canvasElement)
  },
})

export const WiredUnsure = meta.story({
  name: '[AC-43.17] 404이고 답변에서도 초안에서도 확인되지 않으면 성공이라 하지 않고 고른 문장을 그대로 둔다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = await ready(canvasElement)
    onSave = onOpen = () => fail(404, 'NOT_FOUND')
    await dropAndSave(canvasElement)
    await c.findByText('저장됐는지 확인하지 못했어요.')
    await notSaved(canvasElement)
  },
})

export const WiredUnread = meta.story({
  name: '[AC-43.17] 404인데 답변도 정리 확인도 못 읽으면 저장 실패라고 단정하지 않는다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    await ready(canvasElement)
    onSave = () => fail(404, 'NOT_FOUND')
    onOpen = onAnswer = () => fail(503, 'TEXT_UNAVAILABLE')
    await dropAndSave(canvasElement)
    await within(canvasElement).findByText(UNSURE)
    await notSaved(canvasElement)
  },
})

export const WiredReplaced = meta.story({
  name: '[AC-43.17] 다시 읽은 초안에 고른 것이 하나도 없으면 저장 안 됐다고 하지 않고 [AC-43.18] 고른 문장을 그대로 둔다. 답변에 있으면 저장됐다고 알린다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = await ready(canvasElement)
    onSave = () => Promise.reject(new TypeError('끊김'))
    await dropAndSave(canvasElement)
    await c.findByText(UNSURE)
    // 저장된 뒤 다른 창이 새 대화를 열었다: 판이 다르면 409, 같으면 404다
    const other = { ...slot('scene', '막혔던 장면', '이럴 때', []), drafts: [] as WrapupDraft[] }
    const replies: [Reply, WrapupDraft[]][] = [
      [() => fail(409, 'TALK_STALE'), []],
      [() => fail(404, 'NOT_FOUND'), []],
      [() => fail(409, 'TALK_STALE'), [{ id: 'new-0', text: '새 창에서 한 말' }]],
    ]
    for (const [reply, drafts] of replies) {
      onSave = reply
      onRead = () => json(200, wrapupOf({ talk_version: 1, slots: [{ ...other, drafts }] }))
      const before = at('/question/answer').length
      await userEvent.click(saveButton(canvasElement))
      await waitFor(() => expect(at('/question/answer').length).toBeGreaterThan(before))
      await c.findByText(UNSURE)
      await expect(c.queryByText('새 창에서 한 말')).toBeNull()
      await notSaved(canvasElement)
    }
    // 못 읽어도 앞서 모른다고 한 것을 "저장하지 못했어요"로 바꾸지 않는다
    onRead = () => fail(503, 'TEXT_UNAVAILABLE')
    await userEvent.click(saveButton(canvasElement))
    await c.findByText(UNSURE)
    await notSaved(canvasElement)
    onAnswer = answered
    await userEvent.click(saveButton(canvasElement))
    await c.findByText(DONE)
  },
})

const withHidden = (hidden: 'me' | 'ai' | 'all') => () => {
  const stop = serve()
  hiddenTalk.set(hidden)
  onRead = () =>
    json(200, wrapupOf({ slots: [slot('scene', '막혔던 장면', '이럴 때', [T1, T2], ['옛 문장'])] }))
  return stop
}
const hiddenPlay = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const c = within(canvasElement)
  // 처음 그려질 때부터 가려져 있다: 드러난 글이 한 번이라도 있으면 잡는다
  let leaked = false
  const watch = new MutationObserver(() => {
    for (const el of canvasElement.querySelectorAll('[data-who=me]'))
      if (!el.querySelector('[inert]')) leaked = true
  })
  watch.observe(canvasElement, { childList: true, subtree: true })
  const show = await c.findByRole('button', { name: '다시 보기' })
  watch.disconnect()
  await expect(leaked).toBe(false)
  for (const text of [T1, T2, '옛 문장'])
    await expect(c.getByText(text).closest('[inert][aria-hidden=true]')).not.toBeNull()
  await expect(c.getAllByText('가린 말')).toHaveLength(3)
  // 못 보는 문장을 지우는 일이 없게 체크와 저장을 잠근다
  for (const input of c.getAllByRole('checkbox')) await expect(input).toBeDisabled()
  await userEvent.click(saveButton(canvasElement))
  await expect(saves()).toHaveLength(0)
  await expect(c.getByText('다시 보기를 누르면 고르고 저장할 수 있어요.')).toBeVisible()

  await userEvent.click(show)
  await expect(c.getByText(T1).closest('[inert]')).toBeNull()
  await expect(hiddenTalk.get()).toBeNull()
  await expect(c.getByRole('heading', { name: '남길 문장만 체크하면 돼요' })).toHaveFocus()
  await expect(box(canvasElement, T1)).toBeChecked()
  await userEvent.click(saveButton(canvasElement))
  await waitFor(() => expect(saves()).toHaveLength(1))
}
export const WiredHidden = meta.story({
  name: '[AC-43.19] 대화에서 전부를 가린 채 오면 내 문장이 가려져 있고 [다시 보기]로 펼친다 [AC-43.20] 가린 동안에는 고르거나 저장하지 못한다',
  render: wired,
  beforeEach: withHidden('all'),
  play: hiddenPlay,
})
export const WiredHiddenMine = meta.story({
  name: '[AC-43.19] 내 말만 가린 채 와도 내 문장이 가려져 있다 [AC-43.20] 가린 동안에는 고르거나 저장하지 못한다',
  render: wired,
  beforeEach: withHidden('me'),
  play: hiddenPlay,
})
export const WiredHiddenAi = meta.story({
  name: '[AC-43.19] AI 말만 가렸으면 이 화면에는 가릴 글이 없다',
  render: wired,
  beforeEach: withHidden('ai'),
  play: async ({ canvasElement }) => {
    const c = await ready(canvasElement)
    await expect(c.getByText(T1).closest('[inert]')).toBeNull()
    await expect(c.queryByRole('button', { name: '다시 보기' })).toBeNull()
    await expect(box(canvasElement, T1)).toBeEnabled()
  },
})
// 가린 모습을 찍는 곳
export const Covered = meta.story({
  name: '[AC-43.19] 가린 모습 — 표시와 칸 이름은 보인다',
  args: {
    covered: true,
    slots: [
      slot('scene', '막혔던 장면', '이럴 때', [T1, { text: T2, skipped: true }], ['옛 문장']),
      ...SLOTS.slice(1),
    ],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('넘긴 이야기')).toBeVisible()
    await expect(c.getByText('저장한 문장')).toBeVisible()
  },
})

export const WiredDropped = meta.story({
  name: '[AC-43.15] 다른 창이 고른 초안만 뺐으면 남은 초안을 다시 보여 고르게 한다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = await ready(canvasElement)
    for (const input of c.getAllByRole('checkbox').slice(1)) await userEvent.click(input)
    onSave = () => fail(409, 'TALK_STALE')
    const [scene, ...rest] = SLOTS
    const slots = [{ ...scene, drafts: scene.drafts.slice(1) }, ...rest]
    onRead = () => json(200, wrapupOf({ talk_version: 6, slots }))
    await userEvent.click(saveButton(canvasElement))
    await c.findByText(STALE)
    await expect(c.queryByText(T1)).toBeNull()
    await expect(box(canvasElement, T2)).not.toBeChecked()
  },
})

export const WiredStaleUnread = meta.story({
  name: '[AC-43.14] 다른 창이 바꿨는데 다시 불러오지도 못하면 옛 내용과 체크를 그대로 둔다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    await ready(canvasElement)
    onSave = () => fail(409, 'ANSWER_STALE')
    onRead = () => fail(503, 'TEXT_UNAVAILABLE')
    await dropAndSave(canvasElement)
    await within(canvasElement).findByText('저장하지 못했어요.')
    await notSaved(canvasElement)
  },
})

const headerBottom = () => document.querySelector('header')!.getBoundingClientRect().bottom
export const WiredSeen = meta.story({
  name: '[AC-43.15] 아래에서 저장을 눌러도 다시 고르라는 안내가 헤더에 가리지 않는다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = await ready(canvasElement)
    onSave = () => fail(409, 'TALK_STALE')
    const save = saveButton(canvasElement)
    // 안내가 생길 자리가 헤더 바로 밑에 걸치게 둔다
    const card = save.closest('section')!
    window.scrollBy(0, card.getBoundingClientRect().top - headerBottom() + 40)
    await userEvent.click(save)
    const title = await c.findByText(STALE)
    await waitFor(() =>
      expect(title.closest('[role=status]')!.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        headerBottom(),
      ),
    )
  },
})

// 가장 좁고 낮은 휴대폰에서 글꼴을 120%로 키운 것
const bigFont = () => {
  const root = document.documentElement
  root.style.setProperty('font-size', '120%', 'important')
  const stop = serve()
  return () => {
    root.style.removeProperty('font-size')
    stop()
  }
}
export const WiredSmall = meta.story({
  name: '[AC-43.18] 작은 휴대폰에서 글꼴을 키워도 오류 안내와 저장 버튼이 함께 보이고, 키보드로 옮긴 체크가 아래 영역에 가리지 않는다',
  globals: mobile,
  render: wired,
  beforeEach: bigFont,
  play: async ({ canvasElement }) => {
    const c = await ready(canvasElement)
    onSave = () => Promise.reject(new TypeError('끊김'))
    await dropAndSave(canvasElement)
    const title = await c.findByText(UNSURE)
    await userEvent.click(c.getByText('자세히')) // 가장 길 때
    window.scrollTo(0, 0)
    const save = saveButton(canvasElement)
    const bar = save.closest<HTMLElement>('[data-slot=save-bar]')!
    const top = () => bar.getBoundingClientRect().top
    for (const el of [title, save]) {
      const at = el.getBoundingClientRect()
      await expect(at.top).toBeGreaterThanOrEqual(top())
      await expect(at.bottom).toBeLessThanOrEqual(window.innerHeight)
      const hit = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2)
      await expect(el.contains(hit)).toBe(true)
    }
    for (const input of c.getAllByRole('checkbox')) {
      input.focus()
      const at = input.getBoundingClientRect()
      await expect(at.top).toBeLessThan(top())
      await expect(at.bottom).toBeGreaterThan(headerBottom())
    }
  },
})

export const WiredSeenSmall = meta.story({
  name: '[AC-43.15] 작은 휴대폰에서 글꼴을 키워도 다시 고르라는 안내가 아래 영역에 가리지 않는다',
  globals: mobile,
  render: wired,
  beforeEach: bigFont,
  play: async ({ canvasElement }) => {
    const c = await ready(canvasElement)
    onSave = () => fail(409, 'TALK_STALE')
    window.scrollTo(0, 0)
    const save = saveButton(canvasElement)
    await userEvent.click(save)
    const title = await c.findByText(STALE)
    const bar = save.closest<HTMLElement>('[data-slot=save-bar]')!
    await waitFor(() => {
      const at = title.closest('[role=status]')!.getBoundingClientRect()
      expect(at.top).toBeGreaterThanOrEqual(headerBottom())
      expect(at.bottom).toBeLessThanOrEqual(bar.getBoundingClientRect().top)
    })
  },
})

export const WiredStale = meta.story({
  name: '[AC-43.15] 다른 창이 먼저 바꿨으면 다시 불러와 고르게 한다 [AC-43.14] 바꾼 체크는 남고 새 초안은 체크돼 온다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = await ready(canvasElement)
    const fresh = [slot('scene', '막혔던 장면', '이럴 때', [T1, T2, '다른 창에서 한 말이에요.'])]
    onSave = () => fail(409, 'TALK_STALE')
    onRead = () => json(200, wrapupOf({ talk_version: 7, slots: fresh }))
    await dropAndSave(canvasElement)
    const title = await c.findByText(STALE)
    await waitFor(() => expect(title.closest('[role=status]')).toHaveFocus())
    await expect(box(canvasElement, '다른 창에서 한 말이에요.')).toBeChecked()
    await notSaved(canvasElement)
    await expect(saves()).toHaveLength(1)
    await userEvent.click(saveButton(canvasElement))
    await waitFor(() => expect(saves()).toHaveLength(2))
    await expect(saves()[1].body.talk_version).toBe(7)
  },
})

export const WiredPending = meta.story({
  name: '[AC-43.16] 답을 기다리는 중이면 지워지지 않았다고 알리고 잠시 뒤 다시 불러온다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = await ready(canvasElement)
    onSave = () => fail(409, 'PENDING_REPLY')
    await dropAndSave(canvasElement)
    await c.findByText(/^아무것도 지워지지 않았어요\./)
    const fresh = [...SLOTS.slice(0, 3), slot('meaning', '배운 것·다음엔', '', ['방금 한 말'])]
    onRead = () => json(200, wrapupOf({ talk_version: 6, slots: fresh }))
    await c.findByText('방금 한 말', undefined, { timeout: 6_000 })
    await c.findByText('칸에 담긴 말을 다시 불러왔어요.')
    await notSaved(canvasElement)
    await expect(saves()).toHaveLength(1)
  },
})

export const WiredOpen = meta.story({
  name: '[AC-43.2] wrapup_only로 연다 [AC-43.6] 못 열면 알리고 다시 불러온다',
  render: wired,
  beforeEach: () => {
    const stop = serve()
    onRead = () => fail(503, 'TEXT_UNAVAILABLE')
    return stop
  },
  play: async ({ canvasElement }) => {
    const retry = await within(canvasElement).findByRole('button', { name: '다시 불러오기' })
    await expect(at('/question/talk')[0]).toMatchObject({
      code: CODE,
      body: { start: 'wrapup_only' },
    })
    onRead = () => json(200, wrapupOf())
    await userEvent.click(retry)
    await ready(canvasElement)
  },
})

export const WiredNothing = meta.story({
  name: '[AC-43.6] 대화는 있는데 담긴 말이 없으면 저장 버튼 대신 없다고 알린다',
  render: wired,
  beforeEach: () => {
    const stop = serve()
    onRead = () => json(200, wrapupOf({ slots: [slot('scene', '막혔던 장면', '이럴 때', [])] }))
    return stop
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText('지금은 정리할 말이 없어요.')
  },
})

export const WiredNoQuestion = meta.story({
  name: '[AC-43.1] 고른 문항 없이 열면 질문 리스트로 보내고 대화를 열지 않는다',
  render: wired,
  beforeEach: () => serve(null),
  play: async () => {
    await waitFor(() => expect(getRouter().replace).toHaveBeenCalledWith('/'))
    await expect(at('/question/talk')).toHaveLength(0)
  },
})

export const WiredRetired = meta.story({
  name: '[AC-43.5] 은퇴 문항이거나 아직 모르면 새로 열린 대화로 가는 버튼을 보이지 않는다',
  render: wired,
  beforeEach: () => {
    const stop = serve()
    onOpen = () => talkOf('ai')
    onQuestions = () => fail(503, 'TEXT_UNAVAILABLE')
    return stop
  },
  play: async ({ canvasElement }) => {
    const c = await ready(canvasElement)
    await expect(c.queryByRole('link', { name: '이어서 이야기하기' })).toBeNull()
  },
})

export const WiredRetiredMine = meta.story({
  name: '[AC-43.5] 질문 리스트가 은퇴 문항이라고 하면 이야기하러 가는 버튼이 없다',
  render: wired,
  beforeEach: () => {
    const stop = serve()
    onOpen = () => talkOf('ai')
    const questions = RESTING.questions.map((q) =>
      q.code === CODE ? { ...q, retired_mine: true } : q,
    )
    onQuestions = () => json(200, { ...RESTING, questions })
    return stop
  },
  play: async ({ canvasElement }) => {
    const c = await ready(canvasElement)
    await c.findByRole('heading', { name: HEAD.question.title })
    await expect(c.queryByRole('link', { name: '이어서 이야기하기' })).toBeNull()
  },
})

// 접속을 끝내므로 맨 뒤에 둔다
export const WiredExpired = meta.story({
  name: '[AC-43.6] 저장하다 로그인이 끝났으면 로그인 안내로 보내고 글을 화면에서 지운다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    await ready(canvasElement)
    onSave = () => new Response(null, { status: 401 })
    await userEvent.click(saveButton(canvasElement))
    await waitFor(() =>
      expect(getRouter().replace).toHaveBeenCalledWith('/logged-out?state=expired'),
    )
    await expect(within(canvasElement).queryByText(T1)).toBeNull()
  },
})

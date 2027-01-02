import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getRouter } from '@storybook/nextjs-vite/navigation.mock'
import { useState } from 'react'
import { expect, fireEvent, fn, userEvent, waitFor, within } from 'storybook/test'

import Page from '@/app/talk/page'
import { TalkProblem, TalkView, type Head, type TalkViewProps } from '@/app/talk/talk-view'
import { Toaster } from '@/components/ui/sonner'
import { AI_TRANSFER } from '@/lib/ai-transfer'
import { IDLE_KEY } from '@/lib/idle'
import { HELP_LINES, type Message, type Talk, type Turn } from '@/lib/talk'
import { clearTalkTab, pickQuestion } from '@/lib/talk-tab'

import preview from '../.storybook/preview'

import { AppShellView } from './app-shell'
import { RESTING } from './question-list.fixture'

// SC-06 — docs/spec/37-talk-screen.md. 위쪽은 그리기(시안 캡처 03-01~03-05와 같은 상태),
// 아래쪽(Wired…)은 가짜 서버로 로그인 가드·열기·보내기 배선까지 본다.
// 글은 시안 sc06.html의 합성 각본이다(D-048-4).
const CODE = 'learning_struggle'
const HEAD: Head = {
  question: {
    title: '프로그래밍을 공부하다 가장 막혔던 때는 언제였나요?',
    area: 'B',
    road_order: 5,
  },
  status: '작성 중',
}
const me = (text: string): Message => ({ role: 'student', kind: null, text })
const ai = (text: string, kind = 'question'): Message => ({ role: 'ai', kind, text })

const Q1 = ai(
  '프로그래밍을 공부하다 막혔던 때 하나만 떠올려 볼까요? 수업 과제 에러 하나여도 괜찮아요.',
  'prepared',
)
const M1 = me('2학년 1학기 자바 수업에서 도서 대출 프로그램 과제를 할 때요.')
const M2 = me('실행하면 계속 NullPointerException이 났어요.')
const Q2 = ai('에러 이름이 있으니 장면이 보여요. 처음엔 뭘 해 봤어요?')
const M3 = me('에러 메시지 줄 번호부터 보고, 변수마다 println을 찍어 봤어요.')
const RECAP = ai(
  `여기까지 들은 말을 모아 볼게요. ‘${M1.text}’ · ‘${M3.text}’. 더 떠오르는 게 있으면 편하게 이어 적어 주세요.`,
  'mid_recap',
)
const M4 = me('선배가 알려 준 방법은 다 안 돼서 결국 혼자 찾았어요.')
const M5 = me('대출 목록을 만들기 전에 꺼내 쓰고 있던 걸 찾았어요.')
const Q3 = ai('println부터 해 본 건 왜였어요?')
const M6 = me('디버거도 있었는데, 아직 쓸 줄 몰라서 제일 확실한 println부터 했어요.')

const LABELS = [
  ['scene', '막혔던 장면'],
  ['action', '풀려고 내가 한 일'],
  ['reason', '그 방법을 고른 이유'],
  ['meaning', '배운 것·다음엔'],
] as const
const slots = (...said: Message[][]) =>
  LABELS.map(([key, label], i) => ({
    key,
    label,
    order: i + 1,
    closed: null,
    drafts: (said[i] ?? []).map((m, n) => ({ id: `${key}-${n}`, text: m.text })),
  }))
const talkOf = (patch: Partial<Talk> = {}): Talk => ({
  kind: 'explore',
  asking: 'scene',
  version: 1,
  messages: [Q1],
  slots: slots(),
  ...patch,
})
const BASE = [Q1, M1, M2, Q2, M3, RECAP, M4, M5, Q3]
const TALKING = talkOf({
  asking: 'reason',
  messages: BASE,
  slots: slots([M1, M2], [M3, M4, M5]),
})

const meta = preview.meta({
  title: 'Screens/SC-06 대화',
  component: TalkView,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/talk' } },
  },
  args: {
    head: HEAD,
    talk: TALKING,
    text: '',
    onText: fn(),
    onSend: fn(),
    onWrapup: fn(),
    onHide: fn(),
  },
  render: (args) => <Shown {...args} />,
})

// 입력은 쓰는 대로 보여야 하므로 글만 들고 있는다
function Shown(args: TalkViewProps) {
  const [text, setText] = useState(args.text)
  const [hidden, setHidden] = useState(args.hidden)
  return (
    <AppShellView onLogout={fn()} focus>
      <TalkView
        {...args}
        hidden={hidden}
        onHide={setHidden}
        text={text}
        onText={(next) => {
          args.onText(next)
          setText(next)
        }}
      />
    </AppShellView>
  )
}

const mobile = { viewport: { value: 'mobile1' } }
const input = (root: HTMLElement) =>
  within(root).getByRole<HTMLTextAreaElement>('textbox', { name: '교수님에게 보낼 말' })
const panel = (root: HTMLElement) => within(within(root).getByRole('complementary'))

// ---------- 그리기: 캡처 03-01 ~ 03-05 ----------
export const First = meta.story({
  name: '03-01 첫 물음 [AC-37.12] 첫 물음 하나와 빈 칸 네 개, 지금 묻는 칸 하나가 보인다',
  args: { talk: talkOf(), head: { ...HEAD, status: '미작성' } },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { level: 1 })).toHaveTextContent(HEAD.question.title)
    await expect(panel(canvasElement).getAllByText('비어 있어요')).toHaveLength(4)
    await expect(panel(canvasElement).getAllByText('지금 묻는 중')).toHaveLength(1)
    // 담긴 말이 없으면 정리로 갈 수 없다
    await userEvent.click(c.getByRole('button', { name: '여기까지 정리하기' }))
    await expect(args.onWrapup).not.toHaveBeenCalled()
  },
})

export const TalkingNow = meta.story({
  name: '03-02 대화 중 [AC-37.12] 담긴 칸이 반짝이고 읽는 도구에는 글로 알린다 [AC-37.18] 말마다 누구 말인지 표시가 있다',
  args: { flash: ['action'] },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(canvasElement.querySelectorAll('[data-flash]')).toHaveLength(1)
    await expect(c.getByText('‘풀려고 내가 한 일’ 칸에 내 말을 담았어요.')).toBeInTheDocument()
    await expect(panel(canvasElement).getByText('3문장')).toBeVisible()
    const log = c.getByRole('log')
    // 학생이 한 말은 어디에 있든 data-who="me" 안에 있다 — 가리기(#217)가 이것만 보고 가린다
    for (const text of [M1.text, M2.text, M3.text, M4.text, M5.text]) {
      for (const el of c.getAllByText((_, node) => node?.textContent?.includes(text) ?? false)) {
        const leaf = el.childElementCount === 0
        if (leaf) await expect(el.closest('[data-who]')).toHaveAttribute('data-who', 'me')
      }
    }
    await expect(within(log).getByText(Q3.text).closest('[data-who]')).toHaveAttribute(
      'data-who',
      'ai',
    )
    // 맨 아래가 보인다
    await waitFor(() =>
      expect(log.scrollTop + log.clientHeight).toBeGreaterThanOrEqual(log.scrollHeight - 1),
    )
  },
})

export const MidRecap = meta.story({
  name: '03-03 중간 정리 [AC-37.13] 내 말이 따옴표째 한 줄씩 보인다 [AC-37.19] 물음이 없으면 비어 있는 첫 칸이 지금이다',
  args: {
    talk: talkOf({
      asking: null,
      messages: [Q1, M1, M2, Q2, M3, RECAP],
      slots: slots([M1, M2], [M3]),
    }),
    flash: ['action'],
  },
  play: async ({ canvasElement }) => {
    const quotes = within(within(canvasElement).getByRole('log')).getAllByRole('listitem')
    await expect(quotes.map((q) => q.textContent)).toEqual([`‘${M1.text}’`, `‘${M3.text}’`])
    await expect(panel(canvasElement).getByText('지금 묻는 중').closest('li')).toHaveTextContent(
      '그 방법을 고른 이유',
    )
  },
})

export const Chips = meta.story({
  name: '03-04 보기 칩 [AC-37.14] 누르면 입력창에 들어가기만 하고, 쓰던 글은 지우지 않는다',
  args: {
    talk: talkOf({
      asking: 'scene',
      messages: [
        Q1,
        me('과제요'),
        ai('어떤 과제였어요?'),
        me('자바요'),
        {
          ...ai('그 과제에서 어디가 제일 막혔어요? 가까운 걸 골라도 돼요.'),
          chips: ['에러가 안 없어졌어요', '뭘 해야 할지 몰랐어요', '시간이 모자랐어요'],
        },
      ],
      slots: slots([me('과제요'), me('자바요')]),
    }),
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: '에러가 안 없어졌어요' }))
    await expect(input(canvasElement)).toHaveValue('에러가 안 없어졌어요')
    await expect(input(canvasElement)).toHaveFocus()
    await userEvent.click(c.getByRole('button', { name: '시간이 모자랐어요' }))
    await expect(input(canvasElement)).toHaveValue('에러가 안 없어졌어요 시간이 모자랐어요')
    await expect(args.onSend).not.toHaveBeenCalled()
  },
})

export const Resumed = meta.story({
  name: '03-05 이어 하던 대화 [AC-37.3] 지난 말이 그대로 보이고 지워지는 날짜를 알린다',
  args: {
    talk: talkOf({ asking: 'action', messages: [Q1, M1, M2, Q2], slots: slots([M1, M2]) }),
    resumedUntil: '12월 29일(화)',
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('note')).toHaveTextContent(
      '이어 하던 대화예요. 12월 29일(화) 밤 12시에 지워져요 (더 이야기하면 그날부터 다시 7일 남아요)',
    )
  },
})

export const Thinking = meta.story({
  name: '[AC-37.5] 답을 기다리는 동안 내 말이 바로 보이고, 보내기는 잠기고 입력창은 열려 있다',
  args: { said: M6.text, thinking: true },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByText(M6.text)).toBeVisible()
    await expect(c.getByText('생각 중이에요')).toBeInTheDocument()
    await userEvent.type(input(canvasElement), '더 쓰는 말{Enter}')
    await expect(input(canvasElement)).toHaveValue('더 쓰는 말')
    await userEvent.click(c.getByRole('button', { name: '보내기' }))
    await expect(args.onSend).not.toHaveBeenCalled()
  },
})

export const Help = meta.story({
  name: '[AC-37.13] 도움 두 줄은 이어 붙는 말풍선, 늦음 안내와 빈 말은 가운데 한 줄이다',
  args: {
    talk: talkOf({
      messages: [
        Q1,
        me(''),
        ai('답이 늦어요. 내 말은 저장됐어요.', 'delay'),
        ai(`말해 줘서 고마워요.\n${HELP_LINES.join('\n')}`, 'care'),
      ],
    }),
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    for (const line of HELP_LINES) await expect(c.getByText(line)).toBeVisible()
    await expect(c.getByText('말해 줘서 고마워요.')).toBeVisible()
    await expect(c.getByText('도움 버튼을 눌렀어요').closest('[data-who]')).toBeNull()
    await expect(c.getByText(/답이 늦어요/).closest('[data-who]')).toBeNull()
  },
})

export const Quoted = meta.story({
  name: '[AC-37.18] 이어 하기 첫마디와 되묻기 속의 내 글도 내 말로 표시한다',
  args: {
    talk: talkOf({
      messages: [
        ai(`지난번에는 막혔던 장면까지 이야기했어요. 마지막에 '${M2.text}'라고 했어요.`, 'resume'),
        ai(
          `‘${M3.text}’라고 하셨죠. 이 이야기를 조금 더 해 볼래요, 다음 이야기로 갈까요?`,
          'recap',
        ),
      ],
    }),
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    for (const text of [M2.text, M3.text])
      await expect(c.getByText(text)).toHaveAttribute('data-who', 'me')
  },
})

export const Enter = meta.story({
  name: '[AC-37.10] Enter는 보내기, Shift+Enter는 줄바꿈, 한글을 조합하는 중의 Enter는 보내지 않는다',
  play: async ({ canvasElement, args }) => {
    const box = input(canvasElement)
    await userEvent.type(box, '첫 줄{Shift>}{Enter}{/Shift}둘째 줄')
    await expect(box).toHaveValue('첫 줄\n둘째 줄')
    await fireEvent.keyDown(box, { key: 'Enter', isComposing: true })
    await fireEvent.keyDown(box, { key: 'Enter', keyCode: 229 })
    await expect(args.onSend).not.toHaveBeenCalled()
    await userEvent.type(box, '{Enter}')
    await expect(args.onSend).toHaveBeenCalledOnce()
    // 빈 글은 보내지 않는다
    await userEvent.clear(box)
    await userEvent.type(box, ' {Enter}')
    await expect(args.onSend).toHaveBeenCalledOnce()
  },
})

export const TooLong = meta.story({
  name: '[AC-37.9] 1,000자를 넘기면 글을 자르지 않고 보내기만 막는다',
  args: { text: '가'.repeat(1_001) },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('alert')).toHaveTextContent(
      '1,000자까지 쓸 수 있어요. 조금 나눠서 보내 주세요.',
    )
    await expect(c.getByText('1,001 / 1,000')).toBeVisible()
    await userEvent.type(input(canvasElement), '{Enter}')
    await userEvent.click(c.getByRole('button', { name: '보내기' }))
    await expect(args.onSend).not.toHaveBeenCalled()
    await expect(input(canvasElement).value).toHaveLength(1_001)
  },
})

export const Scope = meta.story({
  name: '[AC-37.17] AI가 보는 범위는 동의서와 같은 글이다 — 최근 대화 12마디',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'AI가 보는 범위' }))
    const box = c.getByRole('region', { name: 'AI가 보는 범위' })
    await expect(box).toBeVisible()
    await expect(box).toHaveTextContent('최근 대화 12마디')
    for (const line of [...AI_TRANSFER.sent, ...AI_TRANSFER.notSent])
      await expect(box).toHaveTextContent(line)
    // 글을 쓰던 중에도 Esc로 닫히고, 입력창의 포커스는 빼앗지 않는다. [닫기]는 연 버튼으로 돌아온다
    const opener = c.getByRole('button', { name: 'AI가 보는 범위' })
    await userEvent.click(input(canvasElement))
    await userEvent.keyboard('{Escape}')
    await expect(box).not.toBeVisible()
    await expect(input(canvasElement)).toHaveFocus()
    await userEvent.click(opener)
    await userEvent.click(within(box).getByRole('button', { name: '닫기' }))
    await expect(opener).toHaveFocus()
  },
})

export const NoActions = meta.story({
  name: '[AC-37.16] 이어지지 않은 옮기기·빼기 버튼은 보이지 않는다',
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button', { name: /옮기기|빼기/ })).toBeNull()
  },
})

export const WithActions = meta.story({
  name: '[AC-37.16] 이어지면 옮기기는 다른 칸을 고르고, 빼기는 한 번 묻는다',
  args: { onMove: fn(), onDrop: fn() },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getAllByRole('button', { name: '다른 칸으로 옮기기' })[0]!)
    const menu = await c.findByRole('menu')
    await expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((i) => i.textContent),
    ).toEqual(['풀려고 내가 한 일', '그 방법을 고른 이유', '배운 것·다음엔'])
    await userEvent.click(within(menu).getByRole('menuitem', { name: '배운 것·다음엔' }))
    await expect(args.onMove).toHaveBeenCalledExactlyOnceWith('scene-0', 'meaning')

    const drop = () => c.getAllByRole('button', { name: '이 문장 빼기' })[1]!
    await waitFor(() => expect(c.queryByRole('menu')).toBeNull())
    await userEvent.click(drop())
    const dialog = await c.findByRole('alertdialog')
    await expect(dialog).toHaveTextContent(M2.text)
    await userEvent.click(within(dialog).getByRole('button', { name: '취소' }))
    await expect(args.onDrop).not.toHaveBeenCalled()
    await waitFor(() => expect(c.queryByRole('alertdialog')).toBeNull())
    await userEvent.click(drop())
    await userEvent.click(await c.findByRole('button', { name: '칸에서 빼기' }))
    await expect(args.onDrop).toHaveBeenCalledExactlyOnceWith('scene-1')
  },
})

export const Mobile = meta.story({
  name: '09-02 휴대폰 [AC-37.15] 칸은 위 띠와 아래 시트로 가고, 시트는 화면 안쪽에 그려진다 [AC-37.10] Enter는 줄바꿈이다',
  globals: mobile,
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.queryByRole('complementary')).toBeNull()
    await userEvent.type(input(canvasElement), '한 줄{Enter}두 줄')
    await expect(args.onSend).not.toHaveBeenCalled()
    await expect(input(canvasElement)).toHaveValue('한 줄\n두 줄')
    input(canvasElement).blur()
    await userEvent.click(
      c.getByRole('button', { name: '칸에 담긴 말 2/4 · 지금: 그 방법을 고른 이유' }),
    )
    // canvasElement 안에서 찾는다 — body로 나가면 로그인 가드가 가리지 못한다
    const sheet = within(await c.findByRole('dialog', { name: '칸에 담긴 말' }))
    await expect(sheet.getByText(M5.text)).toBeVisible()
    await userEvent.click(sheet.getByRole('button', { name: '닫기' }))
    await waitFor(() => expect(c.queryByRole('dialog')).toBeNull())
  },
})

export const MobileSheet = meta.story({
  name: '휴대폰 아래 시트',
  globals: mobile,
  args: { onMove: fn(), onDrop: fn() },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: /^칸에 담긴 말/ }))
    await c.findByRole('dialog', { name: '칸에 담긴 말' })
  },
})

// ---------- 가리기(스펙 45) ----------
// 눈에 안 보이고 화면 낭독기에도 안 읽히고 초점도 안 간다
const isCovered = (el: Element) => el.closest('[aria-hidden="true"][inert]') !== null
// 다른 부품과 섞인 글도 찾게 글자 마디에서 찾는다
const textIn = (root: HTMLElement, text: string) => {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const found: Element[] = []
  while (walk.nextNode())
    if (walk.currentNode.nodeValue!.includes(text)) found.push(walk.currentNode.parentElement!)
  if (found.length === 0) throw new Error(`화면에 없는 글: ${text}`)
  return found
}
const expectCovered = async (root: HTMLElement, text: string, covered: boolean) => {
  for (const el of textIn(root, text)) await expect(isCovered(el), text).toBe(covered)
}
const inLog = (root: HTMLElement) => within(root).getByRole('log')
const inPanel = (root: HTMLElement) => within(root).getByRole('complementary')
const hide = async (root: HTMLElement, name: RegExp) => {
  await userEvent.click(within(root).getByRole('button', { name: /^대화 (가리기|펼치기)$/ }))
  const menu = await within(root).findByRole('menu')
  await userEvent.click(
    within(menu).getByRole(/다시/.test(name.source) ? 'menuitem' : 'menuitemradio', { name }),
  )
  await waitFor(() => expect(within(root).queryByRole('menu')).toBeNull())
}
const HIDING = talkOf({
  ...TALKING,
  messages: [
    ai(`지난번에는 막혔던 장면까지 이야기했어요. 마지막에 '${M2.text}'라고 했어요.`, 'resume'),
    M1,
    RECAP,
    M4,
    ai('‘혼자’ 찾았군요. 처음엔 뭘 해 봤어요?'),
  ],
})

export const HideMine = meta.story({
  name: '[AC-45.2] 내 말을 고르면 내 말과 칸의 내 문장만 가리고 AI 말은 보인다 [AC-45.8] 교수님 말 속의 내 글도 가린다',
  args: { talk: HIDING, hidden: 'me' },
  play: async ({ canvasElement }) => {
    const talk = inLog(canvasElement)
    for (const text of [M1.text, M2.text, M3.text, M4.text, '혼자'])
      await expectCovered(talk, text, true)
    for (const m of [M1, M2, M3, M4, M5]) await expectCovered(inPanel(canvasElement), m.text, true)
    await expectCovered(talk, '지난번에는 막혔던 장면까지 이야기했어요.', false)
    await expectCovered(talk, '찾았군요. 처음엔 뭘 해 봤어요?', false)
    await expectCovered(talk, '여기까지 들은 말을 모아 볼게요.', false)
  },
})

export const HideAi = meta.story({
  name: '[AC-45.3] AI 말을 고르면 AI 말만 가린다 — 말풍선은 통째로, 보기 칩은 눌리지 않는다',
  args: {
    talk: { ...HIDING, messages: [...HIDING.messages, { ...Q3, chips: ['보기 하나'] }] },
    hidden: 'ai',
  },
  play: async ({ canvasElement }) => {
    const talk = inLog(canvasElement)
    for (const text of [
      '지난번에는',
      M2.text,
      '여기까지 들은',
      '혼자’ 찾았군요',
      Q3.text,
      '보기 하나',
    ])
      await expectCovered(talk, text, true)
    await expect(within(canvasElement).queryByRole('button', { name: '보기 하나' })).toBeNull()
    for (const el of talk.querySelectorAll('[data-who="me"] p'))
      if (!el.closest('[data-who="ai"]')) await expect(isCovered(el)).toBe(false)
    await expectCovered(inPanel(canvasElement), M1.text, false)
  },
})

export const HideAll = meta.story({
  name: '[AC-45.4] 전부를 고르면 대화와 칸을 모두 가린다 [AC-45.7] 화면 낭독기에는 가린 말로만 읽히고 흐림과 덮개를 함께 쓴다',
  args: { talk: HIDING, hidden: 'all', onMove: fn(), onDrop: fn() },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    for (const el of canvasElement.querySelectorAll('[data-who] p, [data-who] li'))
      await expect(isCovered(el)).toBe(true)
    const hiddenText = textIn(inLog(canvasElement), M1.text)[0]!.closest('[inert]')!
    await expect(hiddenText.parentElement).toHaveTextContent(/가린 말$/)
    await expect(getComputedStyle(hiddenText).filter).toMatch(/^blur\(1[0-9]px\)$/)
    await expect(getComputedStyle(hiddenText).transitionDuration).toBe('0s')
    await expect(hiddenText.nextElementSibling).toHaveTextContent('가렸어요')
    // 못 보는 문장을 빼거나 옮기게 하지 않는다
    await expect(c.queryByRole('button', { name: /옮기기|빼기/ })).toBeNull()
  },
})

export const HideKeepsButtons = meta.story({
  name: '[AC-45.9] 내 말을 가리면 옮기기·빼기가 사라지고, AI 말만 가리면 남는다',
  args: { onMove: fn(), onDrop: fn(), hidden: 'ai' },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getAllByRole('button', { name: '이 문장 빼기' })).toHaveLength(5)
    await hide(canvasElement, /^내 말/)
    await expect(c.queryByRole('button', { name: /옮기기|빼기/ })).toBeNull()
  },
})

export const HideMenu = meta.story({
  name: '[AC-45.1] 키보드로 메뉴를 열어 고르고, 다시 보기로 펼친다. 고른 것이 표시된다',
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const eye = c.getByRole('button', { name: '대화 가리기' })
    await expect(eye.getBoundingClientRect().width).toBeGreaterThanOrEqual(44)
    await expect(eye.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
    eye.focus()
    await userEvent.keyboard('{Enter}')
    const menu = within(await c.findByRole('menu'))
    await expect(menu.getAllByRole('menuitemradio')).toHaveLength(3)
    await expect(menu.queryByRole('menuitem', { name: '다시 보기' })).toBeNull()
    await expect(menu.getByText('교수님 말에는 내 이야기가 남을 수 있어요.')).toBeVisible()
    await waitFor(() => expect(menu.getByRole('menuitemradio', { name: /^내 말/ })).toHaveFocus())
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    await expectCovered(inLog(canvasElement), M1.text, true)
    await waitFor(() => expect(c.getByRole('button', { name: '대화 펼치기' })).toHaveFocus())
    await userEvent.keyboard('{Enter}')
    await expect(await c.findByRole('menuitemradio', { name: '전부' })).toBeChecked()
    await userEvent.click(c.getByRole('menuitem', { name: '다시 보기' }))
    await expectCovered(inLog(canvasElement), M1.text, false)
    await waitFor(() => expect(c.getByRole('button', { name: '대화 가리기' })).toBeVisible())
  },
})

export const HideInput = meta.story({
  name: '[AC-45.10] 내 말을 가려도 쓰는 중인 글은 보이고, 입력창을 떠나면 가린다',
  args: { hidden: 'me' },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const box = input(canvasElement)
    await userEvent.type(box, '쓰는 중')
    await expect(c.queryByText('가렸어요. 누르면 보여요')).toBeNull()
    box.blur()
    await expect(await c.findByText('가렸어요. 누르면 보여요')).toBeVisible()
    await expect(getComputedStyle(box).filter).toMatch(/blur/)
    await userEvent.click(box)
    await expect(c.queryByText('가렸어요. 누르면 보여요')).toBeNull()
    await expect(box).toHaveValue('쓰는 중')
    // 키보드로 돌아와도 보인다
    box.blur()
    await c.findByText('가렸어요. 누르면 보여요')
    box.focus()
    await waitFor(() => expect(getComputedStyle(box).filter).toBe('none'))
  },
})

export const HideMobile = meta.story({
  name: '휴대폰 [AC-45.1] 눈 아이콘이 위 띠 옆에 있다 [AC-45.2] 아래 시트의 내 문장도 가린다',
  globals: mobile,
  args: { talk: HIDING, onMove: fn(), onDrop: fn() },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await hide(canvasElement, /^내 말/)
    await userEvent.click(c.getByRole('button', { name: /^칸에 담긴 말/ }))
    const sheet = await c.findByRole('dialog', { name: '칸에 담긴 말' })
    for (const m of [M1, M5]) await expectCovered(sheet, m.text, true)
    await expect(within(sheet).queryByRole('button', { name: /옮기기|빼기/ })).toBeNull()
  },
})

export const Retired = meta.story({
  name: '[AC-37.4] 물러난 문항이면 이유와 돌아가는 길을 보인다',
  render: () => (
    <AppShellView onLogout={fn()} focus>
      <TalkProblem head={HEAD} reason="retired" onRetry={fn()} />
    </AppShellView>
  ),
  play: async ({ canvasElement }) => {
    const box = within(within(canvasElement).getByRole('alert'))
    await expect(box.getByText('이 문항은 이제 새로 이야기를 시작할 수 없어요.')).toBeVisible()
    await expect(box.getByRole('link', { name: '질문 리스트로' })).toHaveAttribute('href', '/')
    await expect(box.queryByRole('button')).toBeNull()
  },
})

// ---------- 배선 ----------
type Call = { path: string; code: string | null; body: Record<string, unknown> }
const calls: Call[] = []
const sends = () => calls.filter((c) => c.path.endsWith('/turns'))
const opens = () => calls.filter((c) => c.path.endsWith('/talk'))
let onOpen: () => Response | Promise<Response>
let onTurn: (body: Record<string, unknown>) => Response | Promise<Response>
let onEdit: () => Response | Promise<Response>
const edits = () => calls.filter((c) => c.path.includes('/drafts/'))
const json = (status: number, body: unknown) => Response.json(body, { status })
const fail = (status: number, code: string) => json(status, { error: { code } })

const ANSWER: Turn = {
  reply: { kind: 'question', text: Q2.text, target_slot: 'action', chips: [] },
  placed: [{ id: 'new', slot: 'scene', text: M1.text }],
  ai_status: 'ok',
  talk: { version: 3, slots: LABELS.map(([key]) => ({ key, closed: null })) },
}

const realFetch = globalThis.fetch
// 접속은 모두 같다 — 가드는 탭에 하나라, 접속이 바뀌면 계정이 바뀐 것으로 보고 고른 문항을 지운다
const csrfToken = 'test'
function serve(code: string | null = CODE) {
  calls.length = 0
  onOpen = () => json(201, { talk: talkOf() })
  onTurn = () => json(200, ANSWER)
  onEdit = () => json(200, {})
  let alive = true
  localStorage.setItem(IDLE_KEY, String(Date.now()))
  if (code) pickQuestion(code)
  globalThis.fetch = (async (at: RequestInfo | URL, init?: RequestInit) => {
    const path = String(at instanceof Request ? at.url : at)
    if (!path.includes('/api/v2/')) return realFetch(at, init)
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    calls.push({ path, code: new Headers(init?.headers).get('x-question-code'), body })
    const reply = path.endsWith('/turns')
      ? await onTurn(body)
      : path.includes('/drafts/')
        ? await onEdit()
        : path.endsWith('/question/talk')
          ? await onOpen()
          : path.endsWith('/questions')
            ? json(200, RESTING)
            : alive
              ? json(200, { loggedIn: true, consent: 'current', csrfToken })
              : new Response(null, { status: 401 })
    if (reply.status === 401) alive = false
    return reply
  }) as typeof fetch
  return () => {
    globalThis.fetch = realFetch
    localStorage.removeItem(IDLE_KEY)
    clearTalkTab()
  }
}
// 앱과 같은 60초 — 0이면 무효로 만들지 않아도 늘 다시 읽어 AC-37.20을 시험하지 못한다
const newClient = () => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } })
const lateClient = newClient()
function Wired({ client: given }: { client?: QueryClient }) {
  const [client] = useState(() => given ?? newClient())
  const [open, setOpen] = useState(true)
  return (
    <QueryClientProvider client={client}>
      {/* 다른 화면에 다녀오는 것을 흉내 낸다 */}
      <button type="button" className="sr-only" onClick={() => setOpen(!open)}>
        화면 바꾸기
      </button>
      {open && <Page />}
      <Toaster />
    </QueryClientProvider>
  )
}
const wired = () => <Wired />
const ready = async (root: HTMLElement) => {
  await within(root).findByText(Q1.text)
  return input(root)
}
const log = (root: HTMLElement) => within(within(root).getByRole('log'))

export const WiredSend = meta.story({
  name: '[AC-37.5] 보내면 바로 보이고 답과 함께 칸이 찬다 [AC-37.1] 주소에 문항 코드가 없다 [AC-37.7] 글을 저장소에 쓰지 않는다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    let answer = () => {}
    onTurn = () => new Promise((done) => (answer = () => done(json(200, ANSWER))))
    const box = await ready(canvasElement)
    await userEvent.type(box, `${M1.text}{Enter}`)
    await expect(log(canvasElement).getByText(M1.text)).toBeVisible()
    await expect(box).toHaveValue('')
    await expect(c.getByText('생각 중이에요')).toBeInTheDocument()
    await waitFor(() => expect(sends()).toHaveLength(1))
    const stored = JSON.stringify([{ ...localStorage }, { ...sessionStorage }])
    await expect(stored).not.toContain(M1.text)
    answer()
    await c.findByText(Q2.text)
    await expect(log(canvasElement).getAllByText(M1.text)).toHaveLength(1)
    await expect(panel(canvasElement).getByText(M1.text)).toBeVisible()
    await expect(c.queryByText('생각 중이에요')).toBeNull()
    await expect(sends()[0]).toMatchObject({
      code: CODE,
      body: { talk_version: 1, text: M1.text },
    })
    await expect([location.href, ...calls.map((x) => x.path)].join()).not.toContain(CODE)
  },
})

export const WiredWrapup = meta.story({
  name: '[AC-43.1] [여기까지 정리하기]를 누르면 정리 확인 화면으로 간다',
  render: wired,
  beforeEach: () => {
    const stop = serve()
    onOpen = () => json(200, { talk: TALKING })
    return stop
  },
  play: async ({ canvasElement }) => {
    await ready(canvasElement)
    await userEvent.click(panel(canvasElement).getByRole('button', { name: '여기까지 정리하기' }))
    await expect(getRouter().push).toHaveBeenCalledWith('/wrapup')
  },
})

export const WiredFailed = meta.story({
  name: '[AC-37.7] 보내기에 실패하면 쓴 글이 입력창으로 돌아온다 [AC-37.6] 그대로 다시 보내면 같은 번호, 고치면 새 번호다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    onTurn = () => new Response(null, { status: 500 })
    const box = await ready(canvasElement)
    await userEvent.type(box, '막혔던 이야기{Enter}')
    await c.findByText('답을 받지 못했어요.')
    await expect(c.getByText(/두 번 남지 않아요/)).toBeVisible()
    await expect(box).toHaveValue('막혔던 이야기')
    await expect(log(canvasElement).queryByText('막혔던 이야기')).toBeNull()
    await userEvent.type(box, '{Enter}')
    await waitFor(() => expect(sends()).toHaveLength(2))
    await waitFor(() => expect(box).toHaveValue('막혔던 이야기'))
    await userEvent.type(box, '예요')
    // 고친 글은 새 말로 나간다 → 두 번 남지 않는다고 말하지 않는다
    await expect(c.queryByText(/두 번 남지 않아요/)).toBeNull()
    await userEvent.type(box, '{Enter}')
    await waitFor(() => expect(sends()).toHaveLength(3))
    const ids = sends().map((x) => x.body.client_send_id)
    await expect(ids[1]).toBe(ids[0])
    await expect(ids[2]).not.toBe(ids[0])
  },
})

export const WiredStale = meta.story({
  name: '[AC-37.8] 다른 창이 먼저 바꿨으면 대화를 다시 불러오고 쓴 글은 남긴다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const box = await ready(canvasElement)
    onTurn = () => fail(409, 'TALK_STALE')
    onOpen = () => json(200, { talk: talkOf({ version: 3, messages: [Q1, M1, Q2] }) })
    await userEvent.type(box, '내가 쓴 말{Enter}')
    await c.findByText('대화가 그사이 바뀌어서 최신 내용으로 다시 불러왔어요.')
    await expect(c.getByText(Q2.text)).toBeVisible()
    await expect(box).toHaveValue('내가 쓴 말')
  },
})

export const WiredGone = meta.story({
  name: '[AC-37.8] 대화가 지워졌으면 새 대화를 열고, 보내지 않은 글은 입력창에 남긴다',
  render: wired,
  beforeEach: () => {
    const stop = serve()
    onOpen = () => json(200, { talk: TALKING })
    return stop
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const box = await ready(canvasElement)
    onTurn = () => fail(404, 'NOT_FOUND')
    onOpen = () => json(201, { talk: talkOf() })
    await userEvent.type(box, '내가 쓴 말{Enter}')
    await c.findByText('이어 하던 대화가 지워져서 방금 쓴 글은 보내지 않았어요.')
    await expect(c.queryByText(Q3.text)).toBeNull()
    await expect(box).toHaveValue('내가 쓴 말')
  },
})

export const WiredDropped = meta.story({
  name: '[AC-37.8] 답이 버려졌는데 다시 불러오기까지 실패하면 옛 대화를 보이지 않고 알린다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const box = await ready(canvasElement)
    onTurn = () => json(200, { ...ANSWER, reply: null, placed: [] })
    onOpen = () => new Response(null, { status: 503 })
    await userEvent.type(box, `${M1.text}{Enter}`)
    const retry = await c.findByRole('button', { name: '다시 불러오기' })
    await expect(c.getByRole('alert')).toHaveTextContent('내 글은 그대로 있어요.')
    onOpen = () => json(200, { talk: talkOf({ version: 3, messages: [Q1, M1, Q2] }) })
    await userEvent.click(retry)
    await ready(canvasElement)
    await expect(log(canvasElement).getAllByText(M1.text)).toHaveLength(1)
  },
})

export const WiredPending = meta.story({
  name: '[AC-37.7] 앞 말의 답을 기다리는 중이면 알리고 쓴 글을 남긴다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const box = await ready(canvasElement)
    onTurn = () => fail(409, 'PENDING_REPLY')
    await userEvent.type(box, '내가 쓴 말{Enter}')
    await c.findByText('앞 말에 답하는 중이에요. 잠시 뒤 다시 보내 주세요.')
    await expect(box).toHaveValue('내가 쓴 말')
  },
})

export const WiredLeave = meta.story({
  name: '[AC-37.5] 보내는 중에 다른 화면에 다녀와도 내 말과 생각 중이 보이고 보내기는 잠긴다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    let answer = () => {}
    onTurn = () => new Promise((done) => (answer = () => done(json(200, ANSWER))))
    await userEvent.type(await ready(canvasElement), `${M1.text}{Enter}`)
    await waitFor(() => expect(sends()).toHaveLength(1))
    const leave = c.getByRole('button', { name: '화면 바꾸기' })
    await userEvent.click(leave)
    await userEvent.click(leave)
    const box = await ready(canvasElement)
    await waitFor(() => expect(opens()).toHaveLength(2))
    await expect(log(canvasElement).getByText(M1.text)).toBeVisible()
    await userEvent.type(box, '다음 말{Enter}')
    await expect(sends()).toHaveLength(1)
    answer()
    await c.findByText(Q2.text)
    await expect(log(canvasElement).getAllByText(M1.text)).toHaveLength(1)
    await expect(box).toHaveValue('다음 말')
  },
})

export const WiredFresh = meta.story({
  name: '[AC-37.7] 대화를 새로 읽었으면 앞의 실패 안내는 사라지고 쓴 글은 남는다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    onTurn = () => new Response(null, { status: 500 })
    await userEvent.type(await ready(canvasElement), '막혔던 이야기{Enter}')
    await c.findByText('답을 받지 못했어요.')
    const leave = c.getByRole('button', { name: '화면 바꾸기' })
    await userEvent.click(leave)
    await userEvent.click(leave)
    await waitFor(() => expect(c.queryByText('답을 받지 못했어요.')).toBeNull())
    await expect(await ready(canvasElement)).toHaveValue('막혔던 이야기')
  },
})

export const WiredKeep = meta.story({
  name: '[AC-37.7] 쓰던 글은 다른 화면에 다녀와도 남는다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.type(await ready(canvasElement), '쓰던 글')
    const leave = c.getByRole('button', { name: '화면 바꾸기' })
    await userEvent.click(leave)
    await expect(c.queryByRole('log')).toBeNull()
    await userEvent.click(leave)
    await expect(await ready(canvasElement)).toHaveValue('쓰던 글')
  },
})

export const WiredForget = meta.story({
  name: '[AC-37.20] 이야기하고 나가면 질문 리스트 자료를 다시 읽는다 — 방금 한 이야기가 미작성으로 보이지 않게',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const lists = () => calls.filter((x) => x.path.endsWith('/questions')).length
    await userEvent.type(await ready(canvasElement), '한 말{Enter}')
    await c.findByText(Q2.text)
    const before = lists()
    const leave = c.getByRole('button', { name: '화면 바꾸기' })
    await userEvent.click(leave)
    await userEvent.click(leave)
    await ready(canvasElement)
    await waitFor(() => expect(lists()).toBe(before + 1))
  },
})

export const WiredResumed = meta.story({
  name: '[AC-37.3] 이어 하던 대화면 지워지는 날짜를 보이고, 한마디 보내면 사라진다',
  render: wired,
  beforeEach: () => {
    const stop = serve()
    onOpen = () => json(200, { talk: talkOf({ messages: [Q1, M1, Q2] }) })
    return stop
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const box = await ready(canvasElement)
    await waitFor(() =>
      expect(c.getByRole('note')).toHaveTextContent(/이어 하던 대화예요\. .+ 밤 12시에 지워져요/),
    )
    onTurn = () => json(200, { ...ANSWER, reply: { ...ANSWER.reply!, text: Q3.text }, placed: [] })
    await userEvent.type(box, '더 할 말{Enter}')
    await c.findByText(Q3.text)
    await expect(c.queryByRole('note')).toBeNull()
  },
})

export const WiredWaiting = meta.story({
  name: '[AC-37.11] 답 없이 남은 말이 있으면 생각 중을 보이고 다시 읽어 답을 가져온다',
  render: wired,
  beforeEach: () => {
    const stop = serve()
    onOpen = () => json(200, { talk: talkOf({ messages: [Q1, M1] }) })
    return stop
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await ready(canvasElement)
    await expect(c.getByText('생각 중이에요')).toBeInTheDocument()
    onOpen = () => json(200, { talk: talkOf({ version: 3, messages: [Q1, M1, Q2] }) })
    await c.findByText(Q2.text, undefined, { timeout: 4_000 })
    await expect(c.queryByText('생각 중이에요')).toBeNull()
  },
})

export const WiredOpenFailed = meta.story({
  name: '[AC-37.4] 대화를 못 열면 알리고, 다시 불러오면 열린다',
  render: wired,
  beforeEach: () => {
    const stop = serve()
    onOpen = () => new Response(null, { status: 503 })
    return stop
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const retry = await c.findByRole('button', { name: '다시 불러오기' })
    onOpen = () => json(201, { talk: talkOf() })
    await userEvent.click(retry)
    await ready(canvasElement)
  },
})

export const WiredNoQuestion = meta.story({
  name: '[AC-37.1] 고른 문항 없이 열면 질문 리스트로 보내고 대화를 열지 않는다',
  render: wired,
  beforeEach: () => serve(null),
  play: async () => {
    await waitFor(() => expect(getRouter().replace).toHaveBeenCalledWith('/'))
    await expect(opens()).toHaveLength(0)
  },
})

// ---------- 옮기기·빼기(스펙 40) ----------
const editing = () => {
  const stop = serve()
  onOpen = () => json(200, { talk: talkOf({ messages: [Q1, M1, Q2], slots: slots([M1, M2]) }) })
  return stop
}
const slotOf = (root: HTMLElement, label: string) =>
  within(
    panel(root)
      .getByRole('heading', { name: new RegExp(label) })
      .closest('li')!,
  )
const moveFirst = async (root: HTMLElement) => {
  await userEvent.click(panel(root).getAllByRole('button', { name: '다른 칸으로 옮기기' })[0]!)
  await userEvent.click(await within(root).findByRole('menuitem', { name: '배운 것·다음엔' }))
}
const dropFirst = async (root: HTMLElement) => {
  await userEvent.click(panel(root).getAllByRole('button', { name: '이 문장 빼기' })[0]!)
  await userEvent.click(await within(root).findByRole('button', { name: '칸에서 빼기' }))
}

export const WiredMove = meta.story({
  name: '[AC-40.19] 옮기면 서버의 대화를 다시 읽어 칸을 바꾸고, 바뀐 판으로 다음 말을 보낸다',
  render: wired,
  beforeEach: editing,
  play: async ({ canvasElement }) => {
    const box = await ready(canvasElement)
    onOpen = () =>
      json(200, {
        talk: talkOf({
          version: 2,
          messages: [Q1, M1, Q2],
          slots: slots([M2], [], [], [M1]),
        }),
      })
    await moveFirst(canvasElement)
    await waitFor(() =>
      expect(slotOf(canvasElement, '배운 것·다음엔').getByText(M1.text)).toBeVisible(),
    )
    await expect(slotOf(canvasElement, '막혔던 장면').queryByText(M1.text)).toBeNull()
    await expect(within(canvasElement).getByRole('note')).toBeVisible() // 지워지는 날짜 줄
    await expect(edits()).toMatchObject([
      { code: CODE, body: { draft_id: 'scene-0', slot_key: 'meaning' } },
    ])
    await userEvent.type(box, '다음 말{Enter}')
    await waitFor(() => expect(sends()).toHaveLength(1))
    await expect(sends()[0]!.body.talk_version).toBe(2)
  },
})

export const WiredDrop = meta.story({
  name: '[AC-40.14] 빼면 칸과 첫마디의 인용이 함께 사라지고, 나가면 질문 리스트를 다시 읽는다',
  render: wired,
  beforeEach: () => {
    const stop = editing()
    const line = ai(
      `지난번에는 막혔던 장면까지 이야기했어요. 마지막에 '${M1.text}'라고 했어요.`,
      'resume',
    )
    onOpen = () => json(200, { talk: talkOf({ messages: [line, Q1], slots: slots([M1]) }) })
    return stop
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await ready(canvasElement)
    const lists = calls.filter((x) => x.path.endsWith('/questions')).length
    const line = ai('지난번에는 막혔던 장면까지 이야기했어요.', 'resume')
    onOpen = () => json(200, { talk: talkOf({ version: 2, messages: [line, Q1] }) })
    await dropFirst(canvasElement)
    await waitFor(() => expect(c.queryByRole('alertdialog')).toBeNull())
    await waitFor(() => expect(canvasElement).not.toHaveTextContent(M1.text))
    await expect(edits()).toMatchObject([{ code: CODE, body: { draft_ids: ['scene-0'] } }])
    const leave = c.getByRole('button', { name: '화면 바꾸기' })
    await userEvent.click(leave)
    await userEvent.click(leave)
    await waitFor(() =>
      expect(calls.filter((x) => x.path.endsWith('/questions'))).toHaveLength(lists + 1),
    )
  },
})

export const WiredEditLost = meta.story({
  name: '[AC-40.20] 응답이 끊기면 대화를 다시 읽어 실제 결과를 보인다',
  render: wired,
  beforeEach: editing,
  play: async ({ canvasElement }) => {
    await ready(canvasElement)
    onEdit = () => Promise.reject(new TypeError('끊김'))
    onOpen = () => json(200, { talk: talkOf({ version: 2, messages: [Q1, M1, Q2] }) })
    await dropFirst(canvasElement)
    await within(canvasElement).findByText('연결이 끊겨서 대화를 최신 내용으로 다시 불러왔어요.')
    await expect(panel(canvasElement).queryByText(M1.text)).toBeNull()
  },
})

export const WiredEditRace = meta.story({
  name: '[AC-40.19] 먼저 떠난 다시 읽기가 늦게 와도 뺀 문장이 되살아나지 않는다',
  render: wired,
  beforeEach: editing,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const box = await ready(canvasElement)
    // 보낸 말의 답이 버려져 대화를 다시 읽는데, 이 읽기가 늦다
    let late = () => {}
    const old = talkOf({ version: 3, messages: [Q1, M1, Q2], slots: slots([M1, M2]) })
    onTurn = () => json(200, { ...ANSWER, reply: null, placed: [] })
    onOpen = () => new Promise((done) => (late = () => done(json(200, { talk: old }))))
    await userEvent.type(box, '다음 말{Enter}')
    await waitFor(() => expect(opens()).toHaveLength(2))
    onOpen = () =>
      json(200, { talk: talkOf({ version: 4, messages: [Q1, M1, Q2], slots: slots([M2]) }) })
    await dropFirst(canvasElement)
    await waitFor(() => expect(edits()).toHaveLength(1))
    await new Promise((done) => setTimeout(done, 300))
    late()
    await waitFor(() => expect(c.queryByText('생각 중이에요')).toBeNull())
    await new Promise((done) => setTimeout(done, 300))
    await expect(panel(canvasElement).queryByText(M1.text)).toBeNull()
    await expect(panel(canvasElement).getByText(M2.text)).toBeVisible()
  },
})

const leaveClient = newClient()
export const WiredEditLeave = meta.story({
  name: '[AC-40.19] 빼기가 끝나기 전에 질문 리스트로 가도 그 자료를 다시 무효로 만든다',
  render: () => <Wired client={leaveClient} />,
  beforeEach: editing,
  play: async ({ canvasElement }) => {
    await ready(canvasElement)
    let finish = () => {}
    onEdit = () => new Promise((done) => (finish = () => done(json(200, {}))))
    await dropFirst(canvasElement)
    await waitFor(() => expect(edits()).toHaveLength(1))
    await userEvent.click(within(canvasElement).getByRole('button', { name: '화면 바꾸기' }))
    const list = () =>
      leaveClient
        .getQueryCache()
        .getAll()
        .find((q) => q.queryKey.includes('questions'))!
    // 질문 리스트가 막 새로 읽은 것과 같다
    leaveClient.setQueryData(list().queryKey, RESTING)
    await expect(list().state.isInvalidated).toBe(false)
    finish()
    await waitFor(() => expect(list().state.isInvalidated).toBe(true))
  },
})

export const WiredEditFailed = meta.story({
  name: '[AC-40.20] 빼지 못하면 문장을 그대로 두고 알린다. 이미 없는 문장이면 다시 불러온다',
  render: wired,
  beforeEach: editing,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const box = await ready(canvasElement)
    await userEvent.type(box, '쓰던 글')
    onEdit = () => new Response(null, { status: 503 })
    await dropFirst(canvasElement)
    await c.findByText('문장을 빼지 못했어요. 잠시 뒤 다시 눌러 주세요.')
    await expect(panel(canvasElement).getByText(M1.text)).toBeVisible()
    await waitFor(() => expect(c.queryByRole('alertdialog')).toBeNull())
    onEdit = () => fail(404, 'NOT_FOUND')
    onOpen = () => json(200, { talk: talkOf({ version: 2, messages: [Q1, M1, Q2] }) })
    await dropFirst(canvasElement)
    await c.findByText('대화가 그사이 바뀌어서 최신 내용으로 다시 불러왔어요.')
    await expect(panel(canvasElement).queryByText(M1.text)).toBeNull()
    await expect(box).toHaveValue('쓰던 글')
  },
})

// ---------- 가리기 배선(스펙 45) ----------
export const WiredHide = meta.story({
  name: '[AC-45.5] 가린 상태는 localStorage·쿠키에 남지 않는다 [AC-45.6] 가린 동안 새로 온 말도 가려진다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    let answer = () => {}
    onTurn = () => new Promise((done) => (answer = () => done(json(200, ANSWER))))
    const box = await ready(canvasElement)
    const before = calls.length
    await hide(canvasElement, /^전부/)
    await expect(calls).toHaveLength(before) // 서버에 알리지 않는다
    await expect(Object.keys(localStorage)).toEqual([IDLE_KEY])
    await expect(document.cookie).not.toMatch(/hide/)
    await expect(sessionStorage.getItem('miru.hide')).toBe('all')
    // 화면에 처음 나타나는 순간부터 가려져 있는지 본다
    const seen: string[] = []
    const watch = new MutationObserver(() => {
      for (const el of inLog(canvasElement).querySelectorAll('p'))
        if (!isCovered(el) && el.closest('[data-who]')) seen.push(el.textContent)
    })
    watch.observe(canvasElement, { childList: true, subtree: true, attributes: true })
    await userEvent.type(box, `${M1.text}{Enter}`)
    await waitFor(() => expect(sends()).toHaveLength(1))
    await expectCovered(inLog(canvasElement), M1.text, true)
    answer()
    await c.findByText(Q2.text)
    await expectCovered(inLog(canvasElement), Q2.text, true)
    await expectCovered(inPanel(canvasElement), M1.text, true)
    watch.disconnect()
    await expect(seen).toEqual([])
    // 다른 문항으로 가도 가린 채다
    const leave = c.getByRole('button', { name: '화면 바꾸기' })
    await userEvent.click(leave)
    pickQuestion('why_japan')
    await userEvent.click(leave)
    await ready(canvasElement)
    await expectCovered(inLog(canvasElement), Q1.text, true)
  },
})

export const WiredHideFailed = meta.story({
  name: '[AC-45.10] 가린 동안 보내기에 실패해 돌아온 글은 가리고, 누르면 보인다. 글은 그대로다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    onTurn = () => new Response(null, { status: 500 })
    const box = await ready(canvasElement)
    await hide(canvasElement, /^내 말/)
    await userEvent.type(box, '막혔던 이야기{Enter}')
    await c.findByText('답을 받지 못했어요.')
    await expect(box).toHaveValue('막혔던 이야기')
    await expect(c.getByText('가렸어요. 누르면 보여요')).toBeVisible()
    await userEvent.click(box)
    await expect(c.queryByText('가렸어요. 누르면 보여요')).toBeNull()
  },
})

export const WiredHideJoined = meta.story({
  name: '[AC-45.10] 기다리며 쓰던 글에 실패한 글이 합쳐지면 가리고, 이어 쓰면 보인다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    let fall = () => {}
    onTurn = () => new Promise((done) => (fall = () => done(new Response(null, { status: 500 }))))
    const box = await ready(canvasElement)
    await hide(canvasElement, /^내 말/)
    await userEvent.type(box, '앞 글{Enter}')
    await waitFor(() => expect(sends()).toHaveLength(1))
    await userEvent.type(box, '뒤 글')
    await expect(getComputedStyle(box).filter).toBe('none')
    fall()
    await c.findByText('답을 받지 못했어요.')
    await expect(box).toHaveValue('앞 글\n뒤 글')
    await expect(getComputedStyle(box).filter).toMatch(/blur/)
    await userEvent.keyboard('!')
    await expect(getComputedStyle(box).filter).toBe('none')
    await expect(box.value).toHaveLength('앞 글\n뒤 글!'.length)
  },
})

// 접속을 끝내므로 맨 뒤에 둔다
export const WiredExpired = meta.story({
  name: '[AC-37.4] 보내다 로그인이 끝났으면 로그인 안내로 보내고 글을 화면에서 지운다',
  render: wired,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const box = await ready(canvasElement)
    onTurn = () => new Response(null, { status: 401 })
    await userEvent.type(box, '내가 쓴 말{Enter}')
    await waitFor(() =>
      expect(getRouter().replace).toHaveBeenCalledWith('/logged-out?state=expired'),
    )
    await expect(within(canvasElement).queryByRole('log')).toBeNull()
    await expect(sessionStorage.getItem('miru.question')).toBeNull()
  },
})

export const WiredLate = meta.story({
  name: '[AC-37.7] 로그아웃한 뒤 늦게 온 답은 앞 학생의 대화를 되살리지 않는다',
  render: () => <Wired client={lateClient} />,
  beforeEach: () => serve(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    let answer = () => {}
    onTurn = () => new Promise((done) => (answer = () => done(json(200, ANSWER))))
    await userEvent.type(await ready(canvasElement), `${M1.text}{Enter}`)
    await waitFor(() => expect(sends()).toHaveLength(1))
    // 로그아웃이 하는 일과 같다(가드의 resetData)
    await userEvent.click(c.getByRole('button', { name: '화면 바꾸기' }))
    lateClient.removeQueries({ queryKey: ['private'] })
    clearTalkTab()
    answer()
    await new Promise((done) => setTimeout(done, 300))
    const left = lateClient
      .getQueryCache()
      .getAll()
      .filter((q) => q.state.data !== undefined)
    await expect(JSON.stringify(left.map((q) => q.state.data))).not.toContain(M1.text)
    await expect(opens()).toHaveLength(1)
  },
})

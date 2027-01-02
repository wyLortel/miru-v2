import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ConsentView } from '../app/consent/consent-view'
import { AI_TRANSFER, CHANGED_LINES, transferRows } from './ai-transfer'
import { CONSENT_VERSION } from './consent'

const ROOT = join(import.meta.dirname, '../../..')

const render = (mode: 'signup' | 'renew' | 'view') =>
  renderToStaticMarkup(createElement(ConsentView, { mode }))

const privacyDraft = () => readFileSync(join(ROOT, 'docs/ops/privacy-notice.draft.md'), 'utf8')

// 처리방침 초안의 "교수님(AI)에게 가는 글" 표 — [항목, 내용] 줄만(머리·구분선은 뺀다)
function privacyRows() {
  const section =
    privacyDraft()
      .split('#### 교수님(AI)에게 가는 글\n')[1]
      ?.split(/\n#{1,4} /)[0] ?? ''
  return section
    .split('\n')
    .filter((l) => l.startsWith('|'))
    .slice(2)
    .map((l) =>
      l
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim()),
    )
}

// 학생이 실제로 읽은 줄(판마다). 이미 나간 판의 줄은 고치지 않는다 — 그 판에 동의한 학생이 본 글이다.
// 본문을 바꾸면 새 판 이름으로 한 벌을 더하고 CONSENT_VERSION(서버·화면)과 CHANGED_LINES를 함께 고친다(D-074-6)
const SHARED = [
  'OpenAI, 미국',
  '네 칸에 담긴 말, 어느 칸이 비었는지',
  '정리할 때는 칸에 담긴 말(교수님 관찰용)',
  '면접 연습 때는 고른 문장과 이 문항의 내 답변',
  '그래프 대화 때는 그 장면의 칸과 최근 대화',
  '이름·이메일·계정 정보',
  '다른 문항의 글, 뺀 문장, 넘긴 이야기',
  '고치기 전 문장, 교수님이 했던 물음의 글',
  '본문에 직접 쓴 이름은 다 찾아 빼지 못해요.',
  '힘든 이야기가 나오면 도움받을 곳을 알려 드려요.',
  '그만 쓰고 싶으면 내 계정에서 탈퇴하면 돼요. 내 글이 모두 지워져요. 이미 AI로 보낸 글은 되돌릴 수 없어요.',
]
const PUBLISHED = [
  {
    version: '2026-12-28',
    lines: [
      ...SHARED,
      'MIRU의 교수님(AI)이 내 말에 맞춰 하나씩 물어봐요.',
      '이 문항의 최근 대화 20마디',
      'AI 회사에 저장하지 말라고 요청해요. 그래도 남용 감시 기록에 최대 30일 남을 수 있어요.',
      '보내는 곳이나 보내는 것이 바뀌면 다음에 들어올 때 다시 물어봐요.',
    ],
  },
  {
    version: '2027-01-02',
    lines: [
      ...SHARED,
      'MIRU의 교수님(AI)이 내 말에 맞춰 하나씩 물어봐요. 내 답변에서 면접 때 조심할 곳도 찾아봐요.',
      '이 문항의 최근 대화 12마디',
      'AI 검토 때는 이 문항의 내 답변',
      'AI 회사에 저장하지 말라고 요청해요. 그래도 남용 감시 기록에 보통 최대 30일 남을 수 있어요. 법이나 안전 때문에 더 오래 남는 예외가 있어요.',
      '보내는 곳이나 보내는 것, 보관 기간이 바뀌면 다음에 들어올 때 다시 물어봐요.',
    ],
  },
]

const shownLines = () => [
  `${AI_TRANSFER.receiver}, ${AI_TRANSFER.country}`,
  AI_TRANSFER.purpose,
  ...[...render('signup').matchAll(/<li>([^<]+)<\/li>/g)].map((m) => m[1]),
]

// AI를 부르는 종류(서버 OUTPUTS의 열쇠) → 동의서의 줄. 새 종류를 더하는 이슈가 여기에 한 줄을 더한다
const SENT_FOR_KIND: Record<string, string> = {
  turn: '이 문항의 최근 대화 12마디',
}

describe('글이 가는 곳 (BR-614)', () => {
  it('[AC-1.8] 동의서와 처리방침 초안의 글이 가는 곳 표가 같다', () => {
    expect(privacyRows()).toEqual(transferRows())

    // 동의서 쪽도 같은 자료에서 그렸는지 본다 — 화면에 글을 따로 적으면 표는 같아도 학생이 읽는 글이 다르다
    const html = render('signup')
    const shown = [
      `${AI_TRANSFER.receiver}, ${AI_TRANSFER.country}`,
      AI_TRANSFER.purpose,
      ...AI_TRANSFER.sent,
      ...AI_TRANSFER.notSent,
      AI_TRANSFER.retention,
      AI_TRANSFER.withdrawal,
      AI_TRANSFER.askAgain,
    ]
    for (const line of shown) expect(html).toContain(line)
    // 다시 묻는 조건은 표 밖(7절)에 있다 — 두 곳의 조건이 다르면 학생이 다른 약속을 읽는다
    expect(privacyDraft()).toContain(`\n${AI_TRANSFER.askAgain}\n`)
  })

  it('[AC-1.9] 보내는 것에 AI 검토가 있고 최근 대화 수는 서버가 자르는 수와 같다', () => {
    const context = readFileSync(join(ROOT, 'apps/backend/src/talk/context.ts'), 'utf8')
    const recent = context.match(/RECENT_LINES = (\d+)/)?.[1]
    expect(recent).toBeDefined()
    expect(AI_TRANSFER.sent).toContain(`이 문항의 최근 대화 ${recent}마디`)
    expect(AI_TRANSFER.sent).toContain('AI 검토 때는 이 문항의 내 답변')
    expect(AI_TRANSFER.retention).toMatch(/보통 최대 30일.*예외/)
  })

  it('[AC-1.9] AI를 부르는 종류마다 보내는 것에 짝이 되는 줄이 있다', () => {
    const schemas = readFileSync(join(ROOT, 'apps/backend/src/aiGateway/schemas.ts'), 'utf8')
    const block = schemas.split('export const OUTPUTS = {\n')[1]?.split('\n} as const')[0] ?? ''
    const kinds = [...block.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1])
    expect(kinds).toContain('turn') // 못 읽으면 빈 목록으로 통과하지 않게
    for (const kind of kinds) expect(AI_TRANSFER.sent, kind).toContain(SENT_FOR_KIND[kind])
  })

  it('[I7] 동의서의 글이 바뀌면 동의서 판도 바뀌어야 한다', () => {
    const now = PUBLISHED.at(-1)!
    expect(now.version).toBe(CONSENT_VERSION)
    expect(shownLines().sort()).toEqual([...now.lines].sort())
  })

  it('[AC-1.7] 바뀜 표시는 앞 판에 없던 줄과 정확히 같다', () => {
    const [previous, now] = PUBLISHED.slice(-2)
    expect([...CHANGED_LINES]).toEqual(now.lines.filter((l) => !previous.lines.includes(l)))
  })

  it('[AC-1.7] 새 판 모양만 바뀐 줄에 바뀜 표시를 붙인다', () => {
    const marked = [...render('renew').matchAll(/<span[^>]*>바뀜<\/span> ([^<]+)</g)].map(
      (m) => m[1],
    )
    expect(marked).toHaveLength(CHANGED_LINES.length)
    // 목적은 문단 안의 글이라 뒤에 다른 문장이 이어진다 → 시작이 같은지 본다
    CHANGED_LINES.forEach((line, i) => expect(marked[i].startsWith(line), line).toBe(true))
    expect(render('signup')).not.toContain('바뀜')
    expect(render('view')).not.toContain('바뀜')
  })
})

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ConsentView } from '../app/consent/consent-view'
import { AI_TRANSFER, CHANGED_LINES, transferRows } from './ai-transfer'

const ROOT = join(import.meta.dirname, '../../..')

const render = (mode: 'signup' | 'renew' | 'view') =>
  renderToStaticMarkup(createElement(ConsentView, { mode }))

// 처리방침 초안의 "교수님(AI)에게 가는 글" 표 — [항목, 내용] 줄만(머리·구분선은 뺀다)
function privacyRows() {
  const md = readFileSync(join(ROOT, 'docs/ops/privacy-notice.draft.md'), 'utf8')
  const section = md.split('#### 교수님(AI)에게 가는 글\n')[1]?.split(/\n#{1,4} /)[0] ?? ''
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
    ]
    for (const line of shown) expect(html).toContain(line)
  })

  it('[AC-1.9] 보내는 것에 AI 검토가 있고 최근 대화 수는 서버가 자르는 수와 같다', () => {
    const context = readFileSync(join(ROOT, 'apps/backend/src/talk/context.ts'), 'utf8')
    const recent = context.match(/RECENT_LINES = (\d+)/)?.[1]
    expect(recent).toBeDefined()
    expect(AI_TRANSFER.sent).toContain(`이 문항의 최근 대화 ${recent}마디`)
    expect(AI_TRANSFER.sent).toContain('AI 검토 때는 이 문항의 내 답변')
    expect(AI_TRANSFER.retention).toMatch(/보통 최대 30일.*예외/)
  })

  it('[AC-1.7] 새 판 모양만 바뀐 줄에 바뀜 표시를 붙인다', () => {
    expect(CHANGED_LINES).toHaveLength(3)
    const marked = [...render('renew').matchAll(/<li>([^<]+)<span[^>]*>바뀜<\/span><\/li>/g)]
    expect(marked.map((m) => m[1].trim())).toEqual([...CHANGED_LINES])
    expect(render('signup')).not.toContain('바뀜')
    expect(render('view')).not.toContain('바뀜')
  })
})

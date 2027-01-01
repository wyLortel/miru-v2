// 디자인 토큰 시험 (#103) — 토큰 한 벌(DK-01)이 설계와 어긋나지 않게 고정한다.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const client = join(import.meta.dirname, '..')
const read = (p: string) => readFileSync(join(client, p), 'utf8')

// `--이름:값;` 짝을 뽑는다 (주석은 버림)
function varsOf(css: string, scope = css): Map<string, string> {
  const map = new Map<string, string>()
  const body = scope.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g))
    map.set(m[1], m[2].replace(/\s+/g, ''))
  return map
}
const rootBlock = (css: string) => {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return noComments.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? ''
}

const designTokens = read('../../docs/design/tokens.css')
const appTokens = read('app/tokens.css')
const globals = read('app/globals.css')

// 키트 1-5: WCAG 상대 휘도 대비
function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

describe('디자인 토큰', () => {
  it('앱 토큰은 설계 토큰(docs/design/tokens.css)의 모든 값을 그대로 가진다', () => {
    const design = varsOf(rootBlock(designTokens))
    const app = varsOf(rootBlock(appTokens))
    expect(design.size).toBeGreaterThan(50)
    // 하나만 다르다: 손글씨 글꼴 이름. 잘라 낸 수정본은 OFL 3조로 예약 이름(Nanum…)을 못 써서 "MIRU Hand"(#103 결정 기록)
    const renamed: Record<string, string> = { '--font-hw': '"MIRUHand",var(--font)' }
    for (const [name, value] of design) expect(app.get(name), name).toBe(renamed[name] ?? value)
  })

  it('움직임 줄이기면 움직임 시간 토큰이 모두 0이다', () => {
    const reduced = appTokens.match(/prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\}\s*\}/)?.[1]
    expect(reduced).toBeDefined()
    const v = varsOf(reduced!)
    for (const name of ['--dur-1', '--dur-2', '--dur-3']) expect(v.get(name), name).toBe('0ms')
  })

  it('shadcn 색 변수는 모두 MIRU 토큰을 가리킨다(oklch·hex 직접 값 없음)', () => {
    const shadcn = varsOf(rootBlock(globals))
    expect(shadcn.get('--primary')).toBeDefined()
    for (const [name, value] of shadcn) {
      expect(value, name).not.toMatch(/oklch\(|#[0-9a-f]{3,8}\b|rgba?\(/i)
    }
    expect(globals).not.toMatch(/\.dark\s*\{/)
  })

  it('주 버튼 글자와 바탕 대비가 4.5 이상이다', () => {
    const t = varsOf(rootBlock(appTokens))
    expect(contrast(t.get('--c-white')!, t.get('--c-primary-600')!)).toBeGreaterThanOrEqual(4.5)
    // 가장 흐린 읽는 글자(DK-02)와 입력 테두리(UI 3:1)
    expect(contrast(t.get('--c-gray-500')!, t.get('--c-white')!)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t.get('--c-input-line')!, t.get('--c-white')!)).toBeGreaterThanOrEqual(3)
  })

  it('[D-066] 칠판 띠의 글자는 4.5, 손그림 선은 3 이상 대비가 난다', () => {
    const t = varsOf(rootBlock(appTokens))
    const board = t.get('--lp-board')!
    for (const name of ['--c-white', '--lp-board-fg', '--lp-board-label'])
      expect(contrast(t.get(name)!, board), name).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t.get('--lp-chalk')!, board)).toBeGreaterThanOrEqual(3)
  })

  it('손글씨 서브셋에 hw-text.txt의 모든 글자가 들어 있다', () => {
    // hw-glyphs.txt 1줄은 woff2의 sha256 — 글꼴 파일만 바뀌고 목록이 그대로면 여기서 걸린다
    const [hashLine, covered] = read('fonts/hw-glyphs.txt').trim().split('\n')
    const woff2 = readFileSync(join(client, 'app/fonts/miru-hand-subset.woff2'))
    expect(hashLine).toBe(`sha256:${createHash('sha256').update(woff2).digest('hex')}`)
    const text = read('fonts/hw-text.txt')
      .split('\n')
      .filter((l) => !l.startsWith('#'))
      .join('')
    for (const ch of new Set(text.replace(/\s/g, ''))) expect(covered, ch).toContain(ch)
  })

  it('손글씨 글꼴은 상대 경로로 불러 _next/static으로 나간다(캐시됨)', () => {
    expect(globals).toContain("url('./fonts/miru-hand-subset.woff2')")
    expect(globals).not.toMatch(/url\(['"]?\/fonts\//)
  })

  it('움직임 줄이기면 전역으로 animation·transition을 끈다', () => {
    const block =
      globals.match(/prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n {2}\}/)?.[1] ?? ''
    expect(block).toMatch(/animation-duration:\s*0\.01ms\s*!important/)
    expect(block).toMatch(/transition-duration:\s*0\.01ms\s*!important/)
  })

  it('부품에 흐린 포커스 링·불투명도 글자가 없다', () => {
    // ring-ring/50은 흰 위 약 2.2(3:1 미달), text-foreground/60은 약 4.49(DK-02 미달)
    for (const f of readdirSync(join(client, 'components/ui'))) {
      const code = read(`components/ui/${f}`)
      expect(code, f).not.toMatch(/ring-ring\/50|text-foreground\/\d+/)
    }
  })
})

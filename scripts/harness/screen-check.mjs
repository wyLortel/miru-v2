#!/usr/bin/env node
// 화면 검사 — 구현 화면과 설계 시안을 같은 조건으로 찍고, 기계로 볼 수 있는 것을 본다.
//   pnpm harness:screen --sc SC-04 --url http://localhost:3000/
//   pnpm harness:screen --sc SC-06 --url http://localhost:3000/talk --storage .harness/auth.json
// 보는 것 (docs/design-system.md 3절):
//   - 310 / 375 / 1280px, 그리고 310px + 글꼴 120%에서 가로 스크롤이 없는가 (D-039)
//   - 누르는 것(버튼·링크·입력)이 44×44 이상인가 (터치 최소)
//   - axe(WCAG 2.2 AA) 위반 — 대비·이름 없는 버튼 등
// 결과: .harness/screens/<SC>/ 에 impl-*.png / mock-*.png / report.json. 모양 비교는 사람(또는 screen-evaluator)이 그림을 나란히 보고 한다.
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const requireFromClient = createRequire(join(root, 'apps/client/package.json'))
const { chromium } = requireFromClient('playwright')

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 ? process.argv[i + 1] : fallback
}
const sc = arg('sc')
const url = arg('url')
const storage = arg('storage')
if (!sc || !url) {
  console.error(
    '사용법: pnpm harness:screen --sc SC-04 --url http://localhost:3000/ [--storage .harness/auth.json] [--mock sc04.html]',
  )
  process.exit(1)
}

// 시안: 저장소 안 복사본(docs/design/app)을 먼저, 없으면 로컬 설계 원본
const mockDir =
  [join(root, 'docs/design/app'), join(root, '.design/01_외부설계/디자인/app')].find((d) =>
    existsSync(d),
  ) ?? join(root, 'docs/design/app')
const mockName = arg('mock', `${sc.toLowerCase().replace('-', '')}.html`)
const mockPath = join(mockDir, mockName)
const outDir = join(root, '.harness/screens', sc)
mkdirSync(outDir, { recursive: true })

// axe-core는 storybook a11y 애드온을 따라 설치돼 있다 — pnpm 저장소에서 찾는다
function axeSource() {
  const store = join(root, 'node_modules/.pnpm')
  const dir = existsSync(store) && readdirSync(store).find((d) => d.startsWith('axe-core@'))
  return dir ? readFileSync(join(store, dir, 'node_modules/axe-core/axe.min.js'), 'utf8') : null
}
const AXE = axeSource()

const VIEWS = [
  { name: '310', width: 310, height: 800 },
  { name: '375', width: 375, height: 812 },
  { name: '1280', width: 1280, height: 800 },
  { name: '310-font120', width: 310, height: 800, font120: true },
]

async function inspect(page) {
  return page.evaluate(() => {
    const doc = document.documentElement
    const overflowX = doc.scrollWidth > doc.clientWidth + 1
    const small = []
    for (const el of document.querySelectorAll(
      'a[href], button, input, select, textarea, [role="button"], [role="tab"], [role="checkbox"]',
    )) {
      const r = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      if (r.width === 0 || r.height === 0 || style.visibility === 'hidden') continue
      // 개발 도구(TanStack devtools 등)는 운영 화면에 없다
      if (/devtools/i.test(el.getAttribute('aria-label') || el.innerText || '')) continue
      // 본문 속 글자 링크는 예외(WCAG 2.5.8 inline 예외)
      if (el.tagName === 'A' && style.display === 'inline') continue
      if (r.width < 44 || r.height < 44) {
        small.push({
          text: (el.innerText || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 30),
          w: Math.round(r.width),
          h: Math.round(r.height),
        })
      }
    }
    return {
      overflowX,
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      smallTargets: small.slice(0, 20),
    }
  })
}

async function axe(page) {
  if (!AXE) return { skipped: 'axe-core를 찾지 못함' }
  await page.addScriptTag({ content: AXE })
  return page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
    })
    return r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      count: v.nodes.length,
      sample: v.nodes[0]?.target?.join(' '),
    }))
  })
}

const browser = await chromium.launch()
const report = {
  sc,
  url,
  mock: existsSync(mockPath) ? mockName : null,
  at: new Date().toISOString(),
  views: {},
}

for (const v of VIEWS) {
  const context = await browser.newContext({
    viewport: { width: v.width, height: v.height },
    ...(storage && existsSync(storage) ? { storageState: storage } : {}),
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const shoot = async (target, kind) => {
    await page.goto(target, { waitUntil: 'networkidle' })
    if (v.font120) await page.addStyleTag({ content: 'html{font-size:120% !important}' })
    await page.screenshot({ path: join(outDir, `${kind}-${v.name}.png`), fullPage: true })
  }
  await shoot(url, 'impl')
  const result = await inspect(page)
  if (v.name === '1280') result.axe = await axe(page)
  report.views[v.name] = result
  if (report.mock) await shoot(pathToFileURL(mockPath).href, 'mock')
  await context.close()
}
await browser.close()

writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2))

// 요약 출력
let bad = 0
console.log(`\n화면 검사 ${sc}  (${url})  시안: ${report.mock ?? '없음'}`)
for (const [name, r] of Object.entries(report.views)) {
  const flags = []
  if (r.overflowX) flags.push(`가로 스크롤 ${r.scrollWidth}>${r.clientWidth}`)
  if (r.smallTargets.length)
    flags.push(
      `44px 미만 ${r.smallTargets.length}개 (예: ${r.smallTargets
        .slice(0, 3)
        .map((t) => `${t.text} ${t.w}×${t.h}`)
        .join(', ')})`,
    )
  if (Array.isArray(r.axe) && r.axe.length)
    flags.push(`axe 위반 ${r.axe.length}종: ${r.axe.map((a) => a.id).join(', ')}`)
  bad += flags.length
  console.log(`  ${name.padEnd(12)} ${flags.length ? '✗ ' + flags.join(' / ') : '✓'}`)
}
console.log(
  `캡처·보고서: .harness/screens/${sc}/  (impl-*.png ↔ mock-*.png 를 나란히 보고 모양을 비교)`,
)
process.exit(bad ? 1 : 0)

// 정적 내보내기 검사 시험 — `node scripts/harness/test/static.test.mjs`
// D-070-2: 화면(Vercel)에 서버 코드 0줄. 검사가 서버 코드·서버 빌드·자리 표시 주소를 실제로 잡는지 본다.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const node = (args) => spawnSync('node', args, { cwd: root, encoding: 'utf8' }).status

// ── 1. 빌드 산출물 검사: Next가 실제로 쓴 설정을 본다
function fakeBuild(output, pages = ['index.html', 'login.html']) {
  const d = mkdtempSync(join(tmpdir(), 'static-build-'))
  mkdirSync(join(d, '.next'))
  mkdirSync(join(d, 'out'))
  writeFileSync(join(d, '.next/required-server-files.json'), JSON.stringify({ config: { output } }))
  writeFileSync(join(d, '.next/export-detail.json'), JSON.stringify({ success: true }))
  for (const p of pages) writeFileSync(join(d, 'out', p), '<html></html>')
  return d
}
const buildCheck = (d) => node(['scripts/harness/static-build-check.mjs', d])

// ── 2. 저장소 검사: 잠깐 파일을 만들고 harness:check static을 돌린 뒤 되돌린다
function withFiles(files, fn) {
  const saved = {}
  for (const [p, text] of Object.entries(files)) {
    const full = join(root, p)
    try {
      saved[p] = readFileSync(full, 'utf8')
    } catch {
      saved[p] = null
    }
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, text)
  }
  try {
    return fn()
  } finally {
    for (const [p, text] of Object.entries(saved)) {
      if (text === null) rmSync(join(root, p))
      else writeFileSync(join(root, p), text)
    }
    rmSync(join(root, 'apps/client/app/__harness_test'), { recursive: true, force: true })
  }
}
const staticCheck = () => node(['scripts/harness/check.mjs', 'static'])
const vercel = readFileSync(join(root, 'apps/client/vercel.json'), 'utf8')

const cases = [
  ['정적 내보내기 빌드는 통과', buildCheck(fakeBuild('export')), 0],
  ['output이 export가 아닌 빌드는 실패한다', buildCheck(fakeBuild(undefined)), 1],
  ['out/login.html이 없으면 실패한다', buildCheck(fakeBuild('export', ['index.html'])), 1],
  ['지금 저장소는 static 검사를 통과한다', staticCheck(), 0],
  [
    'route.mjs Route Handler가 있으면 실패한다',
    withFiles(
      { 'apps/client/app/__harness_test/route.mjs': 'export const GET = 1\n' },
      staticCheck,
    ),
    1,
  ],
  [
    '.js 파일의 use server도 잡는다',
    withFiles({ 'apps/client/app/__harness_test/a.js': "'use server'\n" }, staticCheck),
    1,
  ],
  [
    'vercel.json에 남이 등록할 수 있는 자리 표시 주소가 있으면 실패한다',
    withFiles(
      { 'apps/client/vercel.json': vercel.replace('workers.invalid', 'x.SET-ME.workers.dev') },
      staticCheck,
    ),
    1,
  ],
]

let fail = 0
for (const [name, got, want] of cases) {
  const ok = got === want
  if (!ok) fail++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (exit ${got}, 기대 ${want})`)
}
process.exit(fail ? 1 : 0)

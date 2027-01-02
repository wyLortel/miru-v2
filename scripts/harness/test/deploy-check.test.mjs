// 배포 검사 시험 — `node scripts/harness/test/deploy-check.test.mjs` (스펙 26)
// 순수 함수 시험(care-words.test.ts)만으로는 check-deploy.mjs가 그 함수를 정말 부르는지 알 수 없다.
// 진짜 careWords.ts·wrangler.jsonc는 건드리지 않는다: 시험이 중간에 끊기면 가짜 낱말이 남아 배포 검사를 통과시킨다.
// 복사본을 apps/backend/.wrangler(gitignore) 아래에 둬서 node_modules는 위 폴더에서 찾아진다.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const backend = join(dirname(fileURLToPath(import.meta.url)), '../../../apps/backend')
const listOf = (...words) =>
  `export const CARE_WORDS: readonly string[] = ${JSON.stringify(words)}\n`
// 바꾸기가 헛돌면 mock으로 돌면서 초록이 된다 → 글자가 정말 있는지 먼저 본다
const swap = (text, from, to) => {
  if (!text.includes(from)) throw new Error(`wrangler.jsonc에 ${from}이(가) 없다 → 시험을 고친다`)
  return text.replace(from, to)
}
const realAi = (text) => swap(text, '"AI_MODE": "mock"', '"AI_MODE": "openai"')
// 이미 있는 환경(production)과 이름이 겹치지 않게 새 이름을 쓴다
const newRealEnv = (text) =>
  swap(text, '"env": {', '"env": { "preview": { "vars": { "AI_MODE": "openai" } },')

const offAi = (text) => swap(text, '"AI_MODE": "mock"', '"AI_MODE": "off"')
const typoAi = (text) => swap(text, '"AI_MODE": "mock"', '"AI_MODE": "mok"')

mkdirSync(join(backend, '.wrangler'), { recursive: true })
function check({ list, wrangler = (t) => t, args = [] }) {
  const dir = mkdtempSync(join(backend, '.wrangler/deploy-check-'))
  try {
    for (const f of ['check-deploy.mjs', 'wrangler.jsonc', 'wrangler.health.jsonc', 'src'])
      cpSync(join(backend, f), join(dir, f), { recursive: true })
    writeFileSync(join(dir, 'src/turnPolicy/careWords.ts'), list)
    const config = join(dir, 'wrangler.jsonc')
    writeFileSync(config, wrangler(readFileSync(config, 'utf8')))
    const r = spawnSync('node', ['check-deploy.mjs', ...args], { cwd: dir, encoding: 'utf8' })
    return { ok: r.status === 0, out: r.stdout + r.stderr }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const EMPTY = '위험한 낱말 목록이 비어 있다'
const release = ['--release']
const cases = [
  ['[AC-26.1] 빈 목록 + --release → 실패', { list: listOf(), args: release }, false, EMPTY],
  ['[AC-26.1] 낱말이 있으면 --release 통과', { list: listOf('가짜낱말'), args: release }, true],
  ['[AC-26.4] "유서" + --release → 실패', { list: listOf('유서'), args: release }, false, '유서'],
  ['[AC-26.5] 빈 목록 + 실제 AI → 실패', { list: listOf(), wrangler: realAi }, false, EMPTY],
  ['[AC-26.5] 새 환경만 실제 AI → 실패', { list: listOf(), wrangler: newRealEnv }, false, EMPTY],
  ['[AC-26.5] 낱말이 있으면 실제 AI도 통과', { list: listOf('가짜낱말'), wrangler: realAi }, true],
  ['[AC-26.6] 빈 목록 + mock → 경고만', { list: listOf() }, true, EMPTY],
  [
    '[AC-26.6] 빈 목록 + off(AI 안 부름) → 경고만',
    { list: listOf(), wrangler: offAi },
    true,
    EMPTY,
  ],
  [
    '[AC-26.5] 빈 목록 + 모르는 AI_MODE(오타) → 실패',
    { list: listOf(), wrangler: typoAi },
    false,
    EMPTY,
  ],
]

let failed = 0
for (const [name, input, ok, says = ''] of cases) {
  const r = check(input)
  const pass = r.ok === ok && r.out.includes(says)
  if (!pass) failed++
  console.log(`${pass ? '✓' : '✗'} ${name}${pass ? '' : `\n${r.out}`}`)
}
console.log(failed ? `\n실패 ${failed}개` : `\n모두 통과 (${cases.length}개)`)
process.exit(failed ? 1 : 0)

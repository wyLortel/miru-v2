// 배포 검사 시험 — `node scripts/harness/test/deploy-check.test.mjs` (스펙 26)
// 순수 함수 시험(care-words.test.ts)만으로는 check-deploy.mjs가 그 함수를 정말 부르는지 알 수 없다.
// 파일을 잠깐 바꿔 돌리고 되돌린다(static.test.mjs와 같은 방법).
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const backend = join(dirname(fileURLToPath(import.meta.url)), '../../../apps/backend')
const LIST = join(backend, 'src/turnPolicy/careWords.ts')
const WRANGLER = join(backend, 'wrangler.jsonc')
const listOf = (...words) =>
  `export const CARE_WORDS: readonly string[] = ${JSON.stringify(words)}\n`
const realAi = (text) => text.replace('"AI_MODE": "mock"', '"AI_MODE": "openai"')

function check({ list, wrangler = (t) => t, args = [] }) {
  const saved = [LIST, WRANGLER].map((f) => [f, readFileSync(f, 'utf8')])
  try {
    writeFileSync(LIST, list)
    writeFileSync(WRANGLER, wrangler(saved[1][1]))
    const r = spawnSync('node', ['check-deploy.mjs', ...args], { cwd: backend, encoding: 'utf8' })
    return { ok: r.status === 0, out: r.stdout + r.stderr }
  } finally {
    for (const [f, text] of saved) writeFileSync(f, text)
  }
}

const EMPTY = '위험한 낱말 목록이 비어 있다'
const release = ['--release']
const cases = [
  ['[AC-26.1] 빈 목록 + --release → 실패', { list: listOf(), args: release }, false, EMPTY],
  ['[AC-26.1] 낱말이 있으면 --release 통과', { list: listOf('가짜낱말'), args: release }, true],
  ['[AC-26.4] "자해" + --release → 실패', { list: listOf('자해'), args: release }, false, '자해'],
  ['[AC-26.5] 빈 목록 + 실제 AI → 실패', { list: listOf(), wrangler: realAi }, false, EMPTY],
  ['[AC-26.5] 낱말이 있으면 실제 AI도 통과', { list: listOf('가짜낱말'), wrangler: realAi }, true],
  ['[AC-26.6] 빈 목록 + mock → 경고만', { list: listOf(), args: [] }, true, EMPTY],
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

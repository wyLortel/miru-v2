// 테스트 번호 검사 시험 — `node scripts/harness/test/testids.test.mjs`
// D-076: 테스트 이름이 규칙 번호로 시작해야 "이 규칙은 어느 테스트가 지키나"를 찾는다. 검사가 실제로 잡는지 본다.
import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const check = () =>
  spawnSync('node', ['scripts/harness/check.mjs', 'testids'], { cwd: root, encoding: 'utf8' })
    .status

const NEW = 'apps/backend/test/__harness_testids.test.ts'
function withTest(body, fn) {
  writeFileSync(join(root, NEW), body)
  try {
    return fn()
  } finally {
    rmSync(join(root, NEW), { force: true })
  }
}
const BASELINE = join(root, 'scripts/harness/testids-baseline.txt')
function withBaseline(edit, fn) {
  const saved = readFileSync(BASELINE, 'utf8')
  writeFileSync(BASELINE, edit(saved))
  try {
    return fn()
  } finally {
    writeFileSync(BASELINE, saved)
  }
}

const cases = [
  ['지금 저장소는 testids 검사를 통과한다', check(), 0],
  ['번호 없는 새 테스트는 실패한다', withTest("it('쿠키가 없으면 401', () => {})\n", check), 1],
  [
    '규칙 번호로 시작하는 새 테스트는 통과한다',
    withTest(
      "it('[I6] 남의 답변을 요청하면 없는 답변과 똑같은 404가 온다', () => {})\ntest('[AC-1.1] x', () => {})\n",
      check,
    ),
    0,
  ],
  [
    '번호 모양이 틀리면 실패한다 ([AC-1]은 AC-x.y가 아님)',
    withTest("it('[AC-1] x', () => {})\n", check),
    1,
  ],
  [
    '기준 목록에 있는데 사라진 테스트가 있으면 실패한다 (목록은 줄어들기만)',
    withBaseline((s) => s + 'apps/backend/test/me.test.ts\t없는 테스트\n', check),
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

// 테스트 번호 검사 시험 — `node scripts/harness/test/testids.test.mjs`
// D-076: 테스트 이름이 규칙 번호로 시작해야 "이 규칙은 어느 테스트가 지키나"를 찾는다. 검사가 실제로 잡는지 본다.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const check = (env = {}) =>
  spawnSync('node', ['scripts/harness/check.mjs', 'testids'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  }).status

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
  [
    '번호 없는 새 테스트를 기준 목록에 더해 통과시키면 실패한다 (dev보다 늘면 실패)',
    (() => {
      const base = join(mkdtempSync(join(tmpdir(), 'testids-')), 'base.txt')
      writeFileSync(base, readFileSync(BASELINE, 'utf8'))
      return withTest("it('쿠키가 없으면 401', () => {})\n", () =>
        withBaseline(
          (s) => s + `${NEW}\t쿠키가 없으면 401\n`,
          () => check({ TESTIDS_BASE_FILE: base }),
        ),
      )
    })(),
    1,
  ],
  [
    'it.each로 쓴 번호 없는 새 테스트는 실패한다',
    withTest("it.each<[string, () => number]>([['a', () => 1]])('%s는 막는다', () => {})\n", check),
    1,
  ],
  [
    '이름이 다음 줄에 있는 번호 없는 테스트는 실패한다',
    withTest("it(\n  '쿠키가 없으면 401',\n  () => {},\n)\n", check),
    1,
  ],
  [
    '이름을 읽을 수 없는 테스트는 실패한다 (모르면 실패)',
    withTest('it(name, () => {})\n', check),
    1,
  ],
  ['없는 불변조건 번호 [I99]는 실패한다', withTest("it('[I99] x', () => {})\n", check), 1],
  [
    '주석 속 it()과 /x/.test()는 테스트로 세지 않는다',
    withTest("// it()은 테스트 하나\nconst ok = /a/.test('a')\nit('[I6] x', () => {})\n", check),
    0,
  ],
]

let fail = 0
for (const [name, got, want] of cases) {
  const ok = got === want
  if (!ok) fail++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (exit ${got}, 기대 ${want})`)
}
process.exit(fail ? 1 : 0)

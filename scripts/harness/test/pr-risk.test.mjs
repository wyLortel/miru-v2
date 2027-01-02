// pr-risk 분류 시험 — `node scripts/harness/test/pr-risk.test.mjs`
// 임시 git 저장소에 기준 커밋을 만들고, 경우마다 브랜치에서 한 가지를 바꿔 등급(must/skim/auto)을 본다.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = join(dirname(fileURLToPath(import.meta.url)), '../pr-risk.mjs')
const repo = mkdtempSync(join(tmpdir(), 'pr-risk-'))
const git = (...a) =>
  execFileSync('git', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const put = (p, text) => {
  mkdirSync(dirname(join(repo, p)), { recursive: true })
  writeFileSync(join(repo, p), text)
}

git('init', '-q', '-b', 'main')
git('config', 'user.email', 't@t')
git('config', 'user.name', 't')
put('apps/backend/src/me.ts', "app.get('/me', requireSession, (c) => c.json({ ok: true }))\n")
put('apps/backend/test/me.test.ts', "it('x', () => {\n  expect(rows)\n    .toHaveLength(0)\n})\n")
put('apps/client/app/page.tsx', 'export default () => <div>hi</div>\n')
put('apps/backend/test/helpers.ts', 'export const seed = async () => { await insertOther() }\n')
put('docs/notes.md', '# notes\n')
git('add', '-A')
git('commit', '-qm', 'base')

const tierOf = (name, change) => {
  git('checkout', '-q', '-B', name, 'main')
  change()
  git('add', '-A')
  git('commit', '-qm', name, '--allow-empty')
  const out = execFileSync('node', [script, '--base', 'main'], { cwd: repo, encoding: 'utf8' })
  return out.match(/::tier::(\w+)/)[1]
}

const cases = [
  [
    '화면 모양만 바꾸면 auto',
    () => put('apps/client/app/page.tsx', 'export default () => <p>hi</p>\n'),
    'auto',
  ],
  ['문서만 바꾸면 auto', () => put('docs/notes.md', '# notes 2\n'), 'auto'],
  [
    '기존 테스트의 확인 줄을 약하게 바꾸면 auto가 아니다',
    () =>
      put(
        'apps/backend/test/me.test.ts',
        "it('x', () => {\n  expect(rows.length).toBeGreaterThanOrEqual(0)\n})\n",
      ),
    'skim',
  ],
  [
    '여러 줄 단언의 매처 줄만 바꿔도 auto가 아니다',
    () => put('apps/backend/test/me.test.ts', "it('x', () => {\n  expect(rows)\n})\n"),
    'skim',
  ],
  [
    'test 폴더 도우미 파일에서 줄을 지우면 auto가 아니다',
    () => put('apps/backend/test/helpers.ts', 'export const seed = async () => {}\n'),
    'skim',
  ],
  [
    '화면에서 Link href에 값을 끼우면 auto가 아니다',
    () =>
      put(
        'apps/client/app/page.tsx',
        'export default () => <Link href={`/x?d=${text}`}>a</Link>\n',
      ),
    'skim',
  ],
  [
    '화면에서 주소에 값을 싣는 로직은 auto가 아니다',
    () =>
      put(
        'apps/client/app/page.tsx',
        "export default () => { router.push('?draft=' + text); return <div>hi</div> }\n",
      ),
    'skim',
  ],
  ['테스트 추가는 auto', () => put('apps/backend/test/new.test.ts', "it('y', () => {})\n"), 'auto'],
  [
    '서버 로직은 skim',
    () => put('apps/backend/src/talk/talk.service.ts', 'export const a = 1\n'),
    'skim',
  ],
  [
    '마이그레이션은 must',
    () => put('apps/backend/drizzle/0002_x.sql', 'CREATE TABLE t(a);\n'),
    'must',
  ],
  [
    'vitest 설정 변경은 must',
    () => put('apps/backend/vitest.config.ts', 'export default {}\n'),
    'must',
  ],
  [
    'talk/repo.ts는 must',
    () => put('apps/backend/src/talk/repo.ts', 'export const r = 1\n'),
    'must',
  ],
  ['review-policy 변경은 must', () => put('docs/review-policy.md', '# 바꿈\n'), 'must'],
  ['구현 스펙(docs/spec) 변경은 skim', () => put('docs/spec/01-x.md', '# 스펙\n'), 'skim'],
  ['불변조건(docs/domain) 변경은 skim', () => put('docs/domain/x.md', '# 규칙\n'), 'skim'],
  [
    'requireSession 줄 삭제는 must',
    () => put('apps/backend/src/me.ts', "app.get('/me', (c) => c.json({ ok: true }))\n"),
    'must',
  ],
  [
    '테스트 파일 이름 바꾸기는 must',
    () => git('mv', 'apps/backend/test/me.test.ts', 'apps/backend/test/me.test.ts.off'),
    'must',
  ],
  [
    '화면에서 localStorage 쓰기는 must',
    () => put('apps/client/app/page.tsx', "localStorage.setItem('d', t)\n"),
    'must',
  ],
  [
    '화면에서 외부 스크립트는 must',
    () => put('apps/client/app/page.tsx', '<Script src="https://x.io/a.js" />\n'),
    'must',
  ],
  [
    '응답 json의 userId는 must 아님',
    () => put('apps/backend/src/x.ts', 'return c.json({ userId: session.userId })\n'),
    'skim',
  ],
  [
    '요청에서 userId를 꺼내면 must',
    () => put('apps/backend/src/x.ts', 'const { userId } = await c.req.json()\n'),
    'must',
  ],
  [
    '고정 문구 로그는 must 아님',
    () => put('apps/backend/src/x.ts', "log('message sent')\n"),
    'skim',
  ],
  [
    '변수 글을 로그에 넣으면 must',
    () => put('apps/backend/src/x.ts', 'console.log(draft.text)\n'),
    'must',
  ],
]

cases.push([
  '배포 검사 스크립트는 must',
  () => put('scripts/deploy/check-target.mjs', 'export const x = 1\n'),
  'must',
])

let fail = 0
for (const [name, change, want] of cases) {
  const got = tierOf(`c${cases.findIndex((c) => c[0] === name)}`, change)
  const ok = got === want
  if (!ok) fail++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (${got}, 기대 ${want})`)
}
rmSync(repo, { recursive: true, force: true })
process.exit(fail ? 1 : 0)

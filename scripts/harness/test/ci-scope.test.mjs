// CI 범위 시험 — `node scripts/harness/test/ci-scope.test.mjs`
// 문서만 바뀐 PR은 설치·린트·타입·테스트·빌드를 건너뛴다. 코드가 하나라도 섞이면 반드시 전부 돈다(놓치는 쪽이 더 위험).
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { changedFiles, scopeOf } from '../ci-scope.mjs'

const cases = [
  ['스펙·계획·progress만', ['docs/spec/06-consent-screen.md', 'docs/progress.md'], 'docs'],
  ['PR마다 새 인계 기록 파일', ['docs/progress/2027-01-02-122.md'], 'docs'],
  ['루트 안내 문서만', ['README.md', 'AGENTS.md', 'CLAUDE.md'], 'docs'],
  ['스킬 설명 문서만', ['.claude/skills/miru-task/SKILL.md'], 'docs'],
  ['문서 + 화면 코드 한 줄', ['docs/progress.md', 'apps/client/app/page.tsx'], 'full'],
  // 시험이 docs/design/tokens.css를 글자로 비교하고, 화면 검사가 시안 html을 쓴다
  ['설계 토큰(docs/design)', ['docs/design/tokens.css'], 'full'],
  ['시안 html', ['docs/design/app/sc03.html'], 'full'],
  // 훅·검사 스크립트·CI 설정은 그 자체가 검사라 전부 돈다
  ['훅 스크립트', ['.claude/hooks/guard-bash.mjs'], 'full'],
  ['CI 설정', ['.github/workflows/ci.yml'], 'full'],
  ['의존성 잠금', ['pnpm-lock.yaml'], 'full'],
  ['마이그레이션', ['apps/backend/drizzle/0004_x.sql'], 'full'],
  // apps 아래 .md는 format:check(prettier --check apps)가 본다
  ['apps 안 md', ['apps/client/README.md'], 'full'],
  // 바뀐 파일을 모르면(첫 푸시·기록 없음) 전부 돈다
  ['바뀐 파일 목록이 비었음', [], 'full'],
]

// 진짜 git 기록으로 changedFiles를 본다(이름 바꾸기·모르는 기준점·한글 이름)
function repoCase(name, change, want) {
  const d = mkdtempSync(join(tmpdir(), 'ci-scope-'))
  const git = (...a) => execFileSync('git', a, { cwd: d, encoding: 'utf8' }).trim()
  const write = (p, t) => {
    mkdirSync(dirname(join(d, p)), { recursive: true })
    writeFileSync(join(d, p), t)
  }
  try {
    git('init', '-q')
    git('config', 'user.email', 'ci@example.com')
    git('config', 'user.name', 'ci')
    write('docs/design/tokens.css', ':root{--a:1}\n'.repeat(20))
    write('docs/plan/a.md', '# a\n')
    git('add', '-A')
    git('commit', '-qm', 'base')
    const base = git('rev-parse', 'HEAD')
    const files = change({ d, write, git, base })
    cases.push([name, files, want])
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
}

repoCase(
  'docs/design 파일을 docs 밖 md로 옮기면 full',
  ({ d, git, base }) => {
    renameSync(join(d, 'docs/design/tokens.css'), join(d, 'docs/tokens.md'))
    git('add', '-A')
    git('commit', '-qm', 'move')
    return changedFiles(base, d)
  },
  'full',
)
repoCase(
  '한글 이름 문서만 바꾸면 docs',
  ({ d, write, git, base }) => {
    write('docs/plan/한글.md', '# 가\n')
    git('add', '-A')
    git('commit', '-qm', 'ko')
    return changedFiles(base, d)
  },
  'docs',
)
repoCase('기준점이 0000(새 브랜치)이면 full', ({ d }) => changedFiles('0'.repeat(40), d), 'full')
repoCase('기록에 없는 기준점이면 full', ({ d }) => changedFiles('f'.repeat(40), d), 'full')

let fail = 0
for (const [name, files, want] of cases) {
  const got = Array.isArray(files) ? scopeOf(files) : files
  const ok = got === want
  if (!ok) fail++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (${got}, 기대 ${want})`)
}
process.exit(fail ? 1 : 0)

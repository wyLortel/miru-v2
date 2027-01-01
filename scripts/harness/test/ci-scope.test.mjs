// CI 범위 시험 — `node scripts/harness/test/ci-scope.test.mjs`
// 문서만 바뀐 PR은 설치·린트·타입·테스트·빌드를 건너뛴다. 코드가 하나라도 섞이면 반드시 전부 돈다(놓치는 쪽이 더 위험).
import { scopeOf } from '../ci-scope.mjs'

const cases = [
  ['스펙·계획·progress만', ['docs/spec/06-consent-screen.md', 'docs/progress.md'], 'docs'],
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
  // 바뀐 파일을 모르면(첫 푸시·기록 없음) 전부 돈다
  ['바뀐 파일 목록이 비었음', [], 'full'],
]

let fail = 0
for (const [name, files, want] of cases) {
  const got = scopeOf(files)
  const ok = got === want
  if (!ok) fail++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (${got}, 기대 ${want})`)
}
process.exit(fail ? 1 : 0)

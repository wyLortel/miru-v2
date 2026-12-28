// 하네스 훅 자체 시험 — `node scripts/harness/test/hooks.test.mjs`
// 훅이 막아야 할 것은 막고, 평소 명령은 통과시키는지 본다.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const hook = (name, input) =>
  spawnSync('node', [join(root, '.claude/hooks', name)], {
    input: JSON.stringify(input),
    encoding: 'utf8',
  }).status

const bash = (command) => hook('guard-bash.mjs', { tool_input: { command } })
const file = (p) => hook('guard-files.mjs', { cwd: root, tool_input: { file_path: join(root, p) } })

const cases = [
  ['운영 배포를 막는다', bash('pnpm --filter ./apps/backend exec wrangler deploy'), 2],
  ['빌드 확인(dry-run)은 통과', bash('wrangler deploy --dry-run --outdir x'), 0],
  ['원격 D1을 막는다', bash(['wrangler d1 execute DB', '--' + 'remote'].join(' ')), 2],
  [
    'PR 본문 heredoc 속 금지 낱말은 통과(글이지 명령이 아님)',
    bash(
      `cat > /tmp/b.md <<'EOF'\n- 금지 목록: wrangler d1 --${'remote'}, wrangler deploy\nEOF\ngh pr create --body-file /tmp/b.md`,
    ),
    0,
  ],
  [
    '셸에 넘기는 heredoc 속 금지 명령은 막는다',
    bash(`sh <<'EOF'\nwrangler d1 execute DB --${'remote'}\nEOF`),
    2,
  ],
  [
    'heredoc 뒤의 진짜 명령은 여전히 본다',
    bash(`cat > /tmp/x <<EOF\nhi\nEOF\npnpm deploy:prod`),
    2,
  ],
  [
    '커밋 메시지 속 deploy 낱말은 통과',
    bash('git commit -m "deploy docs" && git push -u origin feat/1-x'),
    0,
  ],
  ['main에 바로 push를 막는다', bash('git push origin main'), 2],
  ['main이 들어간 브랜치 이름은 통과', bash('git push origin feat/main-page'), 0],
  ['force push를 막는다', bash('git push --force origin feat/x'), 2],
  ['비밀값 파일 출력을 막는다', bash('cat apps/backend/.dev.vars'), 2],
  ['example 파일은 통과', bash('cat apps/backend/.dev.vars.example'), 0],
  ['deploy 스크립트를 막는다', bash('pnpm deploy:prod'), 2],
  ['pnpm check는 통과', bash('pnpm check'), 0],
  ['커밋된 마이그레이션 수정을 막는다', file('apps/backend/drizzle/0000_graceful_cammi.sql'), 2],
  ['새 마이그레이션은 통과', file('apps/backend/drizzle/0099_new.sql'), 0],
  ['설계 원본 수정을 막는다', file('.design/PRODUCT.md'), 2],
  ['.env.local 수정을 막는다', file('apps/client/.env.local'), 2],
  ['.env.example은 통과', file('apps/client/.env.example'), 0],
]

let fail = 0
for (const [name, got, want] of cases) {
  const ok = got === want
  if (!ok) fail++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (exit ${got}, 기대 ${want})`)
}
process.exit(fail ? 1 : 0)

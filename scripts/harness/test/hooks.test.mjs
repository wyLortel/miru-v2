// 하네스 훅 자체 시험 — `node scripts/harness/test/hooks.test.mjs`
// 훅이 막아야 할 것은 막고, 평소 명령은 통과시키는지 본다.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readdirSync } from 'node:fs'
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
  // ── 독립 리뷰(PR #158 사후)가 찾은 우회 길 ──
  ['heredoc 첫 줄 뒤의 && 명령은 여전히 본다', bash(`cat <<EOF && wrangler deploy\nhi\nEOF`), 2],
  [
    'heredoc 첫 줄 뒤의 ; 원격 명령은 막는다',
    bash(`true <<EOF; wrangler d1 migrations apply miru --${'remote'}\nx\nEOF`),
    2,
  ],
  [
    '| bash로 넘기는 heredoc 본문은 막는다',
    bash(`cat <<'EOF' | bash\nwrangler d1 execute DB --${'remote'}\nEOF`),
    2,
  ],
  ['bash -s heredoc은 막는다', bash(`bash -s <<EOF\nwrangler deploy\nEOF`), 2],
  ['corepack pnpm 경유 배포를 막는다', bash('corepack pnpm wrangler deploy'), 2],
  ['corepack pnpm run deploy:staging을 막는다', bash('corepack pnpm run deploy:staging'), 2],
  ['npx --yes 경유 배포를 막는다', bash('npx --yes wrangler deploy'), 2],
  ['node_modules/.bin 경유 배포를 막는다', bash('./node_modules/.bin/wrangler deploy'), 2],
  ['환경 변수 접두 배포를 막는다', bash('CI=1 wrangler deploy'), 2],
  ['env 접두 배포를 막는다', bash('env wrangler deploy'), 2],
  ['괄호 속 배포를 막는다', bash('(wrangler deploy)'), 2],
  ['bash -c 속 배포를 막는다', bash('bash -c "wrangler deploy"'), 2],
  ['주석 속 --dry-run은 면제가 아니다', bash('wrangler deploy --env staging # --dry-run'), 2],
  ['git -C 경유 force push를 막는다', bash('git -C . push --force origin x'), 2],
  ['git -c 경유 main push를 막는다', bash('git -c a=b push origin main'), 2],
  ['진짜 파일과 example을 같이 읽어도 막는다', bash('cat .dev.vars .dev.vars.example'), 2],
  ['base64로 비밀값 파일을 읽는 것을 막는다', bash('base64 apps/backend/.dev.vars'), 2],
  [
    'Bash로 커밋된 마이그레이션을 고치는 것을 막는다',
    bash("sed -i '' 's/a/b/' apps/backend/drizzle/0000_graceful_cammi.sql"),
    2,
  ],
  ['Bash로 설계 원본에 쓰는 것을 막는다', bash('echo hi > .design/PRODUCT.md'), 2],
  [
    '설계 원본을 docs로 복사하는 것은 통과',
    bash('rsync -a .design/01_외부설계/디자인/app/ docs/design/app/'),
    0,
  ],
  [
    '평소 git 흐름은 통과',
    bash('git add -A && git commit -m "feat: x" && git push -u origin feat/9-x'),
    0,
  ],
  ['gh pr create(본문 파일)는 통과', bash('gh pr create --base dev --body-file /tmp/b.md'), 0],
  // ── AI는 합치지 않는다(2026-12-28 우영 결정) ──
  ['gh pr merge를 막는다', bash('gh pr merge 159 --merge'), 2],
  ['명령 뒤에 붙은 gh pr merge도 막는다', bash('pnpm check && gh pr merge --squash'), 2],
  ['API로 합치기를 막는다', bash('gh api -X PUT repos/o/r/pulls/12/merge'), 2],
  [
    '브랜치 보호 변경을 막는다',
    bash('gh api -X PUT repos/o/r/branches/dev/protection --input p.json'),
    2,
  ],
  // ── 배포의 문(스펙 27) ──
  ['워크플로 수동 실행을 막는다', bash('gh workflow run revoke-sessions.yml -f target=production'), 2],
  [
    '배포 승인을 막는다',
    bash('gh api repos/o/r/actions/runs/1/pending_deployments -X POST --input a.json'),
    2,
  ],
  ['Environment 바꾸기를 막는다', bash('gh api -X PUT repos/o/r/environments/production'), 2],
  ['붙여 쓴 -XPUT도 막는다', bash('gh api -XPUT repos/o/r/environments/production'), 2],
  ['-R을 앞에 둔 수동 실행도 막는다', bash('gh -R o/r workflow run deploy-prod.yml'), 2],
  [
    'graphql로 배포 승인을 막는다',
    bash("gh api graphql -f query='mutation { approveDeployments }'"),
    2,
  ],
  ['Environment 보기는 통과', bash('gh api repos/o/r/environments'), 0],
  ['vercel CLI 배포를 막는다', bash('pnpm dlx vercel deploy --prod'), 2],
  ['vercel deploy --prod를 막는다', bash('vercel deploy --prod'), 2],
  ['npx vercel을 막는다', bash('npx vercel'), 2],
  ['판을 붙인 npx vercel@latest도 막는다', bash('npx vercel@latest --prod'), 2],
  ['vercel.json 읽기는 통과', bash('cat apps/client/vercel.json'), 0],
  ['vercel.json 찾기는 통과', bash('grep rewrites apps/client/vercel.json'), 0],
  ['글 속의 `vercel.json`은 통과(명령이 아님)', bash("echo '`vercel.json`을 고친다'"), 0],
  ['PR 보기·검사 결과는 통과', bash('gh pr view 159 && gh pr checks 159'), 0],
  ['커밋된 마이그레이션 수정을 막는다', file('apps/backend/drizzle/0000_graceful_cammi.sql'), 2],
  ['새 마이그레이션은 통과', file('apps/backend/drizzle/0099_new.sql'), 0],
  ['설계 원본 수정을 막는다', file('.design/PRODUCT.md'), 2],
  ['.env.local 수정을 막는다', file('apps/client/.env.local'), 2],
  ['.env.example은 통과', file('apps/client/.env.example'), 0],
  // 한 파일에 쌓으면 열린 PR끼리 늘 충돌한다 → PR 하나 = 새 파일 하나(docs/progress/README.md)
  ['옛 인계 기록 docs/progress.md 편집을 막는다', file('docs/progress.md'), 2],
  [
    '옛 인계 기록은 다른 worktree 절대경로로도 막는다',
    hook('guard-files.mjs', {
      cwd: root,
      tool_input: { file_path: '/tmp/other-worktree/docs/progress.md' },
    }),
    2,
  ],
  ['새 인계 기록 파일은 통과', file('docs/progress/2027-01-02-999.md'), 0],
  [
    '세션 시작 훅은 docs/progress/의 가장 늦은 인계를 보여 준다',
    (() => {
      const r = spawnSync('node', [join(root, '.claude/hooks/session-start.mjs')], {
        input: JSON.stringify({ cwd: root }),
        encoding: 'utf8',
      })
      const latest = readdirSync(join(root, 'docs/progress'))
        .filter((f) => /^\d{4}-\d{2}-\d{2}-.+\.md$/.test(f))
        .sort()
        .at(-1)
      return r.status === 0 && r.stdout.includes(`마지막 인계 기록(docs/progress/${latest})`)
        ? 0
        : 1
    })(),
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

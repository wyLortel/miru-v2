#!/usr/bin/env node
// Stop — "끝났다"고 말하기 전에 바뀐 앱의 타입 검사와 하네스 검사를 돌린다.
// 왜: Anthropic 하네스 — 확인하지 않은 "완료"를 막는다. 실패하면 exit 2로 계속 고치게 한다.
// 같은 멈춤에서 두 번째로 불리면(stop_hook_active) 막지 않는다 — 끝없는 반복 방지.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
if (input.stop_hook_active) process.exit(0)

let root
try {
  root = execFileSync('git', ['-C', input.cwd || process.cwd(), 'rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
  }).trim()
} catch {
  process.exit(0)
}

const changed = execFileSync(
  'git',
  ['-C', root, 'status', '--porcelain', '--untracked-files=all'],
  {
    encoding: 'utf8',
  },
)
  .split('\n')
  .map((l) => l.slice(3).trim())
  .filter(Boolean)

const codeChanged = (app) =>
  changed.some((f) => f.startsWith(`apps/${app}/`) && /\.(ts|tsx|mjs)$/.test(f))
const failures = []

for (const app of ['backend', 'client']) {
  if (!codeChanged(app)) continue
  const appDir = join(root, 'apps', app)
  const tsc = join(appDir, 'node_modules/.bin/tsc')
  if (!existsSync(tsc)) continue
  // 화면은 Next 경로 타입을 먼저 만들어야 tsc가 맞게 본다(94aa37c)
  const next = join(appDir, 'node_modules/.bin/next')
  if (app === 'client' && existsSync(next))
    spawnSync(next, ['typegen'], { cwd: appDir, timeout: 120000 })
  const r = spawnSync(tsc, ['--noEmit', '--pretty', 'false'], {
    cwd: appDir,
    encoding: 'utf8',
    timeout: 120000,
  })
  if (r.status !== 0)
    failures.push(
      `[${app} 타입 오류]\n${(r.stdout || r.stderr || '').split('\n').slice(0, 20).join('\n')}`,
    )
}

if (changed.some((f) => f.startsWith('apps/') || f.startsWith('scripts/'))) {
  const r = spawnSync('node', [join(root, 'scripts/harness/check.mjs')], {
    cwd: root,
    encoding: 'utf8',
  })
  if (r.status !== 0) failures.push(`[harness:check]\n${(r.stderr || '').trim()}`)
}

if (failures.length) {
  process.stderr.write(
    `끝내기 전에 고칠 것이 있어요.\n\n${failures.join('\n\n')}\n\n고친 뒤 다시 확인하세요. 범위 밖이라 지금 못 고치면 인계 기록(docs/progress/)에 적고 그 사실을 우영에게 말하세요.\n`,
  )
  process.exit(2)
}
process.exit(0)

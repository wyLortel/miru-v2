#!/usr/bin/env node
// PostToolUse(Edit|Write|MultiEdit) — 고친 파일 하나만 바로 정리·검사한다(빠른 되먹임).
// prettier로 모양을 맞추고, ts/tsx면 그 앱의 eslint로 그 파일만 본다.
// lint 오류는 exit 2로 Claude에게 돌려준다 → 경계 규칙 메시지("왜 + 고치는 법")를 보고 바로 고친다.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const input = JSON.parse(readFileSync(0, 'utf8'))
const filePath = String(input?.tool_input?.file_path ?? '')
if (!filePath || !existsSync(filePath)) process.exit(0)

let root
try {
  root = execFileSync('git', ['-C', input.cwd || process.cwd(), 'rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
  }).trim()
} catch {
  process.exit(0)
}
const abs = resolve(root, filePath)
const rel = relative(root, abs)
if (rel.startsWith('..')) process.exit(0)

// 1. prettier (지원하는 확장자만)
if (/\.(js|jsx|ts|tsx|mjs|cjs|json|jsonc|css|md|yml|yaml)$/.test(rel)) {
  const prettier = join(root, 'node_modules/.bin/prettier')
  if (existsSync(prettier))
    spawnSync(prettier, ['--write', '--log-level', 'silent', abs], { cwd: root })
}

// 2. eslint (앱 안의 ts/tsx만)
const m = rel.match(/^apps\/(backend|client)\/(.+\.(ts|tsx|mjs))$/)
if (m) {
  const appDir = join(root, 'apps', m[1])
  const eslint = join(appDir, 'node_modules/.bin/eslint')
  if (existsSync(eslint)) {
    const r = spawnSync(eslint, ['--no-warn-ignored', m[2]], { cwd: appDir, encoding: 'utf8' })
    if (r.status === 1) {
      process.stderr.write(
        `[하네스 lint] ${rel}\n${(r.stdout || '').trim()}\n위 메시지의 "고치는 법"대로 고치세요.\n`,
      )
      process.exit(2)
    }
  }
}
process.exit(0)

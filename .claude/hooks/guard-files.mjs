#!/usr/bin/env node
// PreToolUse(Edit|Write|MultiEdit) — 고치면 안 되는 파일을 막는다.
// 1. 이미 커밋된 마이그레이션 — 더하기만(DC-22). D1은 외래 키를 끌 수 없어 부모 표 재생성이 자식 줄을 지운다(05 14-0).
// 2. 비밀값 파일(.dev.vars, .env*) — 사람이 직접 관리한다.
// 3. 설계 원본(.design/) — 이 저장소 세션에서는 읽기만. 어긋남은 docs/progress.md "발견"에 적는다.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'

const input = JSON.parse(readFileSync(0, 'utf8'))
const filePath = String(input?.tool_input?.file_path ?? '')
if (!filePath) process.exit(0)

const root = (input.cwd && tryGit(input.cwd)) || process.cwd()
const rel = relative(root, resolve(root, filePath))

function tryGit(cwd) {
  try {
    return execFileSync('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
    }).trim()
  } catch {
    return null
  }
}

function block(msg) {
  process.stderr.write(`[하네스가 막음] ${msg}\n파일: ${rel}\n`)
  process.exit(2)
}

if (rel.startsWith('.design/') || filePath.includes('/Desktop/MIRU_설계/')) {
  block(
    '설계 원본은 이 저장소 세션에서 고치지 않는다. 설계와 다른 점은 docs/progress.md "발견"과 "물을 것"에 적는다.',
  )
}

if (/(^|\/)\.dev\.vars$/.test(rel) || /(^|\/)\.env(\.(?!example$)[^/]+)?$/.test(rel)) {
  block(
    '비밀값 파일은 사람이 직접 관리한다. 새 변수가 필요하면 .dev.vars.example / .env.example에 이름만 더하고 우영에게 알린다.',
  )
}

if (/^apps\/backend\/drizzle\/.+\.(sql|json)$/.test(rel)) {
  let committed = false
  try {
    execFileSync('git', ['-C', root, 'cat-file', '-e', `HEAD:${rel}`], { stdio: 'ignore' })
    committed = true
  } catch {
    committed = false
  }
  if (committed) {
    block(
      '이미 커밋된 마이그레이션은 고치지 않는다 — 더하기만(DC-22). ' +
        '새 번호의 SQL 파일을 손으로 더하고 schema.ts를 같이 고친다(db:generate 안 씀, 스펙 03). 칸은 NULL 허용·기본값으로만 더한다.',
    )
  }
}

process.exit(0)

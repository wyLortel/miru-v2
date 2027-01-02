#!/usr/bin/env node
// SessionStart — 새 세션이 지난 일을 기억하지 못하는 문제를 메운다(Anthropic 장기 실행 하네스의 "시작 루틴").
// 여기서 출력한 글은 Claude의 맥락에 들어간다. 짧게 유지한다.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, lstatSync } from 'node:fs'
import { join } from 'node:path'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const sh = (args) => {
  try {
    return execFileSync('git', args, { cwd: input.cwd || process.cwd(), encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}
const root = sh(['rev-parse', '--show-toplevel'])
if (!root) process.exit(0)

const out = []
out.push(`## MIRU 세션 시작 정보 (하네스)`)
out.push(`브랜치: ${sh(['branch', '--show-current'])}`)
const status = sh(['status', '--short'])
out.push(`바뀐 파일: ${status ? '\n' + status.split('\n').slice(0, 15).join('\n') : '없음'}`)
out.push(`최근 커밋:\n${sh(['log', '--oneline', '-5'])}`)

const active = join(root, 'docs/plan/active')
if (existsSync(active)) {
  const plans = readdirSync(active).filter((f) => f.endsWith('.md'))
  out.push(`진행 중 계획: ${plans.length ? plans.join(', ') : '없음'}`)
}

// 인계 기록은 PR 하나 = 파일 하나(docs/progress/README.md — 한 파일에 쌓으면 PR마다 충돌했다).
const progressDir = join(root, 'docs/progress')
const notes = existsSync(progressDir)
  ? readdirSync(progressDir)
      .filter(
        (f) => /^\d{4}-\d{2}-\d{2}-.+\.md$/.test(f) && lstatSync(join(progressDir, f)).isFile(),
      )
      .sort()
      .reverse()
  : []
if (notes.length) {
  const text = readFileSync(join(progressDir, notes[0]), 'utf8')
  out.push(
    `마지막 인계 기록(docs/progress/${notes[0]}):\n${text.split('\n').slice(0, 14).join('\n')}`,
  )
  // 같은 날 안의 순서는 이름순일 뿐이다 — 그래서 그 앞 것도 이름을 보여 준다(리뷰 [4])
  if (notes.length > 1)
    out.push(`그 앞 인계(같은 날이면 순서 없음): ${notes.slice(1, 4).join(', ')}`)
} else {
  const legacy = join(root, 'docs/progress.md')
  if (existsSync(legacy)) {
    const first = readFileSync(legacy, 'utf8').split(/\n(?=## \d{4}-)/)[1]
    if (first) out.push(`마지막 인계 기록:\n${first.split('\n').slice(0, 14).join('\n')}`)
  }
}

const design = join(root, '.design')
let designOk = false
try {
  designOk = lstatSync(design).isSymbolicLink() && existsSync(join(design, '03_결정기록'))
} catch {
  designOk = false
}
out.push(
  designOk
    ? '설계 원본: .design/ 연결됨 (읽기 전용)'
    : '설계 원본: .design/ 링크 없음(다른 컴퓨터) → 이슈 댓글 "📎 설계 원본 발췌"를 읽는다(gh issue view <번호> --comments)',
)
out.push('작업 순서는 docs/workflow.md. 이슈를 맡으면 /miru-task <번호>.')

process.stdout.write(out.join('\n') + '\n')

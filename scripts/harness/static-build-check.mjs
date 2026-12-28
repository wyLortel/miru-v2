#!/usr/bin/env node
// 화면 빌드 직후 검사 — `next build && node ../../scripts/harness/static-build-check.mjs`
// 왜: D-070-2 · IF-07 "Vercel에 우리 서버 코드 0줄". next.config의 글자가 아니라 Next가 **실제로 쓴 설정**을 본다.
//   `output: 'export'`를 주석 처리하거나, isDev 정의를 바꾸거나, 배포 환경에 NODE_ENV=development를 넣으면
//   next build는 성공하고 서버 빌드를 만든다 → Vercel이 서버 함수로 배포한다. 이 검사가 그 빌드를 실패시킨다.
// 사용: node static-build-check.mjs [화면 폴더, 기본 apps/client 기준 현재 폴더]
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const dir = resolve(process.argv[2] ?? '.')
const fail = (msg) => {
  process.stderr.write(
    `[static-build-check] ${msg}\n왜: 화면 서버에 코드가 생기면 학생 글이 지나는 서버가 둘이 된다(D-070-2).\n고치는 법: apps/client/next.config.ts의 output: isDev ? undefined : 'export'를 지키고, 서버 일은 apps/backend API로 만든다.\n`,
  )
  process.exit(1)
}

let config
try {
  config = JSON.parse(readFileSync(join(dir, '.next/required-server-files.json'), 'utf8')).config
} catch {
  fail('.next/required-server-files.json이 없다 — next build 뒤에 돌린다')
}
if (config.output !== 'export') fail(`빌드 설정 output이 'export'가 아니다(지금: ${config.output})`)

let detail
try {
  detail = JSON.parse(readFileSync(join(dir, '.next/export-detail.json'), 'utf8'))
} catch {
  fail('.next/export-detail.json이 없다 — 정적 내보내기가 돌지 않았다')
}
if (!detail.success) fail('정적 내보내기가 실패했다')
for (const page of ['index.html', 'login.html'])
  if (!existsSync(join(dir, 'out', page))) fail(`out/${page}가 없다`)

console.log('static-build-check 통과: 정적 내보내기(out/)만 있다')

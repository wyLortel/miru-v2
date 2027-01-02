#!/usr/bin/env node
// 배포 중 원격 D1 일 — Actions에서만 돈다(D-070-1).
//   count <환경> <파일>    마이그레이션 전 표마다 줄 수를 파일에
//   compare <환경> <파일>  마이그레이션 뒤 다시 세어 줄었으면 멈춤
//   canary <환경>          열쇠 확인값 줄이 있는지
//   revoke-sessions <환경> 살아 있는 세션 모두 끊기
// 저장소가 공개라 기록도 공개다 → 줄 수는 찍지 않는다(AC-27.10)
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { requireTarget, root } from './check-target.mjs'

export const TABLES_SQL =
  "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' ORDER BY name"
// UNION은 D1의 항 수 제한에 걸릴 수 있어 한 줄에 칸으로 센다
export const countSql = (tables) =>
  `SELECT ${tables.map((t) => `(SELECT COUNT(*) FROM "${t}") AS "${t}"`).join(', ')}`
// 시각은 SQL이 아니라 밖에서 준다(BR-522). created_at보다 앞서면 CHECK가 거절하므로 둘 중 큰 값
export const revokeSql = (now) =>
  `UPDATE login_sessions SET revoked_at = max(${Number(now)}, created_at) WHERE revoked_at IS NULL`

// 줄었거나 사라진 표. 마이그레이션이 하나도 적용되지 않았으면 줄어든 것은 학생이 지운 것이다
export function lostTables(before, after) {
  if (before.d1_migrations === after.d1_migrations) return []
  // 0002는 학생 글 표가 생기기 전 users·login_sessions를 비우고 다시 만든다(스펙 03 M2)
  const mayReset = 'talks' in before ? [] : ['users', 'login_sessions']
  return Object.keys(before).filter(
    (t) => !(t in after) || (after[t] < before[t] && !mayReset.includes(t)),
  )
}

export const canaryProblem = (rows) =>
  rows[0]?.n === 1 ? null : '열쇠 확인값 줄이 없다 → docs/ops/deploy.md 2절 뒤 다시 돌린다'

function query(target, sql) {
  const out = run(
    'pnpm',
    ['exec', 'wrangler', 'd1', 'execute', 'DB', '--env', target, '--remote', '--json', '--command', sql],
    { cwd: join(root, 'apps/backend'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
  )
  return JSON.parse(out.slice(out.indexOf('[')))[0].results
}
// 실패한 wrangler의 출력을 통째로 찍지 않는다 — 공개 기록에 줄 수가 남는다
function run(...args) {
  try {
    return execFileSync(...args)
  } catch {
    return fail('D1에 묻지 못했다 → 토큰 권한과 D1 번호를 본다')
  }
}
const fail = (msg) => {
  console.error(`[배포 DB] ${msg}`)
  process.exit(1)
}
const counts = (target) => {
  const tables = query(target, TABLES_SQL).map((r) => r.name)
  return tables.length ? query(target, countSql(tables))[0] : {}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , job, env, file] = process.argv
  const target = requireTarget(env)
  if (job === 'count') {
    writeFileSync(file, JSON.stringify(counts(target)))
    console.log('마이그레이션 전 줄 수를 셌다')
  } else if (job === 'compare') {
    const lost = lostTables(JSON.parse(readFileSync(file, 'utf8')), counts(target))
    if (lost.length)
      fail(
        `줄이 줄어든 표: ${lost.join(', ')} → 서버를 올리지 않는다. 다시 돌리면 이 비교는 그냥 통과하니, 먼저 왜 줄었는지 본다(docs/ops/deploy.md 4절)`,
      )
    console.log('마이그레이션 뒤 줄어든 표가 없다')
  } else if (job === 'canary') {
    const problem = canaryProblem(
      query(target, "SELECT COUNT(*) AS n FROM key_canaries WHERE key_version = 'v1'"),
    )
    if (problem) fail(problem)
    console.log('열쇠 확인값 줄이 있다')
  } else if (job === 'revoke-sessions') {
    query(target, revokeSql(Date.now()))
    const [row] = query(target, 'SELECT COUNT(*) AS n FROM login_sessions WHERE revoked_at IS NULL')
    if (row.n !== 0) console.log('끊는 사이 새로 로그인한 세션이 있다')
    console.log('살아 있던 세션을 모두 끊었다')
  } else fail('count·compare·canary·revoke-sessions 중 하나')
}

// 마이그레이션 검사 시험 — `node scripts/harness/test/migrations.test.mjs`
// 05 14-0 M3: 부모 표 DROP은 D1에서 CASCADE로 학생 글을 지운다. DC-22: 적용된 마이그레이션 파일은 고치지 않는다.
// 검사가 실제로 잡는지(그리고 주석·예외 파일은 통과시키는지) 본다.
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const check = (env = {}) =>
  spawnSync('node', ['scripts/harness/check.mjs', 'migrations'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  }).status

const NEW = 'apps/backend/drizzle/9999_harness_test.sql'
function withMigration(sql, fn) {
  writeFileSync(join(root, NEW), sql)
  try {
    return fn()
  } finally {
    rmSync(join(root, NEW), { force: true })
  }
}
function withEdited(file, edit, fn) {
  const full = join(root, file)
  const saved = readFileSync(full, 'utf8')
  writeFileSync(full, edit(saved))
  try {
    return fn()
  } finally {
    writeFileSync(full, saved)
  }
}
// 비교 대상: 지금 커밋(작업 중 바뀐 파일이 없다고 보고 시험한다)
const HEAD = {
  MIGRATIONS_BASE: execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  }).trim(),
}

const cases = [
  ['지금 저장소는 migrations 검사를 통과한다', check(), 0],
  [
    '새 파일이 부모 표 users를 DROP하면 실패한다',
    withMigration('DROP TABLE users;\n', () => check()),
    1,
  ],
  [
    'IF EXISTS·따옴표·대소문자를 바꿔도 잡는다',
    withMigration('drop table if exists `talk_messages`;\n', () => check()),
    1,
  ],
  ['graph_scenes도 부모 표다', withMigration('DROP TABLE graph_scenes;\n', () => check()), 1],
  ['부모가 아닌 표의 DROP은 통과', withMigration('DROP TABLE daily_counts;\n', () => check()), 0],
  [
    '주석 속 DROP은 실행되지 않으니 통과',
    withMigration('-- DROP TABLE users;\n/* DROP TABLE talks; */\nSELECT 1;\n', () => check()),
    0,
  ],
  // #106 리뷰 [1]: 우회하던 꼴
  [
    '부모 표를 RENAME한 뒤 DROP하면 실패한다',
    withMigration(
      'ALTER TABLE users RENAME TO users_old;\nCREATE TABLE users (id TEXT);\nDROP TABLE users_old;\n',
      () => check(),
    ),
    1,
  ],
  ['"main"."users"도 잡는다', withMigration('DROP TABLE "main"."users";\n', () => check()), 1],
  ['[main].[talks]도 잡는다', withMigration('DROP TABLE [main].[talks];\n', () => check()), 1],
  ['줄을 바꾼 DROP도 잡는다', withMigration('DROP TABLE\n  answers;\n', () => check()), 1],
  [
    '마이그레이션의 DELETE FROM 부모 표는 실패한다',
    withMigration('DELETE FROM talks;\n', () => check()),
    1,
  ],
  [
    '칸 지우기(DROP COLUMN)는 실패한다',
    withMigration('ALTER TABLE settings DROP COLUMN updated_at;\n', () => check()),
    1,
  ],
  [
    '이름이 비슷한 다른 표(users_old)의 DROP은 통과',
    withMigration('DROP TABLE users_old;\n', () => check()),
    0,
  ],
  [
    '부모 표에 칸 더하기는 통과',
    withMigration('ALTER TABLE users ADD COLUMN nickname_enc TEXT;\n', () => check()),
    0,
  ],
  [
    '이미 있는 마이그레이션 파일을 고치면 실패한다',
    withEdited(
      'apps/backend/drizzle/0000_graceful_cammi.sql',
      (s) => s + '\n-- edit\n',
      () => check(HEAD),
    ),
    1,
  ],
]

let fail = 0
for (const [name, got, want] of cases) {
  const ok = got === want
  if (!ok) fail++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (exit ${got}, 기대 ${want})`)
}
process.exit(fail ? 1 : 0)

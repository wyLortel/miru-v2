// 배포 길 시험 — `node --test scripts/deploy/test/deploy.test.mjs` (harness:test에 포함, 스펙 27)
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { registerHooks } from 'node:module'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { environmentProblems } from '../check-environment.mjs'
import { loadSettings, root, targetProblems } from '../check-target.mjs'
import { canaryProblem, countSql, lostTables, revokeSql, TABLES_SQL } from '../d1.mjs'
import { screenProblems, secFetchSitePasses, settle, workerProblems } from '../live-check.mjs'

const workflow = (name) => readFileSync(join(root, '.github/workflows', name), 'utf8')
const DEPLOYS = ['deploy-stg.yml', 'deploy-prod.yml', 'revoke-sessions.yml']

// ── 문 ──
const gate = (over = {}) => ({
  can_admins_bypass: false,
  protection_rules: [{ type: 'required_reviewers', reviewers: [{ type: 'User' }] }],
  deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
  ...over,
})
const main = [{ name: 'main', type: 'branch' }]

test('[AC-27.1] 환경이 없거나 승인자·브랜치 규칙이 빠지면 운영 배포를 멈춘다', () => {
  assert.deepEqual(environmentProblems('production', gate(), main), [])
  assert.match(environmentProblems('production', null)[0], /없다/)
  assert.match(environmentProblems('production', gate({ protection_rules: [] }), main)[0], /승인자/)
  const bypass = environmentProblems('production', gate({ can_admins_bypass: true }), main)
  assert.match(bypass[0], /관리자 우회/)
  const open = gate({ deployment_branch_policy: null })
  assert.match(environmentProblems('production', open, [])[0], /main 하나가 아니다/)
  const two = [...main, { name: 'dev', type: 'branch' }]
  assert.match(environmentProblems('production', gate(), two)[0], /main 하나가 아니다/)
  const tag = [{ name: 'main', type: 'tag' }]
  assert.match(environmentProblems('production', gate(), tag)[0], /main 하나가 아니다/)
})

test('[AC-27.1] 운영 배포는 main push로만 시작하고 환경을 쓰기 전에 문을 본다', () => {
  const yml = workflow('deploy-prod.yml')
  const on = yml.slice(yml.indexOf('\non:'), yml.indexOf('\npermissions:'))
  assert.equal(on.replace(/#.*$/gm, '').trim(), 'on:\n  push:\n    branches: [main]')
  const verify = yml.indexOf('check-environment.mjs production')
  assert.ok(verify > 0 && verify < yml.indexOf('environment: production'))
  assert.match(yml, /needs: verify/)
})

test('[AC-27.2] 배포 워크플로는 권한 최소·액션 SHA 고정·설치 스크립트 끔이다', () => {
  for (const name of DEPLOYS) {
    const yml = workflow(name)
    assert.match(yml, /^permissions: \{\}$/m, name)
    for (const [, ref] of yml.matchAll(/uses: \S+@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/)
    for (const [line] of yml.matchAll(/.*pnpm install.*/g)) assert.match(line, /--ignore-scripts/)
    assert.doesNotMatch(yml, /pull_request|set -x|curl[^\n]* -\w*v/)
    // 글자로 끼워 넣으면 입력이 명령이 된다 → 값은 env로만 준다
    for (const [line] of yml.matchAll(/run: .*\$\{\{.*/g)) assert.fail(`${name}: ${line}`)
  }
})

test('[AC-27.3] 운영은 승인 뒤 첫 단계에서 이 커밋이 지금 main인지 본다', () => {
  const deploy = workflow('deploy-prod.yml').split('environment: production')[1]
  const latest = deploy.indexOf('git ls-remote origin refs/heads/main')
  assert.ok(latest > 0 && latest < deploy.indexOf('pnpm install'))
  // Hook은 main의 끝을 빌드하므로 바로 앞에서 한 번 더
  const again = deploy.lastIndexOf('git ls-remote origin refs/heads/main')
  assert.ok(again > deploy.indexOf('live-check.mjs worker') && again < deploy.indexOf('curl --fail'))
})

// ── 설정 ──
// 저장소 설정에서 자리 표시만 진짜 꼴로 바꾼 것
function ready() {
  const s = structuredClone(loadSettings())
  const { production } = s.configs
  production.d1_databases[0].database_id = '00000000-0000-4000-8000-000000000000'
  const from = production.vars.ALLOWED_ORIGINS
  const to = from.replace(/\.invalid$/, '.vercel.app')
  production.vars.ALLOWED_ORIGINS = to
  production.vars.GOOGLE_REDIRECT_URI = production.vars.GOOGLE_REDIRECT_URI.replace(from, to)
  s.vercel = JSON.parse(
    JSON.stringify(s.vercel)
      .replaceAll(new URL(from).host, new URL(to).host)
      .replace('staging.workers.invalid', 'staging.test-account.workers.dev')
      .replace('production.workers.invalid', 'production.live-account.workers.dev'),
  )
  s.releaseCheck = true
  return s
}
const messages = (target, settings) => targetProblems(target, settings).map((p) => p.msg)
const broken = (target, change) => {
  const s = ready()
  change(s)
  return messages(target, s).join('\n')
}

test('[AC-27.5] 지금 저장소 설정은 자리 표시 말고는 걸리는 것이 없다', () => {
  for (const target of ['staging', 'production']) {
    const real = targetProblems(target, loadSettings()).filter((p) => !p.placeholder)
    assert.deepEqual(real, [])
    assert.deepEqual(messages(target, ready()), [])
  }
})

test('[AC-27.4] 운영 AI가 off가 아니면 배포를 멈춘다', () => {
  for (const mode of ['mock', 'openai', undefined])
    assert.match(
      broken('production', (s) => (s.configs.production.vars.AI_MODE = mode)),
      /AC-27.4/,
    )
})

test('[AC-27.5] 자리 표시 값이 남거나 시험과 운영이 섞이면 멈춘다', () => {
  const db = (s, t) => s.configs[t].d1_databases[0]
  assert.match(
    broken('production', (s) => (db(s, 'production').database_id = 'SET-ME')),
    /D1 번호가 아직/,
  )
  assert.match(
    broken('production', (s) => (db(s, 'production').database_id = db(s, 'staging').database_id)),
    /D1이 같다/,
  )
  assert.match(
    broken('production', (s) => (s.configs.production.name = s.configs.staging.name)),
    /이름이 같다/,
  )
  assert.match(
    broken('production', (s) => {
      s.configs.production.vars.ALLOWED_ORIGINS = s.configs.staging.vars.ALLOWED_ORIGINS
    }),
    /화면 주소가 같다/,
  )
})

test('[AC-27.5] 시험과 운영이 같은 Cloudflare 계정이면 운영을 멈춘다', () => {
  const same = (s) =>
    (s.vercel.rewrites[1].destination = s.vercel.rewrites[1].destination.replace('live', 'test'))
  assert.match(broken('production', same), /같은 Cloudflare 계정/)
  // 시험 주소가 자리 표시면 비교가 헛돈다
  const unset = (s) =>
    (s.vercel.rewrites[0].destination = s.vercel.rewrites[0].destination.replace('.dev', '.invalid'))
  assert.match(broken('production', unset), /시험 Worker 주소가 아직/)
})

test('[AC-27.6] 화면 주소가 다른 환경의 Worker를 부르거나 조건 없는 rewrite가 있으면 멈춘다', () => {
  assert.match(
    broken('production', ({ vercel: { rewrites: r } }) => {
      ;[r[0].destination, r[1].destination] = [r[1].destination, r[0].destination]
    }),
    /다른 환경의 Worker/,
  )
  for (const target of ['staging', 'production'])
    assert.match(
      broken(target, (s) =>
        s.vercel.rewrites.push({ source: '/x', destination: 'https://a.b.workers.dev' }),
      ),
      /host 조건이/,
    )
  assert.match(
    broken('staging', (s) => delete s.vercel.git),
    /deploymentEnabled/,
  )
})

test('[AC-27.7] 자동 호출 기록·주소의 물음표 뒤·미리보기 주소가 켜져 있으면 멈춘다', () => {
  const logs = (observability) => (s) => (s.configs.production.observability = observability)
  for (const on of [undefined, { enabled: true }, { logs: { enabled: true } }])
    assert.match(broken('production', logs(on)), /invocation_logs/)
  const noRedact = { enabled: true, logs: { enabled: true, invocation_logs: false } }
  assert.match(broken('production', logs(noRedact)), /redact_query_string/)
  assert.match(
    broken('staging', (s) => (s.configs.staging.preview_urls = true)),
    /preview_urls/,
  )
})

test('[AC-27.8] --release 검사가 없으면 운영을 멈추고, 있으면 마이그레이션보다 먼저 돈다', () => {
  assert.match(
    broken('production', (s) => (s.releaseCheck = false)),
    /#151/,
  )
  const deploy = workflow('deploy-prod.yml')
  const order = [
    'check-target.mjs production',
    'check-deploy.mjs --release',
    'd1.mjs count production',
    'migrations apply DB --env production',
    'd1.mjs compare production',
    'd1.mjs canary production',
    'wrangler deploy --env production',
    'live-check.mjs worker production',
    'curl --fail',
    'live-check.mjs screen production',
  ].map((step) => deploy.indexOf(step))
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? 0)), `단계 순서: ${order}`)
})

// ── DB ──
function migrated(upTo) {
  const db = new DatabaseSync(':memory:')
  const dir = join(root, 'apps/backend/drizzle')
  for (const f of readdirSync(dir).sort())
    if (f.endsWith('.sql') && f < upTo) db.exec(readFileSync(join(dir, f), 'utf8'))
  return db
}
const count = (db) =>
  db.prepare(countSql(db.prepare(TABLES_SQL).all().map((r) => r.name))).get()

test('[AC-27.9] 마이그레이션 뒤 줄었거나 사라진 표를 잡는다', () => {
  const before = { d1_migrations: 4, users: 3, talks: 2 }
  assert.deepEqual(lostTables(before, { d1_migrations: 5, users: 3, talks: 2, x: 0 }), [])
  assert.deepEqual(lostTables(before, { d1_migrations: 5, users: 3, talks: 1 }), ['talks'])
  assert.deepEqual(lostTables(before, { d1_migrations: 5, users: 2, talks: 2 }), ['users'])
  assert.deepEqual(lostTables(before, { d1_migrations: 5, users: 3 }), ['talks'])
  // 마이그레이션이 없었으면 그 사이 학생이 지운 것이다
  assert.deepEqual(lostTables(before, { d1_migrations: 4, users: 3, talks: 1 }), [])
})

test('[AC-27.9] 학생 글 표가 없던 DB에서 0002가 비우는 것은 봐준다', () => {
  const before = { d1_migrations: 2, users: 3, login_sessions: 1 }
  const after = { d1_migrations: 4, users: 0, login_sessions: 0, talks: 0 }
  assert.deepEqual(lostTables(before, after), [])
  // 실제 표 이름으로도 센다
  assert.equal(count(migrated('0002')).users, 0)
  assert.equal(count(migrated('9999')).settings, 1)
})

test('[AC-27.9] 마이그레이션이 실패해도 줄 수를 비교한다', () => {
  for (const name of ['deploy-stg.yml', 'deploy-prod.yml'])
    assert.match(
      workflow(name),
      /Compare rows after migrating\n +if: \$\{\{ !cancelled\(\) && steps\.count\.outcome == 'success' \}\}/,
    )
})

test('[AC-27.10] 줄 수는 기록에 찍지 않고 비밀값은 쓰는 단계에만 준다', () => {
  const source = readFileSync(join(root, 'scripts/deploy/d1.mjs'), 'utf8')
  for (const [line] of source.matchAll(/(console\.\w+|fail)\([^)]*/g))
    assert.doesNotMatch(line, /row|counts|before|after/)
  for (const name of DEPLOYS) {
    const yml = workflow(name)
    assert.doesNotMatch(yml, /echo[^\n]*(TOKEN|HOOK|ACCOUNT)/)
    // 워크플로·job 전체에 준 env(들여쓰기 0·4칸)에는 비밀값이 없다
    for (const [, block] of yml.matchAll(/^(?:| {4})env:\n((?: {2,6}\S.*\n)+)/gm))
      assert.doesNotMatch(block, /secrets\./, name)
  }
})

test('[AC-27.11] 확인값 줄이 0개면 멈춘다', () => {
  assert.match(canaryProblem([{ n: 0 }]), /확인값 줄이 없다/)
  assert.ok(canaryProblem([]))
  assert.equal(canaryProblem([{ n: 1 }]), null)
})

test('[AC-27.11] 확인값 줄을 서버 배포보다 먼저 보는 것은 시험 환경도 같다', () => {
  const yml = workflow('deploy-stg.yml')
  const canary = yml.indexOf('d1.mjs canary staging')
  assert.ok(canary > 0 && canary < yml.indexOf('wrangler deploy --env staging'))
})

test('[AC-27.15] 세션 끊기는 살아 있는 세션에 시각만 찍고 줄을 지우지 않는다', () => {
  const db = migrated('9999')
  const T = 1_800_000_000_000
  db.prepare("INSERT INTO users VALUES ('u', 'g', NULL, 'v1', ?, ?)").run(T, T)
  const add = db.prepare('INSERT INTO login_sessions VALUES (?, ?, ?, ?, ?, ?, ?)')
  const id = (n) => `${n}`.padStart(36, '0')
  add.run(id(1), 'u', 'a'.repeat(64), T + 9, null, T, T)
  add.run(id(2), 'u', 'b'.repeat(64), T + 9, T + 1, T, T) // 이미 끊긴 것
  add.run(id(3), 'u', 'c'.repeat(64), T + 99, null, T + 50, T + 50) // 방금 만든 것
  db.exec(revokeSql(T + 5))
  const rows = db.prepare('SELECT revoked_at AS at FROM login_sessions ORDER BY id').all()
  assert.deepEqual(
    rows.map((r) => r.at),
    [T + 5, T + 1, T + 50],
  )
})

// ── 배포 뒤 ──
async function withServer(handler, fn) {
  const server = createServer(handler).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`)
  } finally {
    server.closeAllConnections()
    server.close()
  }
}
const CLEAR = '__Host-miru_signup=; Max-Age=0; Path=/; Secure'
const CSP = "object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
const screen =
  ({ logout = {}, passSite = true } = {}) =>
  (req, res) => {
    if (req.url === '/') return res.writeHead(200, { 'content-security-policy': CSP }).end()
    if (req.url.endsWith('/logout'))
      return res
        .writeHead(204, {
          'cache-control': 'no-store',
          'clear-site-data': '"cache", "cookies", "storage"',
          'set-cookie': CLEAR,
          ...logout,
        })
        .end()
    const cross = passSite && req.headers['sec-fetch-site'] === 'cross-site'
    res.writeHead(302, { location: '/', ...(!cross && { 'set-cookie': CLEAR }) }).end()
  }

test('[AC-27.12] 로그인 없이 열리는 API가 있으면 Worker 확인이 실패한다', async () => {
  const api = (me) => (req, res) =>
    res.writeHead(req.url === '/api/v2/health' ? 200 : req.url === '/api/v2/me' ? me : 401).end()
  assert.deepEqual(await withServer(api(401), workerProblems), [])
  assert.match((await withServer(api(200), workerProblems))[0], /\/me가 200/)
})

test('[AC-27.12] 한 번 통과한 뒤 깨지면 통과로 치지 않는다', async () => {
  const answers = [[], ['깨짐'], [], [], []]
  const check = async () => answers.shift() ?? ['끝']
  assert.deepEqual(await settle(check, { tries: 4, seconds: 0, passes: 3 }), [
    '확인이 이어서 통과하지 않았다',
  ])
  answers.splice(0, answers.length, [], ['깨짐'], [], [], [])
  assert.deepEqual(await settle(check, { tries: 5, seconds: 0, passes: 3 }), [])
})

test('[AC-27.13] 로그아웃 헤더가 사라지거나 두 번 오면 화면 확인이 실패한다', async () => {
  const run = (logout) => withServer(screen({ logout }), screenProblems)
  assert.deepEqual(await run({}), [])
  assert.match((await run({ 'cache-control': ['no-store', 'no-store'] }))[0], /no-store/)
  assert.match((await run({ 'clear-site-data': '' }))[0], /Clear-Site-Data/)
  assert.match((await run({ 'clear-site-data': '"cache"' }))[0], /Clear-Site-Data/)
  const twice = ['"cache", "cookies", "storage"', '"cache", "cookies", "storage"']
  assert.match((await run({ 'clear-site-data': twice }))[0], /Clear-Site-Data/)
  assert.match((await run({ 'set-cookie': [CLEAR, CLEAR] }))[0], /쿠키 삭제/)
})

test('[AC-27.14] Sec-Fetch-Site가 서버까지 닿는지 가려낸다', async () => {
  assert.equal(await withServer(screen(), secFetchSitePasses), true)
  assert.equal(await withServer(screen({ passSite: false }), secFetchSitePasses), false)
})

// ── 열쇠 확인값 ──
const makeCanary = (input) =>
  spawnSync('node', [join(root, 'scripts/deploy/make-canary.mjs')], { input, encoding: 'utf8' })

test('[AC-27.16] 만든 확인값 줄을 서버 코드가 그 열쇠로만 푼다', async () => {
  registerHooks({
    resolve: (name, context, next) =>
      next(name.startsWith('.') && !/\.\w+$/.test(name) ? `${name}.ts` : name, context),
  })
  const { sealKeyFor } = await import('../../../apps/backend/src/crypto/canary.ts')
  const key = btoa('test'.repeat(8))
  const { stdout, stderr } = makeCanary(`${key}\n`)
  assert.ok(!(stdout + stderr).includes(key))
  const db = migrated('9999')
  db.exec(stdout)
  const d1 = {
    prepare: (sql) => ({ bind: (...v) => ({ first: async () => db.prepare(sql).get(...v) }) }),
  }
  assert.equal((await sealKeyFor({ TEXT_KEY_V1: key }, d1)).version, 'v1')
  await assert.rejects(sealKeyFor({ TEXT_KEY_V1: btoa('TEST'.repeat(8)) }, d1), /key unavailable/)
})

test('[AC-27.16] 열쇠 꼴이 아니면 멈추고 받은 값을 찍지 않는다', () => {
  const { status, stdout, stderr } = makeCanary('not-a-key')
  assert.equal(status, 1)
  assert.ok(!(stdout + stderr).includes('not-a-key'))
})

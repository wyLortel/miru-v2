// 배포 설정 검사. `--release`는 운영에 나가기 직전 검사 — 배포 워크플로가 부를 것이다(#153, 스펙 26)
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { experimental_readRawConfig, unstable_readConfig as readConfig } from 'wrangler'
import { CLEANUP_CRON, DAILY_CRON } from './src/cleanup/crons.ts'

const defaults = readConfig({ config: 'wrangler.jsonc' })
const staging = readConfig({ config: 'wrangler.jsonc', env: 'staging' })
// cron 글자가 코드와 다르면 청소가 아무 일도 안 하고 지나간다(스펙 24 AC-24.9)
for (const config of [defaults, staging])
  assert.deepEqual(config.triggers.crons, [CLEANUP_CRON, DAILY_CRON])
assert.equal(defaults.vars.APP_ENV, 'production')
assert.equal(staging.vars.APP_ENV, 'staging')
assert.equal(staging.vars.AI_MODE, 'mock')
const db = (config) => config.d1_databases.find((item) => item.binding === 'DB')
assert.equal(db(staging).database_name, 'miru-staging')
assert.ok(db(staging).database_id && db(staging).database_id !== db(defaults).database_id)
const callback = new URL(staging.vars.GOOGLE_REDIRECT_URI)
assert.equal(callback.protocol, 'https:')
assert.equal(callback.origin, staging.vars.ALLOWED_ORIGINS)

const health = readConfig({ config: 'wrangler.health.jsonc' })
assert.equal(health.name, 'miru-backend-staging')
assert.equal(health.name, staging.name)
assert.equal(health.vars.APP_ENV, 'staging')
assert.equal(health.d1_databases.length, 0)
assert.ok(health.main.endsWith('/src/staging-health.ts'))

// 낱말 목록(스펙 26). Node가 .ts를 바로 읽지만 src의 import에는 확장자가 없어 붙여 준다
registerHooks({
  resolve: (name, context, next) =>
    next(/^\.\.?\/(?!.*\.\w+$)/.test(name) ? `${name}.ts` : name, context),
})
const { careProblems } = await import('./src/turnPolicy/careCheck.ts')
const { CARE_WORDS } = await import('./src/turnPolicy/careWords.ts')
const { HELP_LINES } = await import('./src/guard/phrases.ts')
const problems = careProblems(CARE_WORDS, HELP_LINES)
// 가짜 AI인 동안은 우영이 낱말을 정하는 사이 다른 PR을 막지 않는다(AC-26.6)
// off는 AI를 아예 부르지 않아 낱말 목록이 쓰이지 않는다(#153 운영 첫 값) → mock과 같이 본다. 그 밖의 값(오타 포함)은 실제 AI로 본다
// 환경 이름을 적어 두면 새 환경(production)만 실제 AI일 때 조용히 지나간다 → 설정 파일의 환경을 모두 본다
const { rawConfig } = experimental_readRawConfig({ config: 'wrangler.jsonc' })
const NO_REAL_AI = ['mock', 'off']
const realAi = [undefined, ...Object.keys(rawConfig.env)].some(
  (env) => !NO_REAL_AI.includes(readConfig({ config: 'wrangler.jsonc', env }).vars.AI_MODE),
)
if (process.argv.includes('--release') || realAi) assert.deepEqual(problems, [])
else for (const problem of problems) console.warn(`운영 배포 전에 고칠 것: ${problem}`)

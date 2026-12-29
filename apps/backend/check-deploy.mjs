import assert from 'node:assert/strict'
import { unstable_readConfig as readConfig } from 'wrangler'

const defaults = readConfig({ config: 'wrangler.jsonc' })
const staging = readConfig({ config: 'wrangler.jsonc', env: 'staging' })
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

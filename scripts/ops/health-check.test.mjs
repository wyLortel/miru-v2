// 아침 점검 시험 — `node --test scripts/ops/health-check.test.mjs` (CI, 스펙 34)
// 가짜 서버 둘(점검 창구·Slack)을 띄우고 스크립트를 진짜 프로세스로 돌린다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { callHealth, problemsOf } from './health-check.mjs'

const SCRIPT = fileURLToPath(new URL('./health-check.mjs', import.meta.url))
const TOKEN = 'test'.repeat(8)
const SECRET = '카나리-합성문장-7731'
const GOOD = {
  cleanup_age_min: 55,
  expired_talks: 0,
  canary_ok: true,
  ai_auth_errors_24h: 0,
  ai_enabled: 1,
  ai_yesterday: { calls: 42, fail: 2, fallback: 1 },
  errors_24h: {},
}

async function listen(t, handler) {
  const server = createServer(handler)
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return `http://127.0.0.1:${server.address().port}`
}

const json =
  (body, status = 200) =>
  (_req, res) =>
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

// 한 번 돌린 결과: 끝난 값, 공개 로그, Slack이 받은 글, 점검 창구가 받은 요청
async function run(t, mode, { health = json(GOOD), slackStatus = 200, env = {} } = {}) {
  const seen = { slack: [], health: [] }
  const base = await listen(t, (req, res) => {
    seen.health.push({ url: req.url, token: req.headers['x-ops-token'] })
    health(req, res)
  })
  const slack = await listen(t, (req, res) => {
    let body = ''
    req.on('data', (part) => (body += part))
    req.on('end', () => {
      seen.slack.push(JSON.parse(body).text)
      res.writeHead(slackStatus).end(SECRET)
    })
  })
  const child = spawn(process.execPath, [SCRIPT, mode], {
    env: {
      PATH: process.env.PATH,
      OPS_HEALTH_URL: base,
      OPS_HEALTH_TOKEN: TOKEN,
      SLACK_WEBHOOK_URL: `${slack}/hook`,
      ...env,
    },
  })
  let log = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => (log += part))
  const code = await new Promise((done) => child.on('close', done))
  return { ...seen, code, log }
}

test('[AC-34.10] 기준을 넘은 것마다 [장애] 한 줄이 나온다', () => {
  const ai = (calls, fail) => ({ ai_yesterday: { calls, fail, fallback: 0 } })
  const cases = [
    [{}, null],
    [{ cleanup_age_min: 180 }, null],
    [{ cleanup_age_min: 181 }, '[장애] 자동 청소 멈춤 · 마지막 성공 181분 전 (기준 180분)'],
    [{ cleanup_age_min: null }, '[장애] 자동 청소 멈춤 · 성공 기록 없음'],
    [{ expired_talks: 1 }, '[장애] 지워야 할 대화가 남음 · 1개'],
    [{ canary_ok: false }, '[장애] 글 열쇠 확인 실패'],
    [{ ai_auth_errors_24h: 3 }, '[장애] AI 열쇠 거절됨 · 3번'],
    [{ ai_enabled: 0 }, '[장애] AI 비상 스위치 꺼짐'],
    [ai(9, 9), null],
    [ai(10, 5), null],
    [ai(10, 6), '[장애] AI 실패 많음 · 어제 10번 중 6번 (기준 절반)'],
  ]
  for (const [over, line] of cases)
    assert.deepEqual(problemsOf({ ...GOOD, ...over }), line ? [line] : [], JSON.stringify(over))
  const all = { cleanup_age_min: null, expired_talks: 2, canary_ok: false, ai_enabled: 0 }
  assert.equal(problemsOf({ ...GOOD, ...all }).length, 4)
})

test('[AC-34.10] 모두 정상이면 알림 없이 성공으로 끝난다', async (t) => {
  const r = await run(t, 'check')
  assert.equal(r.code, 0)
  assert.deepEqual(r.slack, [])
  assert.deepEqual(r.health, [{ url: '/api/v2/ops/health', token: TOKEN }])
})

test('[AC-34.11] 아침 점검: 응답 없음·시간 초과·5xx·401·다른 모양이면 [장애] 알림을 보낸다', async (t) => {
  const secretIn = (status) => json({ error: { code: SECRET } }, status)
  const cases = [
    ['NO_RESPONSE', (req) => req.socket.destroy()],
    ['HTTP_5XX', secretIn(500)],
    ['HTTP_5XX', secretIn(503)],
    ['UNAUTHORIZED', secretIn(401)],
    ['HTTP_OTHER', secretIn(404)],
    ['HTTP_OTHER', (_req, res) => res.writeHead(302, { location: '/elsewhere' }).end()],
    ['BAD_SHAPE', (_req, res) => res.end(`<html>${SECRET}`)],
    ['BAD_SHAPE', json(null)],
    ['BAD_SHAPE', json({ status: 'ok' })],
  ]
  for (const [code, health] of cases) {
    const r = await run(t, 'check', { health })
    assert.equal(r.code, 1, code)
    assert.deepEqual(r.slack, [`[장애] 운영 점검 실패 · ${code}`])
    assert.equal(r.health.length, 1, '다시 부르지 않는다')
  }
})

test('[AC-34.11] 머리말만 오고 본문이 안 와도 정한 시간에 TIMEOUT이다', async (t) => {
  const silent = await listen(t, () => {})
  const half = await listen(t, (_req, res) => void res.writeHead(200).write('{'))
  for (const base of [silent, half])
    assert.deepEqual(await callHealth(base, TOKEN, 200), { code: 'TIMEOUT' })
})

test('[AC-34.11] 주소나 토큰이 없거나 암호화되지 않은 주소면 부르지 않고 NOT_CONFIGURED다', async (t) => {
  for (const env of [
    { OPS_HEALTH_URL: '' },
    { OPS_HEALTH_TOKEN: '' },
    { OPS_HEALTH_URL: 'http://ops.invalid' },
    { OPS_HEALTH_URL: 'ops' },
  ]) {
    const r = await run(t, 'check', { env })
    assert.equal(r.code, 1)
    assert.deepEqual(r.slack, ['[장애] 운영 점검 실패 · NOT_CONFIGURED'])
    assert.equal(r.health.length, 0)
  }
})

test('[AC-34.12] 정해 둔 칸이 아닌 값과 숫자가 아닌 값은 Slack에 가지 않는다', async (t) => {
  const extra = await run(t, 'check', {
    health: json({ ...GOOD, expired_talks: 2, user_id: SECRET }),
  })
  assert.deepEqual(extra.slack, ['[장애] 지워야 할 대화가 남음 · 2개'])
  for (const over of [
    { expired_talks: SECRET },
    { cleanup_age_min: SECRET },
    { ai_auth_errors_24h: -1 },
    { canary_ok: SECRET },
    { ai_enabled: SECRET },
    { ai_yesterday: { calls: 42, fail: SECRET, fallback: 0 } },
    { ai_yesterday: { calls: 42, fail: 1, fallback: 0.5 } },
    { ai_yesterday: null },
    { errors_24h: null },
    { errors_24h: { [SECRET]: 1 } },
    { errors_24h: { q_1f2e: 1 } },
    { errors_24h: { UNCAUGHT: SECRET } },
  ]) {
    const r = await run(t, 'check', { health: json({ ...GOOD, ...over }) })
    assert.deepEqual(r.slack, ['[장애] 운영 점검 실패 · BAD_SHAPE'], JSON.stringify(over))
  }
})

test('[AC-34.19] 지난 24시간의 오류를 코드 ×건수로 함께 보내고, 오류만으로는 실패가 아니다', async (t) => {
  const errors_24h = { AI_TIMEOUT: 12, UNCAUGHT: 3 }
  const line = '지난 24시간: AI_TIMEOUT ×12, UNCAUGHT ×3'
  const ok = await run(t, 'check', { health: json({ ...GOOD, errors_24h }) })
  assert.deepEqual([ok.code, ok.slack], [0, [line]])
  const bad = await run(t, 'check', { health: json({ ...GOOD, errors_24h, ai_enabled: 0 }) })
  assert.deepEqual([bad.code, bad.slack], [1, [`[장애] AI 비상 스위치 꺼짐\n${line}`]])
  const lost = await run(t, 'check', { health: json({ ...GOOD, errors_24h }), slackStatus: 500 })
  assert.equal(lost.code, 1, '묶음을 못 보냈으면 메일이라도 가야 한다')
})

test('[AC-34.13] Slack 전송이 실패해도 실행은 실패로 끝나고 다시 보내지 않는다', async (t) => {
  const bad = { health: json({ ...GOOD, ai_enabled: 0 }) }
  const refused = await run(t, 'check', { ...bad, slackStatus: 500 })
  assert.equal(refused.code, 1)
  assert.equal(refused.slack.length, 1)
  for (const SLACK_WEBHOOK_URL of ['', 'not a url']) {
    const r = await run(t, 'check', { ...bad, env: { SLACK_WEBHOOK_URL } })
    assert.equal(r.code, 1)
    assert.match(r.log, /Slack 전송 실패/)
  }
})

test('[AC-34.14] 훈련 알림: [훈련] 머리말이고 서버를 부르지 않는다', async (t) => {
  const r = await run(t, 'drill')
  assert.equal(r.code, 0)
  assert.deepEqual(r.slack, ['[훈련] 알림 시스템 정상 작동'])
  assert.equal(r.health.length, 0)
  assert.equal((await run(t, 'drill', { slackStatus: 404 })).code, 1)
})

test('[AC-34.15] 공개 로그에 점검 숫자·토큰·주소·받은 글이 없다', async (t) => {
  const numbers = { ...GOOD, cleanup_age_min: 7731, expired_talks: 7732 }
  const runs = [
    await run(t, 'check', { health: json(numbers) }),
    await run(t, 'check', { health: json(numbers), slackStatus: 500 }),
    await run(t, 'check', { health: json({ error: SECRET }, 500) }),
    await run(t, 'check', {
      health: json(numbers),
      env: { SLACK_WEBHOOK_URL: `http://127.0.0.1:1/${SECRET}` },
    }),
    await run(t, 'drill'),
  ]
  for (const { log } of runs) {
    assert.notEqual(log.trim(), '')
    assert.doesNotMatch(log, new RegExp(`\\d|${TOKEN}|${SECRET}|http`))
  }
})

test('[AC-34.16] 워크플로는 저장소 읽기 권한·SHA 고정·Environment ops만 쓴다', () => {
  const root = new URL('../../', import.meta.url)
  const yml = readFileSync(new URL('.github/workflows/ops-check.yml', root), 'utf8')
  assert.match(yml, /^permissions: \{\}$/m)
  assert.deepEqual(
    yml
      .match(/^ {4}permissions:\n(?: {6}.*\n)+/m)?.[0]
      .trim()
      .split('\n'),
    ['permissions:', '      contents: read'],
  )
  assert.match(yml, /^ {4}environment: ops$/m)
  const uses = [...yml.matchAll(/uses: \S+@(\S+)/g)]
  assert.ok(uses.length > 0)
  for (const [, ref] of uses) assert.match(ref, /^[0-9a-f]{40}$/)
  assert.doesNotMatch(yml, /pull_request|set -x|echo|run: .*\$\{\{/)
  // 훈련을 고르는 글자가 cron 줄과 다르면 매달 1일에도 훈련이 안 온다
  const crons = [...yml.matchAll(/- cron: '([^']+)'/g)].map((m) => m[1])
  assert.deepEqual(crons, ['0 0 * * *', '0 0 1 * *'])
  assert.ok(yml.includes(`github.event.schedule == '${crons[1]}' && 'drill'`))
})

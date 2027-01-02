#!/usr/bin/env node
// 배포 설정 검사 — node scripts/deploy/check-target.mjs <staging|production>
// DB를 건드리기 전에 돈다. 하나라도 걸리면 배포가 멈춘다(스펙 27 AC-27.4~27.8).
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
export const TARGETS = ['staging', 'production']
const API = '/api/v2/:path*'
// 운영 mock: 준비된 물음이 교수님 말처럼 학생에게 보인다. 실제 AI는 #151이 합쳐진 뒤 이 줄을 고치는 PR로 켠다
const AI_MODE = { staging: 'mock', production: 'off' }

const hostOf = (url) => {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}
// 화면 주소(host) → 그 주소가 부르는 rewrite들
export const rulesFor = (vercel, host) =>
  (vercel.rewrites ?? []).filter((r) => r.has?.some((h) => h.type === 'host' && h.value === host))

// placeholder: 우영이 진짜 값을 넣기 전까지 남아 있는 자리 표시. CI는 봐주고 배포는 멈춘다
export function targetProblems(target, { configs, vercel, releaseCheck }) {
  const problems = []
  const bad = (msg, placeholder = false) => problems.push({ msg, placeholder })
  const config = configs[target]
  const other = configs[TARGETS.find((t) => t !== target)]
  const { vars } = config

  if (vars.APP_ENV !== target) bad(`APP_ENV가 ${vars.APP_ENV}다 → ${target}이어야 한다`)
  if (vars.AI_MODE !== AI_MODE[target])
    bad(`AI_MODE가 ${vars.AI_MODE}다 → ${target}은 ${AI_MODE[target]}만 내보낸다(AC-27.4)`)
  if (config.preview_urls !== false) bad('preview_urls를 끈다(AC-27.7)')
  if (config.observability?.logs?.invocation_logs !== false)
    bad('invocation_logs가 false가 아니다 — 헤더·IP가 남는다(06 B4)')
  if (config.observability?.redact_query_string !== true)
    bad('redact_query_string이 true가 아니다 — 주소에 로그인 코드가 남는다(AC-27.7)')

  const dbOf = (c) => c.d1_databases.find((d) => d.binding === 'DB')
  const db = dbOf(config)
  if (!/^[0-9a-f-]{36}$/.test(db?.database_id ?? '')) bad('D1 번호가 아직 없다', true)
  if (db?.database_id === dbOf(other)?.database_id) bad('시험과 운영의 D1이 같다(AC-27.5)')
  if (db?.database_id === dbOf(configs.local)?.database_id) bad('로컬 개발용 D1이다(AC-27.5)')
  if (config.name === other.name) bad('시험과 운영의 Worker 이름이 같다(AC-27.5)')

  const origin = vars.ALLOWED_ORIGINS
  const host = hostOf(origin)
  if (origin !== `https://${host}`) bad('ALLOWED_ORIGINS는 https 주소 하나여야 한다')
  if (host.endsWith('.invalid')) bad('화면 주소가 아직 없다', true)
  if (origin === other.vars.ALLOWED_ORIGINS) bad('시험과 운영의 화면 주소가 같다(AC-27.5)')
  if (vars.GOOGLE_REDIRECT_URI !== `${origin}/api/v2/auth/google/callback`)
    bad('GOOGLE_REDIRECT_URI가 화면 주소의 콜백이 아니다')

  // 모르는 주소(미리보기)에서 학생 글이 어느 서버로든 가지 않게: 모든 rewrite는 host 조건 하나뿐
  const known = TARGETS.map((t) => hostOf(configs[t].vars.ALLOWED_ORIGINS))
  for (const r of vercel.rewrites ?? [])
    if (r.has?.length !== 1 || r.has[0].type !== 'host' || !known.includes(r.has[0].value))
      bad(`host 조건이 시험·운영 주소 하나가 아닌 rewrite가 있다: ${r.source}(AC-27.6)`)
  const rules = rulesFor(vercel, host)
  if (rules.length !== 1 || rules[0].source !== API) bad(`${host}의 rewrite가 하나가 아니다`)
  else {
    const worker = hostOf(rules[0].destination)
    if (rules[0].destination !== `https://${worker}${API}`)
      bad('rewrite 목적지는 https Worker 주소의 /api/v2다')
    if (!worker.startsWith(`${config.name}.`))
      bad(`${host}가 다른 환경의 Worker(${worker})를 부른다(AC-27.6)`)
    if (worker.endsWith('.invalid')) bad('Worker 주소가 아직 없다', true)
    else if (!/^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(worker))
      bad(`${worker}는 Workers 주소가 아니다`)
  }
  // workers.dev 이름은 계정마다 하나다. 같은 계정이면 승인 없는 시험 토큰으로 운영 Worker·D1을 바꿀 수 있다
  const account = (c) =>
    hostOf(rulesFor(vercel, hostOf(c.vars.ALLOWED_ORIGINS))[0]?.destination).split('.')[1]
  if (target === 'production' && account(config) === account(other))
    bad(
      '시험과 운영이 같은 Cloudflare 계정이다(AC-27.5)',
      hostOf(rules[0]?.destination).endsWith('.invalid'),
    )
  // 시험 주소가 자리 표시면 위 비교가 아무것도 비교하지 않는다
  if (
    target === 'production' &&
    !hostOf(rulesFor(vercel, hostOf(other.vars.ALLOWED_ORIGINS))[0]?.destination).endsWith(
      '.workers.dev',
    )
  )
    bad('시험 Worker 주소가 아직 없다 → 시험 환경을 먼저 끝낸다', true)
  // 자동 배포가 켜져 있으면 승인·서버보다 화면이 먼저 나간다(06 A10)
  if (vercel.git?.deploymentEnabled !== false) bad('vercel.json git.deploymentEnabled를 끈다')

  // 지금 check-deploy.mjs는 모르는 인자를 무시하고 통과한다 → 검사가 있는지부터 본다(AC-27.8)
  if (target === 'production' && !releaseCheck)
    bad('check-deploy.mjs에 --release 검사가 없다 → #151을 먼저 합친다', true)
  return problems
}

export function loadSettings() {
  const backend = join(root, 'apps/backend')
  const { unstable_readConfig: read } = createRequire(join(backend, 'package.json'))('wrangler')
  const config = join(backend, 'wrangler.jsonc')
  return {
    configs: {
      local: read({ config }),
      staging: read({ config, env: 'staging' }),
      production: read({ config, env: 'production' }),
    },
    vercel: JSON.parse(readFileSync(join(root, 'apps/client/vercel.json'), 'utf8')),
    releaseCheck: readFileSync(join(backend, 'check-deploy.mjs'), 'utf8').includes('--release'),
  }
}

export function requireTarget(value) {
  if (TARGETS.includes(value)) return value
  console.error(`환경은 ${TARGETS.join('·')} 중 하나다`)
  process.exit(1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = requireTarget(process.argv[2])
  const problems = targetProblems(target, loadSettings())
  for (const { msg } of problems) console.error(`[배포 설정] ${target}: ${msg}`)
  if (problems.length) process.exit(1)
  console.log(`배포 설정 통과: ${target}`)
}

#!/usr/bin/env node
// 배포 뒤 확인 — 학생 계정 없이 본다.
//   worker <환경>          Worker 주소를 직접(AC-27.12, S12)
//   screen <환경> <커밋>   화면 주소를 지나서(AC-27.13·27.14, S8·E4)
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { loadSettings, requireTarget, rulesFor } from './check-target.mjs'

// 값이 없는 가짜 가입 대기 쿠키. 서버는 있는지만 보고 지우므로 세션·DB 없이 쿠키 삭제를 볼 수 있다(auth/signup.ts)
const SIGNUP = '__Host-miru_signup'
const clears = (response) =>
  response.headers.getSetCookie().filter((c) => c.startsWith(`${SIGNUP}=;`) && /Max-Age=0/i.test(c))
    .length

export async function workerProblems(worker) {
  const problems = []
  for (const [path, want] of [
    ['/api/v2/health', 200],
    ['/api/v2/me', 401],
    ['/api/v2/ops/health', 401],
  ]) {
    const { status } = await fetch(worker + path, { redirect: 'manual' })
    if (status !== want) problems.push(`${path}가 ${status}다(기대 ${want})`)
  }
  return problems
}

export async function screenProblems(screen) {
  const problems = []
  const home = await fetch(screen)
  const csp = home.headers.get('content-security-policy') ?? ''
  for (const part of ["object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'"])
    if (!csp.includes(part)) problems.push(`화면 CSP에 ${part}가 없다(S8)`)

  // E4: Vercel의 headers 규칙과 Worker의 헤더가 겹쳐 사라지거나 두 번 오지 않는지
  const logout = await fetch(`${screen}/api/v2/auth/logout`, {
    method: 'POST',
    headers: { origin: screen, 'content-type': 'application/json', cookie: `${SIGNUP}=test` },
  })
  if (logout.status !== 204) problems.push(`로그아웃이 ${logout.status}다(기대 204)`)
  if (logout.headers.get('cache-control') !== 'no-store')
    problems.push(`로그아웃 Cache-Control이 no-store 하나가 아니다`)
  const siteData = logout.headers.get('clear-site-data') ?? ''
  if (!siteData || new Set(siteData.split(/,\s*/)).size !== siteData.split(/,\s*/).length)
    problems.push('로그아웃 Clear-Site-Data가 한 번 오지 않았다')
  if (clears(logout) !== 1) problems.push('로그아웃 쿠키 삭제가 한 번 오지 않았다')
  return problems
}

// 다른 사이트에서 온 시작 요청만 쿠키를 그대로 둔다(스펙 21 AC-2.1) → 두 요청의 답이 다르면 헤더가 닿은 것
export async function secFetchSitePasses(screen) {
  const start = (site) =>
    fetch(`${screen}/api/v2/auth/google`, {
      redirect: 'manual',
      headers: { 'sec-fetch-site': site, cookie: `${SIGNUP}=test` },
    })
  return clears(await start('same-origin')) === 1 && clears(await start('cross-site')) === 0
}

async function retry(check, tries, seconds) {
  let problems = []
  for (let i = 0; i < tries; i++) {
    if (i) await sleep(seconds * 1000)
    try {
      problems = await check()
    } catch (error) {
      problems = [`닿지 못했다(${error.cause?.code ?? error.name})`]
    }
    if (!problems.length) return
  }
  for (const msg of problems) console.error(`[배포 확인] ${msg}`)
  process.exit(1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , part, env, commit] = process.argv
  const target = requireTarget(env)
  const { configs, vercel } = loadSettings()
  const screen = configs[target].vars.ALLOWED_ORIGINS
  if (part === 'worker') {
    const worker = new URL(rulesFor(vercel, new URL(screen).host)[0].destination).origin
    await retry(() => workerProblems(worker), 6, 10)
    console.log('Worker 확인 통과')
  } else if (part === 'screen' && commit) {
    // Deploy Hook은 "받았다"만 답한다. 그 커밋의 화면이 뜰 때까지 기다려야 진짜 성공이다
    await retry(
      async () => {
        const live = (await (await fetch(`${screen}/version.json`)).json()).commit
        return live === commit ? [] : [`화면이 아직 ${commit}이 아니다(지금 ${live})`]
      },
      40,
      15,
    )
    await retry(() => screenProblems(screen), 3, 10)
    if (!(await secFetchSitePasses(screen)))
      console.log(
        '::warning::Vercel이 Sec-Fetch-Site를 Worker까지 넘기지 않는다 — 남의 글은 안전하지만 다른 사이트 링크로 로그아웃될 수 있다(스펙 21 AC-2.1)',
      )
    else console.log('Sec-Fetch-Site가 Worker까지 닿는다')
    console.log('화면 확인 통과')
  } else {
    console.error('worker <환경> 또는 screen <환경> <커밋>')
    process.exit(1)
  }
}

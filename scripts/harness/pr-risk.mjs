#!/usr/bin/env node
// PR 위험도 분류 — `pnpm harness:pr-risk [--base origin/dev] [--md]`
// 왜: 모든 PR을 사람이 줄마다 읽을 수는 없다(1인 개발). 사람의 눈은 "틀리면 비싼 곳"에만 쓴다.
// 위험도는 LLM이 아니라 이 스크립트가 **결정적으로** 정한다(경로·내용 규칙). AI 리뷰어는 등급을 올릴 수만 있고 내릴 수 없다.
// 기준과 이유: docs/review-policy.md
//   must = 🔴 사람이 꼭 본다(그 줄까지)   skim = 🟡 사람은 검토 꾸러미만   auto = 🟢 자동 검사로 끝(AI 리뷰어 안 부름)
import { execFileSync } from 'node:child_process'

const argBase = process.argv.indexOf('--base')
const base = argBase > -1 ? process.argv[argBase + 1] : 'origin/dev'
const asMd = process.argv.includes('--md')
const git = (args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

const range = `${base}...HEAD`
const files = git(['diff', '--name-status', range])
  .split('\n')
  .filter(Boolean)
  .map((l) => {
    const [status, ...rest] = l.split('\t')
    return { status: status[0], path: rest.at(-1), from: rest[0] }
  })
const numstat = git(['diff', '--numstat', range]).split('\n').filter(Boolean)
const changedLines = numstat.reduce((n, l) => {
  const [a, d] = l.split('\t')
  return n + (Number(a) || 0) + (Number(d) || 0)
}, 0)

// ── 경로 규칙: [등급, 정규식, 왜(큰일·근거)] — 위에서부터 첫 번째로 맞는 규칙 ──
const PATH_RULES = [
  // 🔴 되돌릴 수 없거나, 큰일 4가지와 바로 닿는 곳
  [
    'must',
    /(^|\/)(vitest|drizzle)\.config\.(ts|mjs)$|(^|\/)tsconfig[\w.]*\.json$/,
    '시험·타입·DB 설정 — 진짜 D1 시험이나 strict를 끄는 길(DC-22)',
  ],
  [
    'must',
    /^apps\/backend\/src\/shared\/batch|\/repo\.ts$/,
    '쓰기 묶음 도우미·repo — 글이 사라짐(I2·I4), 0줄 UPDATE 함정',
  ],
  [
    'must',
    /^docs\/(review-policy|workflow)\.md$/,
    '검토 등급·작업 순서 — 문을 약하게 하는 변경은 문을 지나야 한다',
  ],
  [
    'must',
    /^apps\/backend\/(drizzle\/|src\/db\/schema\.ts)/,
    'DB 모양 — 되돌리기 어렵다(D1은 FK를 못 끔, 더하기만 DC-22, I3·I4)',
  ],
  [
    'must',
    /^apps\/backend\/src\/(auth|consent|account)\//,
    '로그인·동의·탈퇴 — 남의 글(I6)·동의 없는 전송(I7)',
  ],
  [
    'must',
    /^apps\/backend\/src\/app\/(originCheck|requireSession|securityHeaders)/,
    '세션·CSRF·보안 헤더 — 남의 글(I6)',
  ],
  ['must', /^apps\/backend\/src\/crypto\//, '학생 글 잠그기 — 평문 노출(I1)'],
  [
    'must',
    /^apps\/backend\/src\/(aiGateway|settings|limits)\//,
    '밖으로 나가는 한 곳 — 동의·비상 스위치·비용(I7·I12)',
  ],
  [
    'must',
    /^apps\/backend\/src\/(wrapup|cleanup)\/|finishBatch|\.repo\.ts$/,
    '쓰기·지우기 묶음 — 글이 사라짐(I2·I4·I8)',
  ],
  [
    'must',
    /^apps\/backend\/src\/(logging|guard)\//,
    '로그·AI 출력 검사 — 학생 글 유출(I1), 안 한 말(I8)',
  ],
  [
    'must',
    /^(\.claude\/|AGENTS\.md|CLAUDE\.md|scripts\/(harness|deploy)\/|\.github\/|lint-staged|\.husky\/)/,
    '하네스·검사 자체 — 문을 약하게 하는 변경은 문을 지나야 한다',
  ],
  [
    'must',
    /eslint\.config\.mjs$|\.prettierignore$|\.gitignore$/,
    '검사·무시 규칙 — 검사를 끄는 길',
  ],
  [
    'must',
    /(^|\/)package\.json$|pnpm-lock\.yaml$|\.npmrc$|pnpm-workspace\.yaml$/,
    '의존성 — 공급망(07 3-9)',
  ],
  [
    'must',
    /wrangler\.jsonc$|vercel\.json$|next\.config\.ts$|\.dev\.vars\.example$|\.env\.example$/,
    '배포·프록시·비밀값 이름 — 운영 설정(D-070)',
  ],
  // 🟡 사람의 판단이 필요하지만 줄마다 읽을 필요는 없는 곳
  [
    'skim',
    /^apps\/backend\/src\/(prompts|catalog)\/|^apps\/backend\/src\/.*periods/,
    'AI 교수님 말투·문항 내용 — 북극성(D-018), 정답이 코드에 없음',
  ],
  ['skim', /^apps\/backend\/src\//, '서버 로직 — AI 리뷰 결과 중 애매한 것만'],
  [
    'skim',
    /^apps\/client\/(lib|_components\/auth|app\/providers)/,
    '화면의 로그인·가리기 로직 — 공용 PC',
  ],
  ['skim', /^docs\/(design-system\.md|plan\/)/, '디자인 기준·실행 계획 — harness:check의 기준'],
  [
    'skim',
    /^docs\/((core-beliefs|architecture|writing-guide)\.md$|(adr|domain|spec)\/)/,
    '규칙·스펙 문서(adr·domain·spec) — 규칙이 바뀌면 모든 PR이 바뀐다',
  ],
  // 🟢 자동 검사로 충분(AI 리뷰어 안 부름 — 위험한 내용은 아래 내용 규칙이 등급을 올린다)
  ['auto', /^apps\/client\//, '화면 모양 — harness:screen·screen-evaluator가 본다'],
  ['auto', /^apps\/backend\/test\//, '테스트 추가 — (지우거나 skip하면 아래 내용 규칙이 잡음)'],
  ['auto', /^docs\//, '문서'],
  ['auto', /.*/, '기타'],
]

// ── 내용 규칙: 더한 줄(+)에 이것이 있으면 등급을 올린다 ──
const CONTENT_RULES = [
  [
    'must',
    /\b(DELETE\s+FROM|DROP\s+(TABLE|INDEX)|ALTER\s+TABLE\s+\w+\s+(DROP|RENAME))/i,
    '지우는 SQL·칸 삭제 — 지우는 길은 I2에 적은 때뿐(지금 코드: 7일 지난 대화·장면 지우기·탈퇴), 더하기만(DC-22)',
  ],
  [
    'must',
    /eslint-disable|harness-allow:|@ts-ignore|@ts-expect-error/,
    '검사 끄기 — 이유가 맞는지 사람이 본다',
  ],
  ['must', /\.(skip|only)\(|\bxit\(|\bxdescribe\(/, '테스트 건너뛰기 — 검사가 약해짐'],
  [
    'must',
    /\bfetch\(|new\s+WebSocket|navigator\.sendBeacon/,
    '밖으로 나가는 호출 — 동의 없는 전송(I7)',
  ],
  [
    'must',
    // 고정 문구 하나만 넘기는 로그(log('저장 실패'))는 빼고, 변수가 들어간 것만
    /\b(console\.(log|error|warn|info)|log\()\s*(?!['"`][^'"`$]*['"`]\s*\))[^)]*(text|body|content|message|draft|answer)/i,
    '로그에 글 같은 값 — 학생 글 유출(I1)',
  ],
  [
    'must',
    /\b(localStorage|sessionStorage|indexedDB)\b|document\.cookie/,
    '브라우저에 저장 — 공용 PC에 학생 글이 남음',
  ],
  [
    'must',
    /\bsrc=\{?\s*['"`]https?:|<Script\b|new\s+Image\(|\bimport\(\s*['"`]https?:/,
    '화면에서 외부 주소 불러오기 — 동의 없이 밖으로(I7)',
  ],
  [
    'must',
    // 요청(c.req.*)에서 user_id를 꺼내는 줄만 — 응답 json의 userId는 아님
    /c\.req\.(json|query|param|valid|header)\b.*\b(user_?id|userId)\b|\b(user_?id|userId)\b.*c\.req\.(json|query|param|valid|header)\b/i,
    '요청에서 user_id를 받음 — 남의 글(I6: 세션에서만)',
  ],
  ['must', /dangerouslySetInnerHTML|innerHTML\s*=|eval\(|new Function\(/, 'XSS·코드 실행'],
  ['must', /Access-Control-Allow-Origin|SameSite|httpOnly|secure\s*:/i, '쿠키·CORS 속성'],
  ['skim', /prompt|system\s*:|role\s*:\s*['"]system/i, 'AI 지침 문장'],
]

const RANK = { auto: 0, skim: 1, must: 2 }
const reasons = []
let tier = 'auto'
const bump = (t, why, where) => {
  if (RANK[t] > RANK[tier]) tier = t
  if (t !== 'auto') reasons.push({ t, why, where })
}

for (const f of files) {
  const rule = PATH_RULES.find(([, re]) => re.test(f.path))
  bump(rule[0], rule[2], f.path)
  if (f.status === 'D' && /\.test\.ts$/.test(f.path))
    bump('must', '테스트 파일 삭제 — 검사가 약해짐', f.path)
  if (f.status === 'R' && /\.test\.ts$/.test(f.from) && !/\.test\.ts$/.test(f.path))
    bump('must', '테스트 파일을 시험이 안 도는 이름으로 바꿈', `${f.from} → ${f.path}`)
}

// 더한 줄만 본다(문서·디자인 복사본·lock 파일은 제외)
const diff = git([
  'diff',
  '-U0',
  range,
  '--',
  '.',
  ':!docs/**',
  ':!pnpm-lock.yaml',
  ':!scripts/harness/**',
  ':!.claude/**',
])
let cur = ''
for (const line of diff.split('\n')) {
  if (line.startsWith('--- a/')) cur = line.slice(6)
  else if (line.startsWith('+++ b/')) cur = line.slice(6)
  else if (line.startsWith('-') && !line.startsWith('---')) {
    // 지운 줄: 지키는 장치를 빼는 것은 더하는 것만큼 위험하다
    if (
      /requireSession|originCheck|user_?[iI]d|batch_token|expires|sealText|consent|aiGateway/.test(
        line,
      )
    )
      bump(
        'must',
        '지키는 장치를 지운 줄(세션·주인·묶음 표시·만료·잠그기·동의) — I2·I6·I7',
        `${cur}: -${line.slice(1).trim().slice(0, 80)}`,
      )
    // 🟢는 AI 리뷰어를 부르지 않는다(review-policy "AI 리뷰 강도") → 시험 폴더의 기존 파일에서 한 줄이라도 지우거나 바꾸면 눈 하나는 거친다.
    // 줄 내용으로 고르지 않는다: 여러 줄 단언의 매처 줄, 준비 데이터, 도우미 파일도 시험을 약하게 만든다(새 파일 더하기만 🟢).
    if (/^apps\/backend\/test\/|^apps\/client\/.*\.test\.tsx?$/.test(cur))
      bump(
        'skim',
        '시험 폴더의 기존 파일에서 줄을 지우거나 바꿈 — 검사가 약해질 수 있다',
        `${cur}: -${line.slice(1).trim().slice(0, 80)}`,
      )
  } else if (line.startsWith('+') && !line.startsWith('+++')) {
    // 화면에서 주소·이동을 다루는 로직: 학생 글이 URL에 실리거나(I1) 공용 PC에서 남을 수 있다
    if (
      /^apps\/client\//.test(cur) &&
      /router\.(push|replace)|useSearchParams|URLSearchParams|location\.(href|search|hash|assign|replace)|history\.(push|replace)State|redirect\(|window\.open|href=\{|href=`[^`]*\$\{/.test(
        line,
      )
    )
      bump(
        'skim',
        '화면에서 주소·이동을 다루는 로직 — 학생 글이 URL에 실리면 안 된다(I1)',
        `${cur}: ${line.slice(1).trim().slice(0, 80)}`,
      )
    for (const [t, re, why] of CONTENT_RULES)
      if (re.test(line)) bump(t, why, `${cur}: ${line.slice(1).trim().slice(0, 80)}`)
  }
}

const big = changedLines > 400 || files.length > 20
const icon = {
  must: '🔴 must — 사람이 꼭 본다',
  skim: '🟡 skim — 사람은 검토 꾸러미만',
  auto: '🟢 auto — 자동 검사로 끝(AI 리뷰어 안 부름)',
}

// 같은 이유는 묶어서
const grouped = new Map()
for (const r of reasons) {
  const k = `${r.t}|${r.why}`
  if (!grouped.has(k)) grouped.set(k, { ...r, where: [] })
  grouped.get(k).where.push(r.where)
}
const lines = [...grouped.values()].sort((a, b) => RANK[b.t] - RANK[a.t])

if (asMd) {
  console.log(`### 위험도: ${icon[tier]}`)
  console.log(
    `\n변경: 파일 ${files.length}개 · ${changedLines}줄${big ? ' · ⚠️ 큼(400줄 또는 20파일 초과) → 나눌 수 있으면 나눈다' : ''}\n`,
  )
  if (lines.length) {
    console.log('| 등급 | 왜 사람이 봐야 하나 | 어디 |\n| --- | --- | --- |')
    for (const g of lines) {
      const where =
        g.where
          .slice(0, 4)
          .map((w) => `\`${w.replace(/\|/g, '\\|')}\``)
          .join('<br>') + (g.where.length > 4 ? ` 외 ${g.where.length - 4}` : '')
      console.log(`| ${g.t === 'must' ? '🔴' : '🟡'} | ${g.why} | ${where} |`)
    }
  } else console.log('사람이 따로 볼 곳 없음.')
  console.log(
    '\n<sub>`scripts/harness/pr-risk.mjs`가 경로·내용 규칙으로 정함. AI 리뷰어는 올릴 수만 있다. 기준: docs/review-policy.md</sub>',
  )
} else {
  console.log(
    `위험도: ${icon[tier]}  (파일 ${files.length}개, ${changedLines}줄${big ? ', 큼 → 나누기 검토' : ''})`,
  )
  for (const g of lines)
    console.log(
      `  ${g.t === 'must' ? '🔴' : '🟡'} ${g.why}\n     ${g.where.slice(0, 4).join('\n     ')}${g.where.length > 4 ? `\n     … 외 ${g.where.length - 4}` : ''}`,
    )
}
// 등급을 마지막 줄에 기계가 읽을 수 있게
console.log(`::tier::${tier}`)

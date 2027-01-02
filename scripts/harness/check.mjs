#!/usr/bin/env node
// MIRU 하네스 검사 — `pnpm harness:check`
// 사람이 기억해서 지키던 규칙을 기계가 매번 본다. 실패 메시지는 "왜 + 고치는 법"을 함께 준다.
//   1. tokens  : 화면 코드에 색·px 값을 직접 쓰지 않는다 (docs/design-system.md 2절)
//   2. copy    : 압박하는 말을 화면에 쓰지 않는다 (D-039, design-system.md 5절)
//   3. secrets : 비밀값·설계 원본이 저장소에 들어가지 않는다 (D-070-3, D-048-4)
//   4. naming  : 저장소 파일 이름은 `<기능>.repo.ts` (docs/architecture.md)
//   5. static  : 화면은 서버 코드 없는 정적 내보내기 (D-070-2, IF-07)
//   6. testids : 테스트 이름은 지키는 규칙 번호로 시작 (D-076)
//   7. migrations : 부모 표 DROP TABLE 금지, 기존 마이그레이션 파일 고치지 않기 (05 14-0, DC-22)
// 예외가 꼭 필요하면 그 줄에 `harness-allow: <이유>` 주석을 단다. 이유 없는 예외는 리뷰에서 막는다.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
process.chdir(root)

const only = process.argv.slice(2)
const run = (name) => only.length === 0 || only.includes(name)

// 추적 중 + 새로 만든(무시되지 않은) 파일
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
  encoding: 'utf8',
})
  .split('\n')
  .filter(Boolean)

const problems = []
const report = (check, file, line, msg) => problems.push({ check, file, line, msg })

function eachLine(file, fn) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return
  }
  text.split('\n').forEach((line, i) => {
    if (line.includes('harness-allow:')) return
    fn(line, i + 1)
  })
}

// ---------- 1. tokens ----------
// 토큰을 "정의"하는 파일만 값을 쓸 수 있다.
const TOKEN_DEFINITION_FILES = new Set([
  'apps/client/app/globals.css',
  'apps/client/app/tokens.css',
])
const CLIENT_UI = /^apps\/client\/(app|_components|components|lib)\/.*\.(tsx|ts|css)$/
const HEX = /#[0-9a-fA-F]{3,8}\b/
const RAW_COLOR_FN = /\b(rgba?|hsla?|oklch)\(/
const ARBITRARY_PX = /-\[\d+(\.\d+)?px\]/
// Tailwind 기본 팔레트(zinc-500, blue-600 …)는 MIRU 토큰이 아니다 → 대비 계산(키트 1-6) 밖의 색이 들어온다
const TW_PALETTE =
  /\b(?:bg|text|border|ring|outline|fill|stroke|from|to|via|divide|placeholder|decoration|accent|caret|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/

if (run('tokens')) {
  for (const file of files) {
    if (!CLIENT_UI.test(file) || TOKEN_DEFINITION_FILES.has(file)) continue
    // shadcn/ui가 만든 부품(components/ui)은 CSS 변수로 MIRU 토큰에 연결해 테마를 바꾼다. 우리 코드만 검사한다.
    if (file.startsWith('apps/client/components/ui/')) continue
    if (/\.(test|stories)\.tsx?$/.test(file)) continue
    const isCss = extname(file) === '.css'
    eachLine(file, (line, n) => {
      const code = line.replace(/\/\/.*$/, '')
      if (HEX.test(code) && (isCss || /['"`]/.test(code))) {
        report(
          'tokens',
          file,
          n,
          '색 값을 직접 썼다 → var(--c-…) 또는 토큰 클래스(bg-primary 등)를 쓴다',
        )
      } else if (RAW_COLOR_FN.test(code)) {
        report('tokens', file, n, 'rgb()/oklch() 색을 직접 썼다 → 토큰을 쓴다')
      } else if (TW_PALETTE.test(code)) {
        report(
          'tokens',
          file,
          n,
          'Tailwind 기본 팔레트 색(zinc-500 등)을 썼다 → MIRU 이름(text-fg-3, bg-surface-muted, border-line …, globals.css @theme)을 쓴다',
        )
      } else if (ARBITRARY_PX.test(code)) {
        report(
          'tokens',
          file,
          n,
          '임의 px 값(-[13px])을 썼다 → --sp-*/--fs-* 토큰 또는 Tailwind 단계를 쓴다(rem이라야 글꼴 120%에서 같이 커진다)',
        )
      }
    })
  }
}

// ---------- 2. copy ----------
const CLIENT_COPY = /^apps\/client\/(app|_components|components)\/.*\.tsx$/
const PRESSURE = [
  [/마감/, '마감'],
  [/연속\s*\d|연속\s*기록|스트릭|streak/i, '연속 기록'],
  [/순위|랭킹|ranking/i, '순위'],
  [/\d+\s*개\s*남았|개\s*남았어요|\$\{[^}]+\}\s*개\s*남/, 'N개 남았어요'],
  [/서둘러|빨리\s*하세요|지금\s*안\s*하면/, '재촉'],
  [/모범\s*답안|예시\s*답변/, '모범답안(D-001)'],
]
if (run('copy')) {
  for (const file of files) {
    if (!CLIENT_COPY.test(file) || /\.(test|stories)\.tsx$/.test(file)) continue
    eachLine(file, (line, n) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return
      for (const [re, label] of PRESSURE) {
        if (re.test(line)) {
          report(
            'copy',
            file,
            n,
            `압박하는 말 "${label}" → 격려만, 압박 없음(D-039, D-001). 문구는 바꾸기 전/후 표로 우영 확인`,
          )
        }
      }
    })
  }
}

// ---------- 3. secrets ----------
const SECRET_PATTERNS = [
  [/GOCSPX-[\w-]{10,}/, 'Google OAuth client secret'],
  [/\bsk-(proj-)?[A-Za-z0-9_-]{20,}/, 'OpenAI API key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, '개인 키'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS 키'],
  [/hooks\.slack\.com\/services\/[A-Z0-9]+\/[A-Z0-9]+\/[A-Za-z0-9]+/, 'Slack Webhook'],
]
const FORBIDDEN_PATHS = [
  [/^\.design(\/|$)/, '설계 원본 링크(.design)'],
  [/(^|\/)\.dev\.vars$/, '.dev.vars'],
  [/(^|\/)\.env(\.(?!example$)[^/]*)?$/, '.env 파일'],
  [/참고_면접자료|MIRU_설계/, '설계 폴더 파일'],
]
if (run('secrets')) {
  for (const file of files) {
    for (const [re, label] of FORBIDDEN_PATHS) {
      if (re.test(file))
        report('secrets', file, 0, `${label}은(는) 공개 저장소에 올리지 않는다(D-070-3)`)
    }
    // yml(워크플로)도 본다 — 비밀값이 가장 잘 새는 곳. 잠금 파일만 뺀다.
    if (/\.(png|jpe?g|gif|ico|pdf|woff2?|lock)$/.test(file) || file === 'pnpm-lock.yaml') continue
    eachLine(file, (line, n) => {
      for (const [re, label] of SECRET_PATTERNS) {
        if (re.test(line))
          report(
            'secrets',
            file,
            n,
            `${label}로 보이는 값 → 비밀값은 .dev.vars/GitHub Secrets에만(D-070)`,
          )
      }
    })
  }
}

// ---------- 4. naming ----------
// 저장소 파일 이름은 `<기능>.repo.ts` 하나(docs/architecture.md). 경계 lint·pr-risk가 이 이름으로 저장소를 알아본다.
if (run('naming')) {
  for (const file of files) {
    if (/^apps\/backend\/src\/(.+\/)?(repo\.ts|repo\/)/.test(file))
      report(
        'naming',
        file,
        0,
        '저장소 파일은 `<기능>.repo.ts`로 이름 짓는다(예 talk/talk.repo.ts) — repo.ts·repo/ 폴더는 경계 검사에서 빠질 수 있다',
      )
  }
}

// ---------- 5. static ----------
// 화면(Vercel)에 우리 서버 코드가 0줄이어야 학생 글을 다루는 코드가 Workers 한 곳뿐이다(D-070-2, IF-07).
// next build가 대부분 잡지만, 파일이 생기는 순간 알려 주려고 이름·지시문을 본다.
const SERVER_ONLY_FILE =
  /^apps\/client\/(.+\/)?(route|proxy|middleware|instrumentation)\.(ts|tsx|js|jsx|mjs|mts|cjs|cts)$/
const USE_SERVER = /^\s*['"]use server['"]/
if (run('static')) {
  for (const file of files) {
    if (SERVER_ONLY_FILE.test(file))
      report(
        'static',
        file,
        0,
        '화면에 서버 코드(Route Handler·proxy·middleware)를 두지 않는다 → 서버 일은 apps/backend(Workers)에 API로 만든다',
      )
    if (/^apps\/client\/.*\.(ts|tsx|js|jsx|mjs|mts|cjs|cts)$/.test(file))
      eachLine(file, (line, n) => {
        if (USE_SERVER.test(line))
          report(
            'static',
            file,
            n,
            "'use server'(Server Actions)는 정적 내보내기에서 못 쓴다 → 화면은 fetch('/api/v2/…')로 Workers를 부른다",
          )
      })
  }
  // vercel.json의 /api/v2 목적지: 정해진 Workers 주소이거나 아무도 가질 수 없는 .invalid만.
  // 남이 등록할 수 있는 자리 표시 이름(예 SET-ME.workers.dev)이 배포되면 학생 글과 세션 쿠키가 남의 서버로 간다(I6·I7).
  try {
    const vercel = JSON.parse(readFileSync('apps/client/vercel.json', 'utf8'))
    for (const r of vercel.rewrites ?? []) {
      const host = new URL(r.destination).host
      if (
        !/\.invalid$/.test(host) &&
        (!/^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(host) ||
          /set-|change|todo|xxx|example/i.test(host))
      )
        report(
          'static',
          'apps/client/vercel.json',
          0,
          `rewrite 목적지 ${host}는 정해진 Workers 주소가 아니다 → 정해질 때까지 workers.invalid를 쓴다(#153)`,
        )
    }
  } catch {}
  let config = ''
  try {
    config = readFileSync('apps/client/next.config.ts', 'utf8')
  } catch {}
  if (!/output:\s*isDev\s*\?\s*undefined\s*:\s*'export'|output:\s*'export'/.test(config))
    report(
      'static',
      'apps/client/next.config.ts',
      0,
      "배포 빌드는 output: 'export'여야 한다(D-070-2) → 개발 서버에서만 끄는 지금 모양을 유지한다",
    )
}

// ---------- 6. testids ----------
// 테스트 이름은 지키는 규칙의 번호로 시작한다: [AC-1.2] [I6] [BR-105] [D-075] [DC-22] (docs/spec, docs/domain, D-076).
// 번호가 있어야 "이 규칙은 어느 테스트가 지키나"를 찾을 수 있다.
// 번호 없는 옛 테스트는 testids-baseline.txt에만 있다. 목록은 줄어들기만 한다 — dev보다 줄이 늘면 실패한다.
// 이름을 못 읽는 테스트(변수 이름 등)는 통과가 아니라 실패다 — 모르면 실패.
const TEST_FILE = /^apps\/(backend\/test|client)\/.*\.test\.(ts|tsx)$/
// it( · test( · it.each(…)( · it.skipIf(…)( · it.concurrent( · test.fails( … — 앞에 . 이 붙은 /x/.test( 는 뺀다
const TEST_CALL =
  /(?<![\w$.])(?:it|test)((?:\s*\.\s*(?:each|skipIf|runIf|concurrent|sequential|fails|only|skip|todo))*)\s*(?=[(<])/g
const TEST_ID = /^\[(AC-\d+\.\d+|I\d+|BR-\d+|DC-\d+|D-\d+(?:-\d+)?)\]/
const BASELINE = 'scripts/harness/testids-baseline.txt'

// 여는 괄호 위치에서 짝이 맞는 닫는 괄호 다음 위치를 돌려준다(문자열 안은 건너뛴다).
// <…>(타입 인자)는 <> 만 세고 화살표 => 의 > 는 세지 않는다. 그 밖은 ( [ { 만 센다.
function skipGroup(text, at) {
  const angle = text[at] === '<'
  let depth = 0
  for (let k = at; k < text.length; k++) {
    const c = text[k]
    if (c === "'" || c === '"' || c === '`') {
      k++
      while (k < text.length && text[k] !== c) k += text[k] === '\\' ? 2 : 1
      continue
    }
    const open = angle ? c === '<' : c === '(' || c === '[' || c === '{'
    const close = angle ? c === '>' && text[k - 1] !== '=' : c === ')' || c === ']' || c === '}'
    if (open) depth++
    else if (close && --depth === 0) return k + 1
  }
  return -1
}
// 주석 속 it( 는 테스트가 아니다. 줄 수가 그대로 남게 주석 글자만 지운다(https:// 같은 문자열 속 // 는 남긴다).
const stripComments = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\w])\/\/[^\n]*/gm, '$1')
function testTitles(source) {
  const text = stripComments(source)
  const out = []
  for (const m of text.matchAll(TEST_CALL)) {
    let k = m.index + m[0].length
    // 타입 인자 it.each<[…]>
    if (text[k] === '<') k = skipGroup(text, k)
    if (k < 0) continue
    // .each(…) · .skipIf(…) 처럼 인자를 받는 꾸밈은 그 괄호를 먼저 지난다
    if (/each|skipIf|runIf/.test(m[1])) {
      k = skipGroup(text, text.indexOf('(', k))
      if (k < 0) continue
    }
    const rest = text.slice(k).match(/^\s*\(\s*(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/)
    const line = text.slice(0, m.index).split('\n').length
    out.push({ line, title: rest ? rest[2] : null })
  }
  return out
}

if (run('testids')) {
  const readBaseline = (text) => text.split('\n').filter((l) => l && !l.startsWith('#'))
  let baseline = []
  try {
    baseline = readBaseline(readFileSync(BASELINE, 'utf8'))
  } catch {}
  // dev의 목록보다 늘었으면 실패(목록은 줄어들기만). dev에 파일이 없으면(처음 만든 PR) 건너뛴다.
  try {
    const base = new Set(
      readBaseline(
        // TESTIDS_BASE_FILE: 시험에서 비교 대상을 바꿀 때만 쓴다
        process.env.TESTIDS_BASE_FILE
          ? readFileSync(process.env.TESTIDS_BASE_FILE, 'utf8')
          : execFileSync('git', ['show', `origin/dev:${BASELINE}`], {
              encoding: 'utf8',
              stdio: ['ignore', 'pipe', 'ignore'],
            }),
      ),
    )
    for (const key of baseline)
      if (!base.has(key))
        report(
          'testids',
          BASELINE,
          0,
          `기준 목록에 새 줄이 생겼다: "${key.replace(/\t/g, ' — ')}" → 목록은 줄어들기만 한다. 새 테스트에는 규칙 번호를 붙인다`,
        )
  } catch {}
  const invariantIds = new Set(
    (() => {
      try {
        return [
          ...readFileSync('docs/domain/invariants.md', 'utf8').matchAll(/^\| (I\d+)\s*\|/gm),
        ].map((m) => m[1])
      } catch {
        return []
      }
    })(),
  )
  const left = new Set(baseline)
  for (const file of files) {
    if (!TEST_FILE.test(file)) continue
    let text = ''
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      continue
    }
    for (const { line, title } of testTitles(text)) {
      if (title === null) {
        report(
          'testids',
          file,
          line,
          '테스트 이름을 읽을 수 없다 → 이름은 글자 그대로 쓰고 규칙 번호로 시작한다(모르면 실패)',
        )
        continue
      }
      const id = TEST_ID.exec(title)
      if (id) {
        if (/^I\d+$/.test(id[1]) && invariantIds.size && !invariantIds.has(id[1]))
          report(
            'testids',
            file,
            line,
            `없는 불변조건 번호 [${id[1]}] → docs/domain/invariants.md의 I-번호를 쓴다`,
          )
        continue
      }
      if (left.delete(`${file}\t${title}`)) continue
      report(
        'testids',
        file,
        line,
        `테스트 이름이 규칙 번호로 시작하지 않는다: "${title}" → [AC-x.y]·[I?]·[BR-xxx] 중 지키는 규칙을 앞에 붙인다(docs/spec, docs/domain)`,
      )
    }
  }
  for (const key of left)
    report(
      'testids',
      BASELINE,
      0,
      `기준 목록에 있는데 이제 없는 테스트: "${key.replace(/\t/g, ' — ')}" → 번호를 붙였거나 지웠으면 이 줄을 지운다(목록은 줄어들기만)`,
    )
}

// ---------- 7. migrations ----------
// D1은 외래 키를 끌 수 없어 부모 표를 DROP하면 CASCADE로 자식 줄(학생 글)이 모두 지워진다(05 14-0, I2).
// ① 부모 표 DROP TABLE 금지(M3). 자식 표가 생기기 전의 맞추기 파일 0002_users_align.sql만 예외(M2, #106).
//    새 FK 대상 표가 생기면 같은 PR에서 PARENT_TABLES를 고친다.
// ② dev에 이미 있는 마이그레이션 파일은 고치거나 지우지 않는다 — 적용된 DB와 파일이 달라진다(DC-22, M5).
const MIGRATION = /^apps\/backend\/drizzle\/[^/]+\.sql$/
const M2_EXCEPTION = 'apps/backend/drizzle/0002_users_align.sql'
const PARENT_TABLES = [
  'users',
  'talks',
  'talk_messages',
  'answers',
  'answer_sentences',
  'graph_scenes',
]
// 표 이름: main. · "main". · [main]. 같은 접두와 ` " [ ] 따옴표를 허용한다(#106 리뷰 [1])
const NAME = `(?:[\`"\\[]?main[\`"\\]]?\\s*\\.\\s*)?[\`"\\[]?(${PARENT_TABLES.join('|')})[\`"\\]]?(?![\\w])`
const FORBIDDEN = [
  [
    new RegExp(`\\bDROP\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?${NAME}`, 'gi'),
    (t) =>
      `부모 표 ${t}를 DROP TABLE 하면 D1이 CASCADE로 자식 줄을 모두 지운다(05 14-0 M3) → 칸 더하기(ALTER TABLE … ADD COLUMN)나 새 표만 쓴다. 구조를 꼭 바꿔야 하면 옮기는 절차를 따로 설계하고 우영에게 묻는다`,
  ],
  [
    // RENAME 뒤 옛 이름 표를 DROP하면 자식 FK가 옛 이름을 따라가 CASCADE로 지워진다(손으로 쓰는 "표 다시 만들기")
    new RegExp(`\\bALTER\\s+TABLE\\s+${NAME}\\s+RENAME\\b`, 'gi'),
    (t) =>
      `부모 표 ${t}의 이름·칸 이름을 바꾸지 않는다 — RENAME 뒤 DROP은 자식 줄을 지우고(14-0 M3), 칸 이름 바꾸기는 더하기만 규칙(M5) 밖이다`,
  ],
  [
    new RegExp(`\\bDELETE\\s+FROM\\s+${NAME}`, 'gi'),
    (t) =>
      `마이그레이션에서 ${t} 줄을 지우지 않는다 — 학생 글을 지우는 길은 I2에 적은 때뿐이다(지금 코드: 7일 지난 대화·장면 지우기·탈퇴). 정리가 꼭 필요하면 우영에게 묻는다`,
  ],
  [
    /\bALTER\s+TABLE\s+\S+\s+DROP\s+COLUMN\b()/gi,
    () => `칸을 지우지 않는다 — DB와 API는 더하기만(05 14-0 M5, DC-22)`,
  ],
]
if (run('migrations')) {
  for (const file of files) {
    if (!MIGRATION.test(file) || file === M2_EXCEPTION) continue
    let text = ''
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      continue
    }
    // 주석(-- …, /* … */)은 실행되지 않으니 뺀다. 줄을 바꿔 써도 잡히게 파일 전체를 공백 하나로 합쳐 본다
    const sql = text
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/--[^\n]*/g, ' ')
      .replace(/\s+/g, ' ')
    for (const [pattern, why] of FORBIDDEN)
      for (const m of sql.matchAll(pattern)) report('migrations', file, 0, why(m[1]))
  }
  // MIGRATIONS_BASE: 시험에서 비교 대상을 바꿀 때만 쓴다
  const base = process.env.MIGRATIONS_BASE ?? 'origin/dev'
  try {
    const changed = execFileSync(
      'git',
      ['diff', '--name-only', '--diff-filter=MDR', base, '--', 'apps/backend/drizzle/*.sql'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    )
      .split('\n')
      .filter(Boolean)
    for (const file of changed)
      report(
        'migrations',
        file,
        0,
        `${base}에 이미 있는 마이그레이션 파일을 고치거나 지웠다 → 적용된 DB와 파일이 달라진다(DC-22). 되돌리고 새 번호의 파일을 더한다`,
      )
  } catch {} // 비교 대상이 없으면(얕은 clone) 건너뛴다
}

// ---------- 결과 ----------
if (problems.length === 0) {
  console.log(
    `harness:check 통과 (${only.length ? only.join(', ') : 'tokens, copy, secrets, naming, static, testids, migrations'})`,
  )
  process.exit(0)
}
for (const p of problems) {
  console.error(`[${p.check}] ${p.file}${p.line ? `:${p.line}` : ''}  ${p.msg}`)
}
console.error(
  `\nharness:check 실패 ${problems.length}건. 왜·고치는 법은 각 줄과 docs/design-system.md, docs/core-beliefs.md 참고.`,
)
process.exit(1)

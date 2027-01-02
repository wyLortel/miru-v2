#!/usr/bin/env node
// PreToolUse(Bash) — 운영을 바꾸는 명령과 비밀값 노출을 막는다.
// 왜: 06_배포_전_점검_목록 A11, D-070-1 — "AI 코딩 도구 설정에 금지 목록". 운영 배포는 main에 합칠 때 GitHub Actions에서만.
// 이슈·README에 숨은 지시에 속은 AI 도구가 운영 명령을 돌리는 일을 막는다(07 보안 3-9).
// 한계: 목록 방식은 결국 샌다. 진짜 방어는 노트북에 운영 자격 증명이 없는 것(D-070-1). 이 훅은 과속방지턱이다.
// exit 2 = 막고 이유를 Claude에게 돌려준다.
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8'))
const command = String(input?.tool_input?.command ?? '')

// ── 1. heredoc 본문은 글이다(PR 본문·커밋 메시지) → 본문만 빼고, 첫 줄의 나머지 명령은 남긴다.
//       본문을 셸·인터프리터에 넘기면(`bash <<EOF`, `cat <<EOF | bash`, `bash -s <<EOF`) 본문도 명령으로 본다.
const FEEDS_SHELL =
  /(^|[|;&(]\s*|\s)(sh|bash|zsh|dash|node|deno|bun|python3?|xargs|eval|source|\.)(\s+-\S+)*(\s|$)/
function stripHeredocs(cmd) {
  return cmd.replace(
    /^(.*?)<<(-?)\s*(['"]?)(\w+)\3([^\n]*)\n([\s\S]*?)\n([\t ]*)\4[ \t]*(?=\n|$)/gm,
    (whole, before, dash, _q, _tag, rest, body, indent) => {
      if (!dash && indent) return whole // `<<`는 끝 표시를 들여 쓸 수 없다 — 이상하면 그대로 검사
      const firstLine = `${before} ${rest}`
      return FEEDS_SHELL.test(firstLine) ? `${firstLine}\n${body}` : firstLine
    },
  )
}

// ── 2. 조각 나누기 + `bash -c "…"` 안쪽도 조각으로
function segmentsOf(cmd) {
  const inner = [...cmd.matchAll(/\b(?:sh|bash|zsh)\s+(?:-\w+\s+)*-c\s+(['"])([\s\S]*?)\1/g)].map(
    (m) => m[2],
  )
  return [cmd, ...inner]
    .flatMap((c) => c.split(/&&|\|\||;|\||\n|\(|\)|`|\$\(/))
    .map(normalize)
    .filter(Boolean)
}

// ── 3. 앞에 붙는 것 벗기기: VAR=값, env, time, command, exec, nohup, sudo, corepack, npx [옵션], pnpm exec|dlx, …/node_modules/.bin/
function normalize(seg) {
  let s = seg.trim()
  for (let i = 0; i < 6; i++) {
    const before = s
    s = s
      .replace(/^(\w+=("[^"]*"|'[^']*'|\S*)\s+)+/, '')
      .replace(/^(env|time|command|exec|nohup|sudo|corepack)(\s+-\S+)*\s+/, '')
      .replace(/^npx(\s+(-y|--yes|--no-install|-p\s+\S+|--package(=|\s+)\S+))*\s+/, '')
      .replace(/^pnpm\s+(exec|dlx)\s+/, '')
      .replace(/^(\S*\/)?node_modules\/\.bin\//, '')
      .trim()
    if (s === before) break
  }
  return s
}

const beforeComment = (s) => s.replace(/\s#.*$/, '')
const SECRET_FILE = /(^|[\s'"=/(])\.?(dev\.vars|env(\.[\w.-]+)?)(?=$|[\s'")])/g

const RULES = [
  {
    test: (s) =>
      /(^|[\s/])wrangler\b/.test(s) &&
      /\bdeploy\b/.test(s) &&
      !/--dry-run\b/.test(beforeComment(s)),
    why: 'wrangler deploy 금지 — 운영·시험 배포는 GitHub Actions에서만(D-070-1, 06 A10·A11). 빌드 확인은 `pnpm build`(--dry-run).',
  },
  {
    test: (s) => /(^|[\s/])wrangler\b/.test(s) && /--remote\b/.test(s),
    why: 'wrangler --remote 금지 — 원격 D1을 노트북에서 만지지 않는다(06 A8·A11). 로컬 D1(--local)만 쓴다.',
  },
  {
    test: (s) =>
      /(^|[\s/])wrangler\s+(secret|login|d1\s+(create|delete)|versions\s+deploy|rollback)\b/.test(
        s,
      ),
    why: 'wrangler secret·login·D1 만들기/지우기·버전 배포 금지 — 운영 계정 일은 우영이 직접(06 S1, D-070-1).',
  },
  {
    test: (s) =>
      /^(pnpm|npm|yarn|bun)\b/.test(s) && /(\bdeploy\b|deploy:|db:prod)/.test(beforeComment(s)),
    why: 'deploy·db:prod 스크립트 금지 — 운영·시험 배포는 Actions에서만(06 A11).',
  },
  { test: (s) => /^gh\s+secret\b/.test(s), why: 'gh secret 금지(06 A11).' },
  {
    // 배포의 문은 우영의 승인이다. AI가 우영의 gh 로그인으로 승인하거나 문을 바꾸면 문이 없는 것과 같다(스펙 27 AC-27.1)
    test: (raw) => {
      const s = raw.replace(/^gh(\s+(-R|--repo)[=\s]\S+)+/, 'gh')
      return (
      /^gh\s+workflow\s+(run|enable|disable)\b/.test(s) ||
      /^gh\s+variable\s+(set|delete)\b/.test(s) ||
      (/^gh\s+api\b/.test(s) &&
        (/\/(pending_deployments|dispatches|deployment_protection_rule)\b|(approveDeployments|(create|update|delete)Environment)\b/.test(s) ||
          (/\/(environments|actions\/(variables|secrets))\b/.test(s) &&
            /\s(-X|-f|-F|--(method|field|raw-field|input)\b)/.test(s))))
      )
    },
    why: '배포 승인·워크플로 수동 실행·Environment와 저장소 변수 바꾸기 금지 — 우영이 직접 한다(D-070-1, docs/ops/deploy.md).',
  },
  {
    // 명령 자리의 vercel(판을 붙인 vercel@… 포함)만. 글 속의 `vercel.json`은 명령이 아니다(2027-01-02 우영 허락)
    test: (s) =>
      /^vercel(@\S+)?(\s|$)/.test(s) && !/^vercel(@\S+)?\s+(whoami|--version|--help)\b/.test(s),
    why: 'vercel CLI 금지 — 화면도 Actions에서만 배포한다(06 A10, 스펙 27).',
  },
  {
    test: (s) => /^gh\s+repo\s+(delete|edit\b.*--visibility)/.test(s),
    why: '저장소 삭제·공개 범위 변경은 우영이 직접 한다.',
  },
  {
    // AI는 PR을 만들기까지만. 합치기는 위험도와 상관없이 우영이 한다(docs/review-policy.md, 2026-12-28 우영 결정).
    // 브랜치 보호(main·dev: PR 필수·CI validate 필수·force push 금지·관리자도 적용)도 AI가 바꾸지 않는다.
    test: (s) =>
      /^gh\s+pr\s+merge\b/.test(s) ||
      (/^gh\s+api\b/.test(s) &&
        /\/pulls\/\d+\/merge\b|\/branches\/[^/\s]+\/protection\b|\/rulesets\b/.test(s)),
    why: 'PR 합치기·브랜치 보호 변경 금지 — AI는 PR을 올리기까지만, 합치기는 우영이 한다(docs/review-policy.md). 합칠 준비가 됐으면 PR 링크와 검토 꾸러미를 보여 주고 멈춘다.',
  },
  {
    test: (s) => /^gh\s+api\b.*-X\s*DELETE/i.test(s),
    why: 'gh api DELETE 금지 — 되돌릴 수 없는 GitHub 삭제는 우영에게 먼저 묻는다.',
  },
  {
    test: (s) =>
      /^git(\s+-[Cc]\s+\S+)*\s+push\b/.test(s) &&
      /(\s--force(-with-lease)?\b|\s-f\b|\s\+\S)/.test(s),
    why: 'git push --force 금지(06 A11). 새 커밋으로 고친다.',
  },
  {
    test: (s) =>
      /^git(\s+-[Cc]\s+\S+)*\s+push\b.*\s(\S+:)?(refs\/heads\/)?(main|dev)(\s|$)/.test(s),
    why: 'main·dev에 바로 push 금지 — 브랜치를 만들고 PR로 합친다(docs/workflow.md 6절).',
  },
  {
    test: (s) =>
      /^git(\s+-[Cc]\s+\S+)*\s+add\b/.test(s) &&
      (/\s-f\b|--force/.test(s) || /\.design|\.dev\.vars(?!\.example)|\.env(?!\.example)/.test(s)),
    why: '설계 원본·비밀값 파일은 커밋하지 않는다(D-070-3). gitignore를 우회하지 않는다.',
  },
  {
    // 비밀값 파일을 읽어 내보내는 모든 명령(cat·base64·node -e readFileSync …). .example 파일만 있으면 통과
    test: (s) => {
      if (/^(git|gh)\b/.test(s)) return false
      const hits = [...s.matchAll(SECRET_FILE)].map((m) => m[0])
      return (
        hits.some((h) => !/\.example/.test(h)) &&
        /(cat|less|more|head|tail|bat|grep|rg|sed|awk|base64|xxd|od|strings|cp|curl|node|python|readFileSync|open\()/.test(
          s,
        )
      )
    },
    why: '비밀값 파일 내용을 읽거나 내보내지 않는다. 어떤 키가 있는지만 필요하면 .dev.vars.example을 본다.',
  },
  {
    test: (s) =>
      /^(npm|pnpm)\s+(i|install|add)\b/.test(s) && /--ignore-scripts=false|--unsafe-perm/.test(s),
    why: '설치 스크립트를 켜지 않는다(06 A11, 공급망 — 07 3-9).',
  },
  {
    // Edit 도구 밖에서(Bash로) 커밋된 마이그레이션·설계 원본을 고치는 길
    test: (s) =>
      (/^(sed\s+(-\w*i|--in-place)|perl\s+-\w*i|rm|mv|truncate|tee|cp|rsync)\b/.test(s) ||
        /(^|\s)>>?\s*\S/.test(s)) &&
      (/apps\/backend\/drizzle\/\S*\d{4}_\S+\.(sql|json)|drizzle\/meta\//.test(s) ||
        (/(^|[\s'"/])\.design\b|MIRU_설계/.test(s) && !/^(cp|rsync)\b/.test(s)) ||
        /(^|\s)>>?\s*\S*(\.design\/|MIRU_설계)/.test(s)),
    why: '커밋된 마이그레이션(더하기만, DC-22)이나 설계 원본(.design)을 Bash로 고치지 않는다. 새 마이그레이션은 새 번호의 SQL 파일로(스펙 03).',
  },
]

for (const seg of segmentsOf(stripHeredocs(command))) {
  for (const rule of RULES) {
    if (rule.test(seg)) {
      process.stderr.write(
        `[하네스가 막음] ${rule.why}\n막힌 명령: ${seg}\n우회하지 말고 다른 길을 찾거나 우영에게 물어보세요.\n`,
      )
      process.exit(2)
    }
  }
}
process.exit(0)

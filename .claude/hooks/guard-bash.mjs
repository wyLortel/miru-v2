#!/usr/bin/env node
// PreToolUse(Bash) — 운영을 바꾸는 명령과 비밀값 노출을 막는다.
// 왜: 06_배포_전_점검_목록 A11, D-070-1 — "AI 코딩 도구 설정에 금지 목록". 운영 배포는 main에 합칠 때 GitHub Actions에서만.
// 이슈·README에 숨은 지시에 속은 AI 도구가 운영 명령을 돌리는 일을 막는다(07 보안 3-9).
// exit 2 = 막고 이유를 Claude에게 돌려준다.
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8'))
const command = String(input?.tool_input?.command ?? '')

// heredoc 본문(<<'EOF' … EOF)은 명령이 아니라 글이다(PR 본문·커밋 메시지 등) → 빼고 본다.
// 단, heredoc을 셸에 넘기는 경우(sh <<EOF, bash <<EOF)는 본문도 명령이라 그대로 둔다.
function stripHeredocs(cmd) {
  return cmd.replace(
    /^(.*?)<<-?\s*(['"]?)(\w+)\2[^\n]*\n[\s\S]*?\n\s*\3\s*(?=\n|$)/gm,
    (whole, before) =>
      /\b(sh|bash|zsh|node|python3?)(\s+-)?\s*$/.test(before.trim()) ? whole : before,
  )
}

// 명령을 &&, ||, ;, |, 줄바꿈으로 나눠 각 조각의 앞부분을 본다(커밋 메시지 속 낱말에 걸리지 않게).
const segments = stripHeredocs(command)
  .split(/&&|\|\||;|\||\n/)
  .map((s) => s.trim())
  .filter(Boolean)

const RULES = [
  {
    test: (s) =>
      /^(npx\s+|pnpm\s+(exec\s+|dlx\s+)?)?wrangler\b/.test(s) &&
      /\bdeploy\b/.test(s) &&
      !/--dry-run\b/.test(s),
    why: 'wrangler deploy 금지 — 운영·시험 배포는 GitHub Actions에서만(D-070-1, 06 A10·A11). 빌드 확인은 `pnpm build`(--dry-run).',
  },
  {
    test: (s) => /\bwrangler\b/.test(s) && /--remote\b/.test(s),
    why: 'wrangler --remote 금지 — 원격 D1을 노트북에서 만지지 않는다(06 A8·A11). 로컬 D1(--local)만 쓴다.',
  },
  {
    test: (s) => /\bwrangler\s+secret\b/.test(s),
    why: 'wrangler secret 금지 — 비밀값은 GitHub Environment에서만(D-070-1).',
  },
  {
    test: (s) => /\bwrangler\s+(login|d1\s+(create|delete))\b/.test(s),
    why: '운영 계정 로그인·D1 만들기/지우기는 우영이 직접 한다(06 S1).',
  },
  {
    test: (s) => /^(pnpm|npm|yarn)\b/.test(s) && /(\bdeploy\b|deploy:|db:prod)/.test(s),
    why: 'deploy·db:prod 스크립트 금지 — 운영은 Actions에서만(06 A11).',
  },
  { test: (s) => /^gh\s+secret\b/.test(s), why: 'gh secret 금지(06 A11).' },
  {
    test: (s) => /^gh\s+repo\s+(delete|edit\b.*--visibility)/.test(s),
    why: '저장소 삭제·공개 범위 변경은 우영이 직접 한다.',
  },
  {
    test: (s) => /^gh\s+api\b.*-X\s*DELETE/i.test(s),
    why: 'gh api DELETE 금지 — 되돌릴 수 없는 GitHub 삭제는 우영에게 먼저 묻는다.',
  },
  {
    test: (s) => /^git\s+push\b/.test(s) && /(\s--force(-with-lease)?\b|\s-f\b|\s\+\S)/.test(s),
    why: 'git push --force 금지(06 A11). 새 커밋으로 고친다.',
  },
  {
    test: (s) => /^git\s+push\b.*\s(\S+:)?(refs\/heads\/)?(main|dev)(\s|$)/.test(s),
    why: 'main·dev에 바로 push 금지 — 브랜치를 만들고 PR로 합친다(docs/workflow.md 6절).',
  },
  {
    test: (s) =>
      /^git\s+add\b/.test(s) &&
      (/\s-f\b|--force/.test(s) || /\.design|\.dev\.vars|\.env(?!\.example)/.test(s)),
    why: '설계 원본·비밀값 파일은 커밋하지 않는다(D-070-3). gitignore를 우회하지 않는다.',
  },
  {
    test: (s) =>
      /^(cat|less|more|head|tail|bat|grep|rg|sed|awk)\b/.test(s) &&
      /(\.dev\.vars|\.env\.local|\.env)(\s|$|['"])/.test(s) &&
      !/\.example/.test(s),
    why: '비밀값 파일 내용을 출력하지 않는다. 어떤 키가 있는지만 필요하면 .dev.vars.example을 본다.',
  },
  {
    test: (s) =>
      /^(npm|pnpm)\s+(i|install|add)\b/.test(s) && /--ignore-scripts=false|--unsafe-perm/.test(s),
    why: '설치 스크립트를 켜지 않는다(06 A11, 공급망 — 07 3-9).',
  },
]

for (const seg of segments) {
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

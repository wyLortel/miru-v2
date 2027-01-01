#!/usr/bin/env node
// CI 범위 — 이 PR·푸시가 문서만 바꿨는지 본다.
//   node scripts/harness/ci-scope.mjs <base-sha>   → stdout에 docs 또는 full (GITHUB_OUTPUT이 있으면 scope=…도 씀)
// docs면 CI가 설치·린트·타입·테스트·빌드를 건너뛴다. 비밀값 검사·harness:check·위험도는 늘 돈다.
// 1인 개발 + GitHub Actions 무료 시간(core-beliefs): 문서 한 줄에 D1 테스트·빌드까지 돌 이유가 없다.
// 모르면 full — 놓쳐서 코드가 검사 없이 들어가는 쪽이 느린 쪽보다 훨씬 나쁘다.
// PR에서만 쓴다. main·dev 푸시(합친 뒤)는 CI가 이 스크립트를 부르지 않고 늘 full —
// 연달아 합치면 앞 푸시 실행이 취소되어 코드가 든 트리가 문서 푸시의 docs 실행만 받게 된다(리뷰 [1]).
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// 문서로 보는 것: 어디에 있든 .md, 그리고 docs/ 아래(단 docs/design/은 빼기 — 시험이 tokens.css를,
// 화면 검사가 시안 html을 읽는다). .md가 아닌 설정·스크립트·잠금 파일은 하나라도 있으면 full.
// apps/ 아래는 .md도 full — format:check(prettier --check apps)가 본다(리뷰 [4])
const isDoc = (f) =>
  !f.startsWith('apps/') &&
  (f.endsWith('.md') || (f.startsWith('docs/') && !f.startsWith('docs/design/')))

export function scopeOf(files) {
  if (files.length === 0) return 'full'
  return files.every(isDoc) ? 'docs' : 'full'
}

// --no-renames: 이름을 바꾸면 옛 경로도 목록에 남긴다(docs/design/tokens.css → docs/x.md가 docs로 보이지 않게, 리뷰 [2])
// core.quotePath=false: 한글 파일 이름을 따옴표·8진수 없이 그대로(리뷰 [5])
export function changedFiles(base, cwd = process.cwd()) {
  // base가 없거나 0000…(새 브랜치 첫 푸시)이거나 기록에 없으면 모른다 → 빈 목록 → full
  if (!base || /^0+$/.test(base)) return []
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', `${base}^{commit}`], {
      cwd,
      stdio: 'ignore',
    })
    const out = execFileSync(
      'git',
      ['-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', `${base}...HEAD`],
      { cwd, encoding: 'utf8' },
    )
    return out.split('\n').filter(Boolean)
  } catch {
    return []
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = changedFiles(process.argv[2])
  const scope = scopeOf(files)
  console.log(scope)
  console.error(`CI 범위: ${scope} (바뀐 파일 ${files.length}개)`)
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `scope=${scope}\n`)
}

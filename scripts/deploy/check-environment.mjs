#!/usr/bin/env node
// GitHub Environment의 문이 실제로 있는지 — node scripts/deploy/check-environment.mjs <staging|production>
// 없는 환경 이름을 쓴 job은 규칙 없는 환경에서 그냥 돌 수 있다 → 환경을 쓰는 job보다 먼저, 다른 job에서 본다(AC-27.1)
import { fileURLToPath } from 'node:url'
import { requireTarget } from './check-target.mjs'

const BRANCH = { staging: 'dev', production: 'main' }

export function environmentProblems(target, environment, branchPolicies) {
  if (!environment) return [`Environment ${target}가 없다 → docs/ops/deploy.md 1절`]
  const problems = []
  const rules = environment.protection_rules ?? []
  if (
    target === 'production' &&
    !rules.some((r) => r.type === 'required_reviewers' && r.reviewers?.length > 0)
  )
    problems.push('승인자(Required reviewers)가 없다')
  // 혼자 쓰는 저장소라 우영이 관리자다. 우회가 켜져 있으면 승인 없이도 지나간다
  if (target === 'production' && environment.can_admins_bypass !== false)
    problems.push('관리자 우회(Allow administrators to bypass)가 켜져 있다')
  const names = (branchPolicies ?? []).map((p) => `${p.type ?? 'branch'}:${p.name}`)
  if (
    environment.deployment_branch_policy?.custom_branch_policies !== true ||
    names.join() !== `branch:${BRANCH[target]}`
  )
    problems.push(`배포할 수 있는 브랜치가 ${BRANCH[target]} 하나가 아니다`)
  return problems
}

async function get(path) {
  const response = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
    },
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`GitHub API ${response.status}: ${path}`)
  return response.json()
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = requireTarget(process.argv[2])
  const environment = await get(`/environments/${target}`)
  const policies = environment && (await get(`/environments/${target}/deployment-branch-policies`))
  const problems = environmentProblems(target, environment, policies?.branch_policies)
  for (const msg of problems) console.error(`[배포 문] ${target}: ${msg}`)
  if (problems.length) process.exit(1)
  console.log(`배포 문 통과: ${target}`)
}

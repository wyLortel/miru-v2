#!/usr/bin/env node
// 화면에 커밋 번호를 남긴다 — `next build` 앞에서 돈다. 배포 확인(live-check)이 "그 화면이 떴나"를 이것으로 본다(AC-27.13).
import { writeFileSync } from 'node:fs'

writeFileSync(
  'public/version.json',
  // prettier 꼴: 빌드 뒤에 돌린 format:check가 이 파일에서 걸리지 않게
  `{ "commit": ${JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA || 'local')} }\n`,
)

#!/usr/bin/env node
// 열쇠 확인값 줄 만들기(06 G1, 스펙 05) — 우영이 노트북에서 한 번: pbpaste | node scripts/deploy/make-canary.mjs
// 열쇠는 표준 입력으로만 받는다(인자로 받으면 셸 기록에 남는다). 나오는 SQL에는 잠긴 글만 있다 → D1 콘솔에 붙여 넣는다.
import { registerHooks } from 'node:module'
import { text } from 'node:stream/consumers'

// 서버 코드를 그대로 쓴다(잠그는 방법이 둘이 되지 않게). 서버 코드의 import에는 확장자가 없어서 붙여 준다
registerHooks({
  resolve: (name, context, next) =>
    next(name.startsWith('.') && !/\.\w+$/.test(name) ? `${name}.ts` : name, context),
})

if (process.stdin.isTTY) {
  console.error('열쇠를 복사한 뒤: pbpaste | node scripts/deploy/make-canary.mjs')
  process.exit(1)
}
const key = (await text(process.stdin)).trim()
const { makeCanary } = await import('../../apps/backend/src/crypto/canary.ts')
try {
  const sealed = await makeCanary(key)
  console.log(
    `INSERT INTO key_canaries (key_version, canary_enc, created_at) VALUES ('v1', '${sealed}', ${Date.now()});`,
  )
} catch {
  console.error('열쇠가 base64로 적은 32바이트가 아니다')
  process.exit(1)
}

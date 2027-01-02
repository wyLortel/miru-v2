// `pnpm --filter ./apps/backend db:canary` — 로컬 D1에 열쇠 확인값 줄을 만든다(스펙 29).
// 열쇠는 wrangler가 읽어 env로 넘긴다. 이 파일은 정해진 문장만 찍는다 — 열쇠·암호문·오류 원문을 찍지 않는다(I1, DC-21).
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'

// src/의 import에는 확장자가 없다(번들러 방식). 우리 .ts가 부르는 것에만 .ts를 붙인다 — wrangler 안쪽은 건드리지 않는다
registerHooks({
  resolve: (specifier, context, next) =>
    next(
      specifier.startsWith('.') && context.parentURL?.endsWith('.ts')
        ? `${specifier}.ts`
        : specifier,
      context,
    ),
})

const MESSAGES = {
  created: '확인값 줄을 만들었어요. 이제 로컬에서 대화를 시작할 수 있어요.',
  kept: '확인값 줄이 이미 있고 지금 열쇠와 맞아요. 바꾼 것은 없어요.',
  other_key:
    '확인값 줄이 이미 있는데 지금 TEXT_KEY_V1로 풀리지 않아요. 덮어쓰지 않았어요. 이 로컬 DB를 만들 때 쓴 열쇠로 되돌려 주세요.',
  bad_key:
    'TEXT_KEY_V1이 없거나 base64로 적은 32바이트가 아니에요. .dev.vars를 확인해 주세요. 만든 줄은 없어요.',
  no_table: 'key_canaries 표가 아직 없어요. 먼저 pnpm db:migrate를 실행해 주세요.',
  bad_args: '이 명령은 로컬 DB만 다루고 인자를 받지 않아요. 아무것도 하지 않았어요.',
  env_set:
    '셸에 CLOUDFLARE_ENV가 켜져 있어요. unset CLOUDFLARE_ENV로 끈 뒤 다시 실행해 주세요. 아무것도 하지 않았어요.',
  failed:
    '끝까지 확인하지 못했어요. pnpm install과 pnpm db:status가 되는지 본 뒤 다시 실행해 주세요. 이미 있는 줄은 다시 실행해도 바뀌지 않아요.',
}

async function main() {
  if (process.argv.length > 2) return 'bad_args'
  // 이 값이 남아 있으면 wrangler가 환경마다 다른 로컬 DB 파일을 연다 → 서버가 보는 DB와 어긋난 채 성공이라고 말하지 않는다
  if (process.env.CLOUDFLARE_ENV) return 'env_set'
  const { addCanaryRow } = await import('./canary-row.ts')
  // remoteBindings: false — 설정이 나중에 remote로 바뀌어도 이 도구는 로컬 파일만 연다(D-070-1)
  const proxy = await getPlatformProxy({
    configPath: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)),
    remoteBindings: false,
  })
  try {
    return await addCanaryRow(proxy.env.DB, proxy.env.TEXT_KEY_V1)
  } catch (e) {
    return /no such table/.test(String(e)) ? 'no_table' : 'failed'
  } finally {
    // 정리가 실패해도 이미 정해진 결과를 바꾸지 않는다
    await proxy.dispose().catch(() => {})
  }
}

const result = await main().catch(() => 'failed')
console.log(MESSAGES[result])
process.exitCode = result === 'created' || result === 'kept' ? 0 : 1

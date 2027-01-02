// 로컬 열쇠 확인값 줄 만들기(스펙 29). Workers 코드(src/)가 부르지 않는 도구다 — 서버가 스스로 줄을 만들면
// 잘못 넣은 열쇠도 통과해 확인값이 아무것도 지키지 못한다(BR-517).
import { KeyError, makeCanary, sealKeyFor } from '../src/crypto/canary'
import { CURRENT_KEY_VERSION, KeyringError } from '../src/crypto/keyring'

export type CanaryResult = 'created' | 'kept' | 'other_key' | 'bad_key'

export async function addCanaryRow(
  db: D1Database,
  rawKey: string | undefined,
): Promise<CanaryResult> {
  let canary: string
  try {
    canary = await makeCanary(rawKey ?? '')
  } catch (e) {
    if (e instanceof KeyringError) return 'bad_key'
    throw e
  }
  // 있는지 먼저 읽지 않고 DB에 맡긴다: 이미 있으면 아무 일도 하지 않는다(덮으면 옛 글의 열쇠와 섞인다, 큰일 2)
  const { meta } = await db
    .prepare(
      `INSERT INTO key_canaries (key_version, canary_enc, created_at) VALUES (?, ?, ?)
       ON CONFLICT (key_version) DO NOTHING`,
    )
    .bind(CURRENT_KEY_VERSION, canary, Date.now())
    .run()
  // 서버가 쓰는 것과 같은 확인을 지난다 — 여기서 통과하면 대화 시작도 통과한다
  try {
    await sealKeyFor({ TEXT_KEY_V1: rawKey }, db)
  } catch (e) {
    if (e instanceof KeyError) return 'other_key'
    throw e
  }
  return meta.changes > 0 ? 'created' : 'kept'
}

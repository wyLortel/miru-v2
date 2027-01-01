// 열쇠 확인값(BR-517, 05 10절 key_canaries). 잠글 열쇠는 여기서만 나온다(스펙 05 AC-2.2):
// 틀린 열쇠(예: 로컬 열쇠를 운영에 넣음)로 새 글이 쌓이면 두 열쇠가 섞인 DB가 되어 되돌릴 수 없다(모듈3 5-2).
import { CURRENT_KEY_VERSION, loadKeyring, type Keyring, type KeySecrets } from './keyring'
import { openText, sealText, type Place, type SealKey } from './textCrypto'

// 정해진 글(2바이트 이상 → 43자 이상, 05 10절)과 자리(스펙 05 정한 것 5)
const CANARY_TEXT = 'miru-key-canary'
const canaryPlace = (version: string): Place => ({
  owner: 'system',
  table: 'key_canaries',
  rowId: version,
  column: 'canary_enc',
})

// 잠글 열쇠를 못 얻음(확인값 줄 없음·안 풀림·열쇠 비밀값 없음) → 학생 글 쓰기만 503(BR-517, 스펙 05 정한 것 4).
// 로그아웃·동의는 열쇠를 쓰지 않으니 이 오류를 만나지 않는다. 메시지에 이유를 넣지 않는다(DC-21)
export class KeyError extends Error {
  override name = 'KeyError'
  constructor() {
    super('key unavailable')
  }
}

// 통과한 열쇠만 기억한다(isolate마다 한 번, 02 Q-L6). 실패는 기억하지 않는다 — 줄을 넣거나 열쇠를 고치면 다음 요청에서 바로 풀린다
// 같은 CryptoKey면 어느 DB든 통과로 본다 — 운영은 isolate 하나에 DB 하나. 시험은 시험마다 새 열쇠를 만든다(리뷰 [6])
const passed = new WeakSet<CryptoKey>()

export async function sealKeyFor(secrets: KeySecrets, db: D1Database): Promise<SealKey> {
  let ring: Keyring
  try {
    ring = await loadKeyring(secrets)
  } catch {
    throw new KeyError()
  }
  const key = ring.keys.get(ring.current)!
  if (!passed.has(key)) {
    const row = await db
      .prepare(`SELECT canary_enc FROM key_canaries WHERE key_version = ?`)
      .bind(ring.current)
      .first<{ canary_enc: string }>()
    // 줄이 없어도 닫힌 쪽: 확인할 수 없으면 쓰지 않는다(06 G1)
    if (!row) throw new KeyError()
    let text: string
    try {
      text = await openText(ring, canaryPlace(ring.current), row.canary_enc)
    } catch {
      throw new KeyError()
    }
    if (text !== CANARY_TEXT) throw new KeyError()
    passed.add(key)
  }
  return { version: ring.current, key } as SealKey
}

// 확인값 줄을 만들 때(시험·운영 준비). 확인을 거치지 않는 유일한 잠그기라 정해진 글만 잠근다
export async function makeCanary(rawKey: string): Promise<string> {
  const ring = await loadKeyring({ TEXT_KEY_V1: rawKey })
  const key = { version: CURRENT_KEY_VERSION, key: ring.keys.get(CURRENT_KEY_VERSION)! } as SealKey
  return sealText(key, canaryPlace(CURRENT_KEY_VERSION), CANARY_TEXT)
}

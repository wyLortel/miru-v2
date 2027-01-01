// 열쇠 묶음(스펙 05, BR-517). 열쇠 비밀값은 모든 환경에서 TEXT_KEY_V1 한 이름, 값만 다르다(스펙 05 정한 것 3).
// 지금은 v1 하나. 교체(B-04)가 오면 TEXT_KEY_V2를 더하고 current를 올린다 — 암호문 앞 판 번호로 풀 열쇠를 고른다.

export type KeyVersion = 'v1'
export const CURRENT_KEY_VERSION: KeyVersion = 'v1'

// 열쇠 비밀값이 없거나 32바이트가 아니다. 메시지에 비밀값·이유를 넣지 않는다(DC-21).
// 응답은 부르는 쪽이 정한다: 쓰기는 canary.ts가 KeyError(503 "저장되지 않았어요")로, 읽기는 읽기 API 이슈에서(리뷰 [3])
export class KeyringError extends Error {
  override name = 'KeyringError'
  constructor() {
    super('keyring unavailable')
  }
}

export type KeySecrets = { TEXT_KEY_V1?: string }

export type Keyring = {
  readonly current: KeyVersion
  readonly keys: ReadonlyMap<KeyVersion, CryptoKey>
}

// isolate마다 한 번만 가져온다(Workers CPU 10ms, 모듈1 Q5). 바뀌지 않는 값이라 모듈 맨 위에 둬도 된다(모듈1 B1의 예외).
// 실패한 가져오기는 남기지 않는다 — 다음 요청이 다시 해 본다.
const imported = new Map<string, Promise<CryptoKey>>()

function decodeKey(raw: string | undefined): Uint8Array<ArrayBuffer> {
  if (!raw) throw new KeyringError()
  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = Uint8Array.from(atob(raw.trim()), (c) => c.charCodeAt(0))
  } catch {
    throw new KeyringError()
  }
  // AES-256 = 32바이트. 짧은 열쇠를 조용히 받으면 AES-128로 잠기게 된다
  if (bytes.length !== 32) throw new KeyringError()
  return bytes
}

function importKey(raw: string | undefined): Promise<CryptoKey> {
  const bytes = decodeKey(raw)
  const cacheKey = raw!.trim()
  let key = imported.get(cacheKey)
  if (!key) {
    key = crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
    key.catch(() => imported.delete(cacheKey))
    imported.set(cacheKey, key)
  }
  return key
}

export async function loadKeyring(secrets: KeySecrets): Promise<Keyring> {
  let v1: CryptoKey
  try {
    v1 = await importKey(secrets.TEXT_KEY_V1)
  } catch {
    throw new KeyringError()
  }
  return { current: CURRENT_KEY_VERSION, keys: new Map([['v1', v1]]) }
}

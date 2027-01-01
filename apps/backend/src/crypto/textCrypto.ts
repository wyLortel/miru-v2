// 학생 글을 잠그고 푸는 곳은 여기 한 곳뿐이다(DC-06, I1, 08 2-1 "잠금 문 하나").
// AES-256-GCM, 매번 새 12바이트 IV, 16바이트 태그. 꼴: `v1:` + base64url(IV ‖ 암호문+태그), `=` 없음(05 0절 — DB CHECK와 같은 꼴).
// 태그는 "암호문·AAD가 그대로인가"만 알려 준다. 누가 고쳤는지는 모른다.
import { log } from '../logging/log'
import type { Keyring, KeyVersion } from './keyring'

// 확인값(canary.ts)을 통과한 잠글 열쇠. 확인 없이 잠그는 길을 타입으로 막는다(BR-517, 스펙 05 AC-2.2)
declare const checked: unique symbol
export type SealKey = {
  readonly version: KeyVersion
  readonly key: CryptoKey
  readonly [checked]: true
}

// 학생 글 칸(05 표 정의 🔒) + 열쇠 확인값. 표·열 이름이 AAD에 들어가므로 바꾸면 그 칸의 글이 모두 안 열린다
export const SEALED_COLUMNS = {
  talk_messages: ['body_enc'],
  slot_drafts: ['body_enc'],
  answer_sentences: ['body_enc'],
  graph_scenes: ['point_enc', 'line_enc', 'name_enc', 'memo_enc'],
  graph_reflections: ['body_enc', 'sources_enc'],
  key_canaries: ['canary_enc'],
} as const

export type SealedTable = keyof typeof SEALED_COLUMNS

// 잠근 글이 묶이는 자리: 주인 | 표 | 줄 UUID | 열 이름(BR-513 + 2026-12-28 우영 결정 — 같은 줄의 다른 칸으로 옮겨도 안 풀리게)
export type Place = {
  [T in SealedTable]: {
    owner: string
    table: T
    rowId: string
    column: (typeof SEALED_COLUMNS)[T][number]
  }
}[SealedTable]

// 'slot_drafts.body_enc' 같은 표.열 이름
export type SealedAt = {
  [T in SealedTable]: `${T}.${(typeof SEALED_COLUMNS)[T][number]}`
}[SealedTable]

// 잠근 글만 저장소로 간다(08 2-1). sealText만 만든다 — DB에서 읽은 string도 Sealed가 아니다:
// 글을 다른 자리로 옮길 때는 풀어서 새 자리의 AAD로 다시 잠가야 하기 때문(BR-513).
// 표·열까지 타입에 담는다: 다른 칸용으로 잠근 글을 넣으면 AAD가 달라 영영 안 열린다(큰일 2, #107 리뷰 [2]).
// 저장소는 Sealed<'answer_sentences.body_enc'>처럼 자기 칸을 적고, 줄 id·주인은 place와 INSERT에 같은 변수를 쓴다.
export type Sealed<At extends SealedAt> = string & { readonly __sealedAt: At }
// 자리(place)에서 표.열 이름을 뽑는다. 조건부 타입으로 나눠야 표와 다른 표의 열이 섞이지 않는다
type AtOf<P extends Place> = P extends Place
  ? Extract<`${P['table']}.${P['column']}`, SealedAt>
  : never

// 풀기 실패. 메시지에 자리·글을 넣지 않는다(BR-514 ④)
export class TextOpenError extends Error {
  override name = 'TextOpenError'
  constructor() {
    super('text open failed')
  }
}

const enc = new TextEncoder()

// 조각마다 길이(2바이트)를 앞에 붙여 잇는다(02 3-6). '|'로만 이으면 조각 안의 '|'로 경계가 헷갈린다
export function aadOf(place: Place): Uint8Array<ArrayBuffer> {
  const parts = [place.owner, place.table, place.rowId, place.column].map((p) => enc.encode(p))
  const out = new Uint8Array(parts.reduce((n, p) => n + 2 + p.length, 0))
  let at = 0
  for (const p of parts) {
    if (p.length > 0xffff) throw new TextOpenError()
    out[at] = p.length >> 8
    out[at + 1] = p.length & 0xff
    out.set(p, at + 2)
    at += 2 + p.length
  }
  return out
}

function toBase64url(bytes: Uint8Array) {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64url(s: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new TextOpenError()
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0))
}

const IV_BYTES = 12
const TAG_BYTES = 16

export async function sealText<const P extends Place>(
  key: SealKey,
  place: P,
  plain: string,
): Promise<Sealed<AtOf<P>>> {
  // 같은 열쇠로 같은 IV를 두 번 쓰면 안 된다 → 매번 새 무작위 96비트(MDN AesGcmParams)
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aadOf(place), tagLength: TAG_BYTES * 8 },
    key.key,
    enc.encode(plain),
  )
  const out = new Uint8Array(IV_BYTES + ct.byteLength)
  out.set(iv)
  out.set(new Uint8Array(ct), IV_BYTES)
  return `${key.version}:${toBase64url(out)}` as Sealed<AtOf<P>>
}

export async function openText(keyring: Keyring, place: Place, sealed: string): Promise<string> {
  const colon = sealed.indexOf(':')
  // ':'가 없으면 판 번호도 없다 — 암호문 조각이 판 번호 자리로 가 기록에 닿지 않게(#107 리뷰 [4])
  const version = colon < 0 ? '' : sealed.slice(0, colon)
  const key = keyring.keys.get(version as KeyVersion)
  try {
    if (colon < 0 || !key) throw new TextOpenError()
    const bytes = fromBase64url(sealed.slice(colon + 1))
    if (bytes.length < IV_BYTES + TAG_BYTES) throw new TextOpenError()
    const pt = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: bytes.subarray(0, IV_BYTES),
        additionalData: aadOf(place),
        tagLength: TAG_BYTES * 8,
      },
      key,
      bytes.subarray(IV_BYTES),
    )
    return new TextDecoder('utf-8', { fatal: true }).decode(pt)
  } catch {
    // 표 이름·열쇠 판·고정 결과 코드만(BR-514 ④). 줄 id·주인·AAD·암호문·원래 오류는 남기지 않는다
    log({ result: 'TEXT_OPEN_FAILED', table: place.table, key_version: version })
    throw new TextOpenError()
  }
}

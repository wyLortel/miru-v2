// 학생 글 잠그기(스펙 05, #107) — 진짜 로컬 D1에서(DC-22, I1).
// 열쇠는 시험마다 실행 중에 새로 만든다: 코드에 열쇠 글자가 없고(비밀값 검사), 시험끼리 확인값 기억이 섞이지 않는다.
// 학생 글은 합성만(D-048-4).
import { env } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app/create-app'
import { makeCanary, sealKeyFor } from '../src/crypto/canary'
import { loadKeyring } from '../src/crypto/keyring'
import { openText, sealText, type Place, type Sealed } from '../src/crypto/textCrypto'
import { CANARY, createStudent, writeHeaders } from './helpers'

const DB = env.DB
const T0 = 1_767_000_000_000 // epoch ms(DC-32)
const uuid = () => crypto.randomUUID()

// 32바이트 무작위 열쇠(base64) — 실행 중에만 있다
function freshKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
}

async function setCanary(rawKey: string | null) {
  await DB.prepare(`DELETE FROM key_canaries WHERE key_version = 'v1'`).run()
  if (rawKey === null) return
  await DB.prepare(
    `INSERT INTO key_canaries (key_version, canary_enc, created_at) VALUES ('v1', ?, ?)`,
  )
    .bind(await makeCanary(rawKey), T0)
    .run()
}

// 확인값을 통과한 잠글 열쇠 + 같은 열쇠의 풀 열쇠 묶음
async function keys() {
  const raw = freshKey()
  await setCanary(raw)
  const secrets = { TEXT_KEY_V1: raw }
  return { raw, seal: await sealKeyFor(secrets, DB), ring: await loadKeyring(secrets) }
}

const draftPlace = (owner: string, rowId = uuid()) =>
  ({ owner, table: 'slot_drafts', rowId, column: 'body_enc' }) as const satisfies Place

function b64urlBytes(s: string) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0))
}

// 어느 칸의 암호문 꼴 CHECK가 막았는지까지 본다(NULL 허용 칸은 식 앞에 'x IS NULL OR (')
const ENC = (col: string) =>
  new RegExp(`CHECK constraint failed: (${col} IS NULL OR \\()?${col} GLOB 'v\\[1-9\\]\\*:\\*'`)

const count = async (table: string) =>
  (await DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())!.n

describe('잠그기·풀기 (스펙 05 1절, BR-512·513)', () => {
  it('[AC-1.1] 같은 글도 잠글 때마다 다른 v1 암호문이 되고 IV는 12바이트다', async () => {
    const { seal } = await keys()
    const place = draftPlace(uuid())
    const a = await sealText(seal, place, CANARY)
    const b = await sealText(seal, place, CANARY)
    expect(a).not.toBe(b)
    for (const enc of [a, b]) {
      expect(enc).toMatch(/^v1:[A-Za-z0-9_-]+$/)
      const bytes = b64urlBytes(enc.slice(3))
      // IV 12 + 평문 UTF-8 + 태그 16
      expect(bytes.length).toBe(12 + new TextEncoder().encode(CANARY).length + 16)
    }
    expect(a.slice(3, 19)).not.toBe(b.slice(3, 19)) // IV 자리(앞 12바이트 = 16자)가 다르다
    expect(a).not.toContain(CANARY)
  })

  it('[AC-1.2] 잠근 글은 같은 주인·같은 줄 번호로만 풀린다', async () => {
    const { seal, ring } = await keys()
    const owner = uuid()
    const place = draftPlace(owner)
    const enc = await sealText(seal, place, CANARY)
    expect(await openText(ring, place, enc)).toBe(CANARY)
    // 같은 학생의 다른 줄 번호
    await expect(openText(ring, { ...place, rowId: uuid() }, enc)).rejects.toThrow(
      expect.objectContaining({ name: 'TextOpenError' }),
    )
  })

  it('[AC-1.3] 다른 학생의 줄로 옮긴 암호문은 풀리지 않는다', async () => {
    const { seal, ring } = await keys()
    const place = draftPlace(uuid())
    const enc = await sealText(seal, place, CANARY)
    await expect(openText(ring, { ...place, owner: uuid() }, enc)).rejects.toThrow(
      expect.objectContaining({ name: 'TextOpenError' }),
    )
  })

  it('[AC-1.4] 같은 학생이라도 다른 표의 줄로 옮긴 암호문은 풀리지 않는다', async () => {
    const { seal, ring } = await keys()
    const place = draftPlace(uuid())
    const enc = await sealText(seal, place, CANARY)
    // 칸 초안 → 답변 문장: 같은 주인·같은 줄 번호·같은 열 이름, 표만 다름
    await expect(
      openText(ring, { ...place, table: 'answer_sentences', column: 'body_enc' }, enc),
    ).rejects.toThrow(expect.objectContaining({ name: 'TextOpenError' }))
  })

  it('[AC-1.5] 같은 줄의 다른 칸으로 옮긴 암호문은 풀리지 않는다', async () => {
    const { seal, ring } = await keys()
    const place: Place = { owner: uuid(), table: 'graph_scenes', rowId: uuid(), column: 'line_enc' }
    const enc = await sealText(seal, place, CANARY)
    expect(await openText(ring, place, enc)).toBe(CANARY)
    await expect(openText(ring, { ...place, column: 'name_enc' }, enc)).rejects.toThrow(
      expect.objectContaining({ name: 'TextOpenError' }),
    )
  })

  it('[AC-1.6] 학생 글 칸에 평문을 넣으면 DB가 거절하고 sealText 값은 받는다', async () => {
    const { seal } = await keys()
    const u = await createStudent()
    const d = uuid()
    const s = uuid()
    const r = uuid()
    const at = (table: Place['table'], rowId: string, column: string, plain: string) =>
      sealText(seal, { owner: u, table, rowId, column } as Place, plain)

    const draft = (body: string) =>
      DB.prepare(
        `INSERT INTO slot_drafts (id, user_id, question_code, slot_key, position, body_enc, question_version, prompt_version, created_at)
         VALUES (?, ?, 'q_test', 'scene', 0, ?, 1, 1, ?)`,
      )
        .bind(d, u, body, T0)
        .run()
    const scene = (point: string, line: string, name: string, memo: string) =>
      DB.prepare(
        `INSERT INTO graph_scenes (id, user_id, point_enc, line_enc, name_enc, memo_enc, client_send_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(s, u, point, line, name, memo, uuid(), T0, T0)
        .run()
    const reflection = (body: string, sources: string) =>
      DB.prepare(
        `INSERT INTO graph_reflections (id, user_id, kind, body_enc, sources_enc, created_at, updated_at)
         VALUES (?, ?, 'rise', ?, ?, ?, ?)`,
      )
        .bind(r, u, body, sources, T0, T0)
        .run()

    // 평문은 칸마다 거절(어느 칸의 CHECK가 막았는지까지)
    const ok = await at('slot_drafts', d, 'body_enc', CANARY)
    await expect(draft(CANARY)).rejects.toThrow(ENC('body_enc'))
    const p = await at('graph_scenes', s, 'point_enc', '{"p":"hs","h":3}')
    const l = await at('graph_scenes', s, 'line_enc', CANARY)
    const n = await at('graph_scenes', s, 'name_enc', CANARY)
    const m = await at('graph_scenes', s, 'memo_enc', '') // 빈 글도 41자로 통과
    await expect(scene(p, l, n, CANARY)).rejects.toThrow(ENC('memo_enc'))
    await expect(scene(p, l, CANARY, m)).rejects.toThrow(ENC('name_enc'))
    await expect(scene(p, CANARY, n, m)).rejects.toThrow(ENC('line_enc'))
    await expect(scene(CANARY, l, n, m)).rejects.toThrow(ENC('point_enc'))
    const rb = await at('graph_reflections', r, 'body_enc', CANARY)
    const rs = await at('graph_reflections', r, 'sources_enc', JSON.stringify([s]))
    await expect(reflection(rb, CANARY)).rejects.toThrow(ENC('sources_enc'))
    await expect(reflection(CANARY, rs)).rejects.toThrow(ENC('body_enc'))

    // sealText 값은 모두 받는다
    await draft(ok)
    await scene(p, l, n, m)
    await reflection(rb, rs)
    expect(m.length).toBe(41)
    const row = await DB.prepare(
      `SELECT (SELECT count(*) FROM slot_drafts WHERE user_id = ?1) +
              (SELECT count(*) FROM graph_scenes WHERE user_id = ?1) +
              (SELECT count(*) FROM graph_reflections WHERE user_id = ?1) AS n`,
    )
      .bind(u)
      .first<{ n: number }>()
    expect(row!.n).toBe(3)
  })

  it('[AC-1.7] 저장소 자리에 그냥 문자열이나 다른 칸용 암호문을 넣으면 타입 검사가 막는다', async () => {
    // 저장소가 받는 모양(예): 자기 칸용으로 잠근 글만. test:typecheck가 아래 @ts-expect-error를 지킨다
    const draftRepo = (body: Sealed<'slot_drafts.body_enc'>) => body
    const sentenceRepo = (body: Sealed<'answer_sentences.body_enc'>) => body
    const { seal } = await keys()
    const draft = await sealText(seal, draftPlace(uuid()), CANARY)
    // @ts-expect-error — 평문 string은 Sealed가 아니다
    draftRepo(CANARY)
    // @ts-expect-error — DB에서 읽은 string도 Sealed가 아니다(다시 잠그지 않고 옮기지 못하게)
    draftRepo('v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')
    // @ts-expect-error — 칸 초안용으로 잠근 글을 답변 문장 칸에 넣지 못한다(풀어서 새 자리로 다시 잠가야, BR-513)
    sentenceRepo(draft)
    const scene = await sealText(
      seal,
      { owner: uuid(), table: 'graph_scenes', rowId: uuid(), column: 'line_enc' },
      CANARY,
    )
    const nameRepo = (body: Sealed<'graph_scenes.name_enc'>) => body
    // @ts-expect-error — 같은 표의 다른 열용 암호문도 막는다(AC-1.5와 같은 약속)
    nameRepo(scene)
    expect(draftRepo(draft)).toMatch(/^v1:/)
  })
})

describe('열쇠 확인값 (스펙 05 2절, BR-517)', () => {
  // 시험 전용 쓰기 길: 확인값 → 잠그기 → 칸 초안 INSERT. 진짜 미들웨어·오류 처리·D1을 지난다
  let writeKey: string | undefined
  const app = createApp((api) => {
    api.post('/test/seal-write', async (c) => {
      const { user_id } = await c.req.json<{ user_id: string }>()
      const key = await sealKeyFor({ TEXT_KEY_V1: writeKey }, c.env.DB)
      const id = uuid()
      const body = await sealText(
        key,
        { owner: user_id, table: 'slot_drafts', rowId: id, column: 'body_enc' },
        CANARY,
      )
      await c.env.DB.prepare(
        `INSERT INTO slot_drafts (id, user_id, question_code, slot_key, position, body_enc, question_version, prompt_version, created_at)
         VALUES (?, ?, 'q_test', 'scene', 0, ?, 1, 1, ?)`,
      )
        .bind(id, user_id, body, T0)
        .run()
      return c.json({ id })
    })
  })
  const write = (userId: string) =>
    app.request(
      '/api/v2/test/seal-write',
      { method: 'POST', headers: writeHeaders(), body: JSON.stringify({ user_id: userId }) },
      env,
    )

  it('[AC-2.1] 열쇠 확인값이 안 풀리면 쓰기는 503이고 아무 줄도 안 생긴다', async () => {
    const u = await createStudent()
    const cases: Array<[string, () => Promise<void>]> = [
      [
        '다른 열쇠로 만든 확인값',
        async () => {
          await setCanary(freshKey())
          writeKey = freshKey()
        },
      ],
      [
        '확인값 줄 없음',
        async () => {
          await setCanary(null)
          writeKey = freshKey()
        },
      ],
      [
        '열쇠 비밀값 없음',
        async () => {
          await setCanary(freshKey())
          writeKey = undefined
        },
      ],
      [
        '32바이트가 아닌 열쇠',
        async () => {
          // 16바이트는 AES-128로는 맞는 열쇠라 가져오기가 성공한다 → 길이 검사만 막는다
          const bytes = crypto.getRandomValues(new Uint8Array(16))
          writeKey = btoa(String.fromCharCode(...bytes))
          // 그 열쇠로 확인값을 만들 수 있다면(길이 검사가 빠졌다면) 만든다 → 503은 길이 검사 때문이어야 한다
          await expect(loadKeyring({ TEXT_KEY_V1: writeKey })).rejects.toThrow(
            expect.objectContaining({ name: 'KeyringError' }),
          )
          await setCanary(writeKey).catch(() => setCanary(null))
        },
      ],
    ]
    for (const [, arrange] of cases) {
      await arrange()
      const before = await count('slot_drafts')
      const res = await write(u)
      expect(res.status).toBe(503)
      const body = await res.json<{ error: { code: string; message: string } }>()
      expect(body.error.code).toBe('KEY_UNAVAILABLE')
      expect(body.error.message).toBe('저장되지 않았어요. 잠시 뒤 다시 시도해 주세요.')
      expect(await count('slot_drafts')).toBe(before)
    }
  })

  it('[AC-2.2] 확인값이 맞으면 같은 쓰기 길로 잠근 줄이 생기고 풀린다', async () => {
    const u = await createStudent()
    writeKey = freshKey()
    await setCanary(writeKey)
    const res = await write(u)
    expect(res.status).toBe(200)
    const { id } = await res.json<{ id: string }>()
    const row = await DB.prepare(`SELECT body_enc FROM slot_drafts WHERE id = ?`)
      .bind(id)
      .first<{ body_enc: string }>()
    expect(row!.body_enc).not.toContain(CANARY)
    const ring = await loadKeyring({ TEXT_KEY_V1: writeKey })
    expect(
      await openText(
        ring,
        { owner: u, table: 'slot_drafts', rowId: id, column: 'body_enc' },
        row!.body_enc,
      ),
    ).toBe(CANARY)
  })

  it('[AC-2.3] 확인값이 한 번 통과하면 같은 isolate에서는 다시 읽지 않고, 실패는 다음 요청이 다시 확인한다', async () => {
    const raw = freshKey()
    const secrets = { TEXT_KEY_V1: raw }
    // 실패는 기억하지 않는다: 줄이 없어 실패 → 다시 불러도 실패(실패가 통과로 바뀌지 않음) → 줄을 넣으면 다음 확인은 통과
    await setCanary(null)
    for (let i = 0; i < 2; i++) {
      await expect(sealKeyFor(secrets, DB)).rejects.toThrow(
        expect.objectContaining({ name: 'KeyError' }),
      )
    }
    await setCanary(raw)
    await sealKeyFor(secrets, DB)
    // 통과는 기억한다: 줄을 지워도 같은 열쇠는 다시 읽지 않는다(CPU 10ms, 02 Q-L6)
    await setCanary(null)
    await expect(sealKeyFor(secrets, DB)).resolves.toBeDefined()
  })

  it('[AC-2.3] 같은 열쇠 비밀값으로 여러 번 불러도 열쇠 가져오기는 한 번이다', async () => {
    // workerd의 crypto.subtle은 스파이로 못 가로챈다 → 같은 CryptoKey 객체가 돌아오는지(가져오기를 다시 하면 새 객체)로 본다
    const raw = freshKey()
    const a = await loadKeyring({ TEXT_KEY_V1: raw })
    const b = await loadKeyring({ TEXT_KEY_V1: raw })
    expect(a.keys.get('v1')).toBe(b.keys.get('v1'))
    const other = await loadKeyring({ TEXT_KEY_V1: freshKey() })
    expect(other.keys.get('v1')).not.toBe(a.keys.get('v1'))
  })
})

describe('기록 (스펙 05 3절, BR-514 ④)', () => {
  afterEach(() => vi.restoreAllMocks())

  it('[AC-3.1] 풀기 실패 기록에 평문·AAD·줄 id가 없다', async () => {
    const { seal, ring } = await keys()
    const owner = uuid()
    const rowId = uuid()
    const place = draftPlace(owner, rowId)
    const enc = await sealText(seal, place, CANARY)
    const lines: string[] = []
    vi.spyOn(console, 'log').mockImplementation(
      (...args) => void lines.push(args.map(String).join(' ')),
    )
    vi.spyOn(console, 'error').mockImplementation(
      (...args) => void lines.push(args.map(String).join(' ')),
    )
    vi.spyOn(console, 'warn').mockImplementation(
      (...args) => void lines.push(args.map(String).join(' ')),
    )

    const wrongOwner = uuid()
    let thrown: unknown
    try {
      await openText(ring, { ...place, owner: wrongOwner }, enc)
    } catch (e) {
      thrown = e
    }
    expect(thrown).toMatchObject({ name: 'TextOpenError' })
    const err = thrown as Error
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0])).toEqual({
      result: 'TEXT_OPEN_FAILED',
      table: 'slot_drafts',
      key_version: 'v1',
    })
    // 기록에도 오류 메시지·stack에도 평문·주인·줄 id·AAD 조각·암호문이 없다
    for (const text of [lines[0], err.message, String(err.stack ?? '')]) {
      for (const secret of [CANARY, owner, wrongOwner, rowId, enc.slice(3), 'body_enc']) {
        expect(text).not.toContain(secret)
      }
    }

    // 꼴이 깨진 암호문(':' 없음·모르는 판)에서도 암호문 조각이 판 번호 자리로 가지 않는다(리뷰 [4])
    lines.length = 0
    const noColon = enc.replace(':', '')
    await expect(openText(ring, place, noColon)).rejects.toThrow(
      expect.objectContaining({ name: 'TextOpenError' }),
    )
    await expect(openText(ring, place, 'v9' + enc.slice(2))).rejects.toThrow(
      expect.objectContaining({ name: 'TextOpenError' }),
    )
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[0])).toEqual({ result: 'TEXT_OPEN_FAILED', table: 'slot_drafts' })
    expect(JSON.parse(lines[1])).toEqual({
      result: 'TEXT_OPEN_FAILED',
      table: 'slot_drafts',
      key_version: 'v9',
    })
    for (const line of lines) expect(line).not.toContain(enc.slice(3, 20))
  })
})

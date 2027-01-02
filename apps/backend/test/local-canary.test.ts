// 로컬 확인값 줄 도구의 알맹이(스펙 29) — 진짜 로컬 D1에서(DC-22)
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { catalog } from '../src/catalog/catalog'
import { CURRENT_KEY_VERSION } from '../src/crypto/keyring'
import app from '../src/index'
import { addCanaryRow } from '../tools/canary-row'
import { createStudent, loginAs, writeHeaders } from './helpers'
import { DB, count, run } from './rows'

// 시험 전용 가짜 열쇠(32바이트). 통과한 열쇠는 isolate가 기억하므로 시험마다 다른 것을 쓴다
const fakeKey = (word: string) => btoa(word.repeat(8))

const rows = async () => (await DB.prepare(`SELECT * FROM key_canaries`).all()).results

async function startTalk(key: string) {
  const student = await loginAs(await createStudent())
  const res = await app.request(
    '/api/v2/question/talk',
    {
      method: 'POST',
      headers: { ...writeHeaders(student), 'x-question-code': catalog.listQuestions()[0].code },
      body: JSON.stringify({ start: 'fresh' }),
    },
    { ...env, TEXT_KEY_V1: key },
  )
  const body = (await res.json()) as { error?: { code: string } }
  return {
    status: res.status,
    code: body.error?.code,
    talks: await count('talks', 'user_id = ?', student.userId),
  }
}

beforeEach(async () => {
  await run(`DELETE FROM key_canaries`)
})

describe('로컬 열쇠 확인값 줄 만들기', () => {
  it('[AC-1.1] 도구가 만든 줄로 대화 시작이 503이 아니다', async () => {
    const key = fakeKey('test')
    // 줄이 없을 때는 닫힌 쪽 그대로(스펙 05 AC-2.1)
    expect(await startTalk(key)).toEqual({ status: 503, code: 'KEY_UNAVAILABLE', talks: 0 })

    expect(await addCanaryRow(DB, key)).toBe('created')

    expect(await rows()).toMatchObject([{ key_version: CURRENT_KEY_VERSION }])
    // 도구가 DB 줄을 다시 읽어 확인한 열쇠를 isolate가 기억하므로, 줄 자체는 도구 안의 확인과 위 rows()가 지킨다
    expect(await startTalk(key)).toEqual({ status: 201, code: undefined, talks: 1 })
  })

  it('[AC-1.2] 확인값 줄이 이미 있으면 도구가 덮어쓰지 않는다', async () => {
    const key = fakeKey('fake')
    expect(await addCanaryRow(DB, key)).toBe('created')
    const before = await rows()

    expect(await addCanaryRow(DB, key)).toBe('kept')

    // 같은 글도 잠글 때마다 암호문이 다르다 → 값이 같으면 다시 쓰지 않은 것이다
    expect(await rows()).toEqual(before)
  })

  it('[AC-1.3] 다른 열쇠로 만든 줄이 있으면 그대로 두고 열쇠가 다르다고 알린다', async () => {
    const [oldKey, newKey] = [fakeKey('demo'), fakeKey('mock')]
    await addCanaryRow(DB, oldKey)
    const before = await rows()

    expect(await addCanaryRow(DB, newKey)).toBe('other_key')

    expect(await rows()).toEqual(before)
    expect(await startTalk(oldKey)).toMatchObject({ status: 201 })
    expect(await startTalk(newKey)).toMatchObject({ status: 503, code: 'KEY_UNAVAILABLE' })
  })

  it.each([
    ['없으면', undefined],
    ['비어 있으면', ''],
    ['32바이트보다 짧으면', btoa('test')],
    ['base64가 아니면', '***'],
  ])('[AC-1.4] 열쇠가 %s 줄을 만들지 않는다', async (_, key) => {
    expect(await addCanaryRow(DB, key)).toBe('bad_key')
    expect(await rows()).toEqual([])
  })
})

// 진짜 API로 대화를 만드는 재료 — talk-skip·talk-erase 시험이 함께 쓴다(스펙 39).
// 가짜 OpenAI는 fetch만 바꾼다. 학생 글은 합성만(D-048-4).
import { env } from 'cloudflare:workers'
import { expect, vi } from 'vitest'
import { catalog } from '../src/catalog/catalog'
import { CONSENT_VERSION } from '../src/consent/consent'
import app from '../src/index'
import { putCanary } from './graph-rows'
import { createStudent, loginAs, writeHeaders, type Device } from './helpers'
import { DB, run, uuid } from './rows'

export const [Q1, Q2] = catalog.listQuestions()
export const TALK = '/api/v2/question/talk'
export const REAL: Env = { ...env, AI_MODE: 'openai', OPENAI_API_KEY: 'test'.repeat(8) } as never

type Out = {
  ack: string
  question: string
  target_slot: string | null
  slot_assignments: object[]
  caution_item: string | null
}
export const fetchMock = vi.fn<typeof fetch>()
const aiReply = (over: Partial<Out>) => {
  const out = {
    ack: '',
    question: '그때 제일 먼저 해 본 건 뭐였어요?',
    target_slot: null,
    slot_assignments: [],
    caution_item: null,
    ...over,
  }
  const content = [{ type: 'output_text', text: JSON.stringify(out) }]
  return Response.json({ status: 'completed', output: [{ type: 'message', content }] })
}
export const aiSays = (over: Partial<Out> = {}) =>
  fetchMock.mockImplementation(async () => aiReply(over))
// 답하기 전에 무언가 일어난다
export const during = (work: () => Promise<unknown>, over: Partial<Out> = {}) =>
  fetchMock.mockImplementationOnce(async () => {
    await work()
    return aiReply(over)
  })
export const sentInput = () => {
  const [, init] = fetchMock.mock.calls.at(-1)!
  return (JSON.parse(String(init!.body)) as { input: string }).input
}

export const sentInstructions = () => {
  const [, init] = fetchMock.mock.calls.at(-1)!
  return (JSON.parse(String(init!.body)) as { instructions: string }).instructions
}

export async function setUp() {
  fetchMock.mockReset()
  aiSays()
  vi.stubGlobal('fetch', fetchMock)
  await run('DELETE FROM ai_usage_total')
  await run('INSERT OR REPLACE INTO settings (id, ai_calls_enabled) VALUES (1, 1)')
  await putCanary()
}

export const call = (
  d: Device | undefined,
  method: string,
  path: string,
  { body, code = Q1.code, e = REAL, headers = {} }: CallOptions = {},
) =>
  app.request(
    path,
    {
      method,
      headers: { ...writeHeaders(d), ...(code && { 'x-question-code': code }), ...headers },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    },
    e,
  )
type CallOptions = {
  body?: unknown
  code?: string | null
  e?: Env
  headers?: Record<string, string>
}

// 대화를 연 학생
export async function talker(code = Q1.code) {
  const d = await loginAs(await createStudent())
  await run('UPDATE users SET ai_consent_version = ? WHERE id = ?', CONSENT_VERSION, d.userId)
  await open(d, code)
  return d
}
export const open = (d: Device, code = Q1.code) =>
  call(d, 'POST', TALK, { body: { start: 'fresh' }, code })
export const talkRow = (d: Device, code = Q1.code) =>
  DB.prepare('SELECT * FROM talks WHERE user_id = ? AND question_code = ?')
    .bind(d.userId, code)
    .first<{ id: string; version: number; pending_reply_to: string | null }>()
// 지금 판으로 한마디 보낸다
export async function say(d: Device, text: string, over: Record<string, unknown> = {}) {
  const talk_version = (await talkRow(d))!.version
  const body = { client_send_id: uuid(), talk_version, text, ...over }
  return call(d, 'POST', `${TALK}/turns`, { body })
}
export const errorOf = async (res: Response) => [
  res.status,
  ((await res.json()) as { error: { code: string } }).error.code,
]
export const rows = async (d: Device, table: string) =>
  (
    await DB.prepare(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY rowid`)
      .bind(d.userId)
      .all<Record<string, string | number | null>>()
  ).results
// 이 학생의 대화 쪽 줄을 통째로 — "아무것도 안 바뀌었다"를 값으로 본다
export const snapshot = async (d: Device) =>
  JSON.stringify(
    await Promise.all(
      ['talks', 'talk_messages', 'talk_slot_states', 'slot_drafts', 'ai_usage', 'graph_scenes'].map(
        (t) => rows(d, t),
      ),
    ),
  )
export async function expectBlocked(
  d: Device,
  request: () => Promise<Response> | Response,
  why: [number, string],
) {
  const before = await snapshot(d)
  expect(await errorOf(await request())).toEqual(why)
  expect(await snapshot(d)).toBe(before)
}

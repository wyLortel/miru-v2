// 그래프 첫 화면(API-27)과 장면 시작(API-28) — 스펙 25. 둘 다 AI 0번.
import { cutoffFor, expiresAt } from '../cleanup/expiry'
import { sealKeyFor } from '../crypto/canary'
import { loadKeyring } from '../crypto/keyring'
import { openText, sealText } from '../crypto/textCrypto'
import { dayKst } from '../shared/clock'
import { PROMPT_VERSION } from '../prompts/professor.v1'
import { insertScene, loadGraph, loadStarted } from './graph.repo'
import { segmentsOf, sortPoints } from './line'
import { recallFirst, type PeriodCode } from './periods.v1'
import { parsePoint, pointText } from './point'
import { SCENE_SLOTS, SCENE_VERSION, slotLabel } from './scene.v1'

export type GraphEnv = Pick<Env, 'DB' | 'TEXT_KEY_V1'>

export const scenePlace = <C extends 'point_enc' | 'line_enc' | 'name_enc' | 'memo_enc'>(
  owner: string,
  rowId: string,
  column: C,
) => ({ owner, table: 'graph_scenes', rowId, column }) as const

// 지워지는 때는 다음 날 0시라, 학생에게 말하는 날짜는 그 직전의 날이다(D-064)
export const lastDay = (lastAt: number) => dayKst(expiresAt(lastAt) - 1)

// withNames: 학생이 [내 글 보이기]를 켰을 때만(BR-810)
export async function getGraph(env: GraphEnv, userId: string, now: number, withNames: boolean) {
  const { points, filled, resting, reflections } = await loadGraph(
    env.DB,
    userId,
    cutoffFor(now),
    withNames,
  )
  const ring = await loadKeyring(env)
  const open = (id: string, column: 'point_enc' | 'name_enc', text: string) =>
    openText(ring, scenePlace(userId, id, column), text)

  const sorted = sortPoints(
    await Promise.all(
      points.map(async (r) => ({
        ...parsePoint(await open(r.id, 'point_enc', r.point_enc)),
        sceneId: r.id,
        createdAt: r.created_at,
        name: r.name_enc === null ? null : await open(r.id, 'name_enc', r.name_enc),
      })),
    ),
  )
  const segments = segmentsOf(sorted)
  const going = (dir: 'up' | 'down') => segments.filter((s) => s.dir === dir).length
  return {
    points: sorted.map((p) => ({
      scene_id: p.sceneId,
      period_code: p.period,
      height: p.height,
      filled_slots: 1 + (filled.get(p.sceneId) ?? 0), // 1 = 한 줄. 점은 모두 한 줄이 있다
      // 한 줄 앞부분으로 대신하지 않는다 — 학생은 이름만 켠 줄 안다(API-27)
      ...(withNames && { name: p.name }),
    })),
    segments,
    counts: {
      points: sorted.filter((p) => p.height !== null).length,
      up: going('up'),
      down: going('down'),
    },
    resting_scene_talks: resting.map((t) => ({
      scene_id: t.scene_id,
      expires_on: lastDay(t.last_at),
    })),
    reflections_saved: {
      rise: reflections.has('rise'),
      fall: reflections.has('fall'),
      values: reflections.has('values'),
      criteria: reflections.has('criteria'),
    },
  }
}

async function getStarted(env: GraphEnv, userId: string, clientSendId: string, now: number) {
  const { scene, messages, states, drafts } = await loadStarted(
    env.DB,
    userId,
    clientSendId,
    cutoffFor(now),
  )
  if (!scene) return null
  const ring = await loadKeyring(env)
  const openBody = (table: 'talk_messages' | 'slot_drafts', r: { id: string; body_enc: string }) =>
    openText(ring, { owner: userId, table, rowId: r.id, column: 'body_enc' }, r.body_enc)
  const [point, texts, draftTexts] = await Promise.all([
    openText(ring, scenePlace(userId, scene.id, 'point_enc'), scene.point_enc),
    Promise.all(messages.map((m) => openBody('talk_messages', m))),
    Promise.all(drafts.map((d) => openBody('slot_drafts', d))),
  ])
  const { height } = parsePoint(point)
  return {
    scene_id: scene.id,
    version: scene.version,
    talk: {
      kind: 'scene' as const,
      version: scene.talk_version,
      messages: messages.map((m, i) => ({ role: m.role, kind: m.turn_kind, text: texts[i] })),
      slots: SCENE_SLOTS.map((key, i) => ({
        key,
        label: slotLabel(key, height),
        order: i + 1,
        closed: states.find((s) => s.slot_key === key)?.closed_reason ?? null,
        drafts: drafts.flatMap((d, n) =>
          d.slot_key === key ? [{ id: d.id, text: draftTexts[n] }] : [],
        ),
      })),
    },
  }
}

// 대화가 그사이 끝났으면 null. 만들었든 아니든 DB에 있는 것을 돌려준다 — 두 번 누른 화면이 같은 대화를 본다
export async function startScene(
  env: GraphEnv,
  userId: string,
  input: { clientSendId: string; period: PeriodCode },
  now: number,
) {
  const key = await sealKeyFor(env, env.DB) // 못 잠그면 아무것도 쓰지 않는다(BR-517)
  const [id, firstId] = [crypto.randomUUID(), crypto.randomUUID()]
  const created = await insertScene(env.DB, {
    id,
    talkId: crypto.randomUUID(),
    userId,
    clientSendId: input.clientSendId,
    // 높이는 학생이 누른 뒤에만 생긴다(BR-320)
    point: await sealText(
      key,
      scenePlace(userId, id, 'point_enc'),
      pointText({ period: input.period, height: null }),
    ),
    questionVersion: SCENE_VERSION,
    promptVersion: PROMPT_VERSION,
    first: {
      id: firstId,
      body: await sealText(
        key,
        { owner: userId, table: 'talk_messages', rowId: firstId, column: 'body_enc' },
        recallFirst(input.period),
      ),
    },
    now,
  })
  const scene = await getStarted(env, userId, input.clientSendId, now)
  return scene && { created, scene }
}

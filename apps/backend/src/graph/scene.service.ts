// 장면 펼치기·고치기·지우기(API-29·30·31) — 스펙 33. 셋 다 AI 0번.
import { cutoffFor } from '../cleanup/expiry'
import { sealKeyFor } from '../crypto/canary'
import { loadKeyring, type Keyring } from '../crypto/keyring'
import { openText, sealText, type SealKey } from '../crypto/textCrypto'
import { HELP_LINES } from '../guard/phrases'
import type { CareWord } from '../turnPolicy/careWords'
import { careOf } from '../turnPolicy/prefilter'
import { lastDay, scenePlace, type GraphEnv } from './graph.service'
import type { PeriodCode } from './periods.v1'
import { parsePoint, pointText, type Level } from './point'
import { deleteScene, loadScene, loadForEdit, updateScene, type SceneChange } from './scene.repo'
import { SCENE_SLOTS, slotLabel } from './scene.v1'

// withTexts: 학생이 [내 글 보이기]를 켰거나 그 장면을 열었을 때만(BR-810)
export async function getScene(
  env: GraphEnv,
  userId: string,
  sceneId: string | undefined,
  now: number,
  withTexts: boolean,
) {
  if (!sceneId) return null
  const { scene, drafts, talkLastAt } = await loadScene(
    env.DB,
    userId,
    sceneId,
    cutoffFor(now),
    withTexts,
  )
  if (!scene) return null
  const ring = await loadKeyring(env)
  const { period, height } = parsePoint(
    await openText(ring, scenePlace(userId, sceneId, 'point_enc'), scene.point_enc),
  )
  const card = {
    scene_id: sceneId,
    version: scene.version,
    period_code: period,
    height,
    filled_slots: scene.has_line + new Set(drafts.map((d) => d.slot_key)).size,
    talk_resting: talkLastAt === null ? null : { expires_on: lastDay(talkLastAt) },
  }
  if (!withTexts) return card
  const open = (column: 'name_enc' | 'line_enc' | 'memo_enc') => {
    const sealed = scene[column]
    return sealed === null ? null : openText(ring, scenePlace(userId, sceneId, column), sealed)
  }
  const [name, line, memo, bodies] = await Promise.all([
    open('name_enc'),
    open('line_enc'),
    open('memo_enc'),
    Promise.all(
      drafts.map((d) =>
        openText(
          ring,
          { owner: userId, table: 'slot_drafts', rowId: d.id, column: 'body_enc' },
          d.body_enc!,
        ),
      ),
    ),
  ])
  return {
    ...card,
    name,
    line,
    memo,
    slots: SCENE_SLOTS.map((key) => ({
      key,
      label: slotLabel(key, height),
      drafts: drafts.flatMap((d, i) =>
        d.slot_key === key ? [{ draft_id: d.id, text: bodies[i] }] : [],
      ),
    })),
  }
}

const TEXT_FIELDS = ['name', 'memo', 'line'] as const
type TextField = (typeof TEXT_FIELDS)[number]
export type SceneFields = Partial<Record<TextField, string>> & {
  height?: Level | null
  period?: PeriodCode
}
export type SceneEdit = { sceneId: string; version: number; fields: SceneFields }

// 빈 이름·메모는 지우기다(API-30). 그 밖의 글은 다듬지 않는다 — 학생이 쓴 그대로(D-007)
const isBlank = (text: string) => !/\S/.test(text)

async function sealChange(
  key: SealKey,
  ring: Keyring,
  userId: string,
  { sceneId, fields }: SceneEdit,
  point: string,
): Promise<SceneChange> {
  const change: SceneChange = {}
  const { name, memo, line, height, period } = fields
  const seal = <C extends 'line_enc' | 'name_enc' | 'memo_enc'>(column: C, text: string) =>
    sealText(key, scenePlace(userId, sceneId, column), text)
  if (name !== undefined) change.name_enc = isBlank(name) ? null : await seal('name_enc', name)
  if (memo !== undefined) change.memo_enc = isBlank(memo) ? null : await seal('memo_enc', memo)
  if (line !== undefined) change.line_enc = await seal('line_enc', line)
  if (height !== undefined || period !== undefined) {
    const place = scenePlace(userId, sceneId, 'point_enc')
    // 시기와 높이는 한 덩어리로 잠겨 있다 → 보내지 않은 쪽은 지금 값을 그대로 옮긴다(BR-320).
    // 그사이 바뀐 값을 덮지 않는 것은 UPDATE의 판 조건이 지킨다
    const now = parsePoint(await openText(ring, place, point))
    change.point_enc = await sealText(
      key,
      place,
      pointText({
        period: period ?? now.period,
        height: height === undefined ? now.height : height,
      }),
    )
  }
  return change
}

export async function editScene(
  env: GraphEnv,
  userId: string,
  edit: SceneEdit,
  now: number,
  careWords?: readonly CareWord[], // 시험에서만 넣는다. 빼면 진짜 목록
): Promise<
  | { version: number; help_line?: string }
  | { error: 'not_found' | 'stale' }
  | { error: 'line_required'; field: TextField }
> {
  const { sceneId, version, fields } = edit
  const key = await sealKeyFor(env, env.DB) // 못 잠그면 아무것도 쓰지 않는다(BR-517)
  const ring = await loadKeyring(env)
  const sentTexts = TEXT_FIELDS.flatMap((f) => fields[f] ?? [])
  const saved = {
    version: version + 1,
    // 저장은 그대로 하고 두 줄만 덧붙인다. 찾았다는 사실은 남기지 않는다(DC-45)
    ...(careOf(sentTexts, careWords) && { help_line: HELP_LINES.join('\n') }),
  }

  const row = await loadForEdit(env.DB, userId, sceneId)
  if (!row) return { error: 'not_found' }
  const field = TEXT_FIELDS.find((f) => fields[f] !== undefined)
  if (field && !row.has_line) return { error: 'line_required', field }

  // 보낸 값이 지금 값과 같아도 판이 다르면 새 판을 알려 주지 않는다. 같은 요청이 다시 온 것인지
  // 다른 창이 고친 것인지 구별할 수 없고, 새 판을 받은 옛 화면은 그사이 고친 글을 덮어쓴다(큰일 2).
  // UPDATE도 판을 보지만 여기서도 본다 — 읽은 점이 그 판의 것이어야 보내지 않은 높이를 옮길 수 있다
  if (row.version !== version) return { error: 'stale' }
  const change = await sealChange(key, ring, userId, edit, row.point_enc)
  const done = await updateScene(env.DB, { userId, sceneId, version, now }, change)
  return done ? saved : { error: 'stale' }
}

// 열쇠를 쓰지 않는다 — 글이 안 풀리는 장면도 학생이 지울 수 있어야 한다
export async function removeScene(env: GraphEnv, userId: string, sceneId: string) {
  const points = await deleteScene(env.DB, userId, sceneId)
  return points === null ? null : { points }
}

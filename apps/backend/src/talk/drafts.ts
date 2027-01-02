// 칸 초안 옮기기(API-16)·빼기(API-17) — 스펙 40. 글자를 받는 인자가 없다(D-007, I8).
import { catalog, type Catalog } from '../catalog/catalog'
import { cutoffFor } from '../cleanup/expiry'
import { sealKeyFor } from '../crypto/canary'
import { loadKeyring } from '../crypto/keyring'
import { openText, sealText } from '../crypto/textCrypto'
import {
  loadQuote,
  moveDraft,
  removeDrafts,
  talkQuestionVersion,
  type NewLine,
} from './drafts.repo'
import { withoutQuote } from './resumeLine'

type TalkEnv = Pick<Env, 'DB' | 'TEXT_KEY_V1'>
type Owner = Parameters<typeof moveDraft>[1]

export type MoveResult = { talk_version?: number } | { error: 'not_found' | 'unknown_slot' }
export type RemoveResult = { drafts_left: number; talk_version?: number } | { error: 'not_found' }

const versionOf = (version: number | null) => (version === null ? {} : { talk_version: version })

export async function moveToSlot(
  env: TalkEnv,
  userId: string,
  code: string | undefined,
  { draftId, slot }: { draftId: string; slot: string },
  now: number,
  cat: Catalog = catalog,
): Promise<MoveResult> {
  const latest = code ? cat.getQuestion(code) : null
  if (!latest) return { error: 'not_found' }
  const owner: Owner = { userId, code: latest.code, cutoff: cutoffFor(now) }
  const started = await talkQuestionVersion(env.DB, owner)
  const q = started === null ? latest : cat.getQuestion(latest.code, started)
  if (!q) throw new Error('question version missing')
  if (!q.slots.some((s) => s.key === slot)) return { error: 'unknown_slot' }

  const { found, talkVersion } = await moveDraft(env.DB, owner, draftId, slot)
  return found ? versionOf(talkVersion) : { error: 'not_found' }
}

export async function removeFromSlots(
  env: TalkEnv,
  userId: string,
  code: string | undefined,
  draftIds: readonly string[],
  now: number,
  cat: Catalog = catalog,
): Promise<RemoveResult> {
  const q = code ? cat.getQuestion(code) : null
  if (!q) return { error: 'not_found' }
  const owner: Owner = { userId, code: q.code, cutoff: cutoffFor(now) }
  const ids = [...new Set(draftIds)]
  const line = await lineWithoutQuote(env, owner, ids)
  const { removed, left, talkVersion } = await removeDrafts(env.DB, owner, ids, line)
  return removed ? { drafts_left: left, ...versionOf(talkVersion) } : { error: 'not_found' }
}

// 쉬는 대화의 첫마디가 고른 초안을 인용하고 있으면, 인용을 뗀 글을 같은 자리로 다시 잠근다.
// 어느 초안을 인용했는지는 저장돼 있지 않다 → 글을 풀어 비교한다
async function lineWithoutQuote(
  env: TalkEnv,
  owner: Owner,
  ids: readonly string[],
): Promise<NewLine | null> {
  const { drafts, line } = await loadQuote(env.DB, owner, ids)
  if (!line) return null
  const ring = await loadKeyring(env)
  const place = {
    owner: owner.userId,
    table: 'talk_messages',
    rowId: line.id,
    column: 'body_enc',
  } as const
  const [text, ...removed] = await Promise.all([
    openText(ring, place, line.body_enc),
    ...drafts.map((d) =>
      openText(ring, { ...place, table: 'slot_drafts', rowId: d.id }, d.body_enc),
    ),
  ])
  const rest = removed.map((r) => withoutQuote(text, r)).find((r) => r !== null)
  if (rest === undefined) return null
  return { id: line.id, body: await sealText(await sealKeyFor(env, env.DB), place, rest) }
}

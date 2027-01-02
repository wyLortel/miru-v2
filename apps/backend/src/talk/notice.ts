// 답 자리를 채우는 안내 줄(늦음·멈춤·한도)을 읽는 규칙(순수, 스펙 32).
// 보내기(POST)와 다시 그리기(GET)가 같은 규칙을 써야 화면에 보인 안내와 저장되는 안내가 같다.
import { LIMITED, STOPPED } from '../guard/phrases'
import type { MessageRow, TalkRow } from './talk.repo'

export const GIVE_UP_MS = 10_000 // 이보다 오래 답이 없으면 그 시도는 죽은 것으로 본다(DC-30)

export const isNotice = (m: MessageRow | undefined) => m?.turn_kind === 'delay'

// 안내 줄은 셋 다 turn_kind가 delay라 글로 가른다. 글은 코드만 쓴다
export const noticeStatus = (text: string) =>
  text.startsWith(STOPPED) ? 'stopped' : text.startsWith(LIMITED) ? 'limit' : 'delay'

// 이 학생 말의 답 자리
export const seatOf = (messages: readonly MessageRow[], mine: MessageRow) =>
  messages.find((m) => m.reply_to === mine.id)

// 이번 시도 바로 앞의 안내 줄: 다시 보낸 것이면 그 답 자리, 새 말이면 바로 앞 교수님 말
export function noticeBefore(messages: readonly MessageRow[], mine: MessageRow) {
  const last =
    seatOf(messages, mine) ??
    messages.filter((m) => m.role === 'ai' && m.position < mine.position).at(-1)
  return isNotice(last) ? last : undefined
}

// 연달아 두 번째 실패면 멈춘다(D-075). 한도는 고장이 아니라서 실패로 치지 않는다
export const failedPath = (before: string | null) =>
  before !== null && noticeStatus(before) !== 'limit' ? 'stopped' : 'delay'

// 답을 10초 넘게 기다린 학생 말. since는 그 시도를 시작한 때 —
// 다시 보내면 안내 줄의 시각에 적힌다(스펙 32 정한 것 4)
export function lateOf(talk: TalkRow, messages: readonly MessageRow[], now: number) {
  const mine = messages.find((m) => m.id === talk.pending_reply_to)
  if (!mine) return null
  const since = (seatOf(messages, mine) ?? mine).created_at
  return now - since < GIVE_UP_MS ? null : { mine, since }
}

// [다시 보내기]를 보일 학생 말. 다시 보낸 답을 기다리는 중이어도 보인다 — 그때 누르면 202로 이어 기다린다.
// AI를 두 번 부르지 않게 막는 것은 startRetry의 SQL이다
export function retryableOf(messages: readonly MessageRow[]) {
  const last = messages.at(-1)
  if (!last || !isNotice(last)) return null
  const mine = messages.find((m) => m.id === last.reply_to)
  return mine && mine.excluded_reason === null ? mine : null
}

// 점 하나의 값(시기·높이). DB에는 이 JSON을 통째로 잠근 point_enc만 있다(DC-47) —
// DB CHECK가 높이를 볼 수 없으므로 들어가고 나오는 문을 여기 하나로 둔다(BR-715).
import { isPeriodCode, type PeriodCode } from './periods.v1'

export type Level = 1 | 2 | 3 | 4 | 5
export type Point = { period: PeriodCode; height: Level | null }

// null은 "아직 모르겠어요"다. 낮음으로 바꾸면 학생이 고르지 않은 감정이 그래프에 생긴다(BR-320)
export const isLevel = (v: unknown): v is Level | null =>
  v === null || v === 1 || v === 2 || v === 3 || v === 4 || v === 5

// 오류 메시지에 받은 값을 넣지 않는다(I1)
export function toLevel(v: unknown): Level | null {
  if (isLevel(v)) return v
  throw new RangeError('level out of range')
}

export function pointText(p: Point): string {
  return JSON.stringify({ p: p.period, h: p.height })
}

export function parsePoint(text: string): Point {
  let raw: { p?: unknown; h?: unknown } | null
  try {
    raw = JSON.parse(text)
  } catch {
    // JSON.parse의 오류 메시지에는 푼 글이 들어간다 → 버린다
    raw = null
  }
  if (!raw || !isPeriodCode(raw.p)) throw new RangeError('point shape')
  return { period: raw.p, height: toLevel(raw.h) }
}

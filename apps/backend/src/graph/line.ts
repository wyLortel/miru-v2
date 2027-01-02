// 점의 순서와 선 — 순수 함수. 선을 저장하면 점을 끼워 넣을 때 어긋난다(BR-808).
import type { Level } from './point'
import { periodIndex, type PeriodCode } from './periods.v1'

export type PlacedPoint = {
  sceneId: string
  period: PeriodCode
  height: Level | null
  createdAt: number
}
export type Segment = { from: string; to: string; dir: 'up' | 'same' | 'down' }

// 시각까지 같으면 번호로 고정한다 — 읽을 때마다 선 모양이 바뀌지 않게
export function sortPoints<P extends PlacedPoint>(points: readonly P[]): P[] {
  return [...points].sort(
    (a, b) =>
      periodIndex(a.period) - periodIndex(b.period) ||
      a.createdAt - b.createdAt ||
      (a.sceneId < b.sceneId ? -1 : 1),
  )
}

// 높이를 고르지 않은 점은 건너뛴다 — 0이나 낮음으로 보면 없던 하락이 생긴다(BR-320)
export function segmentsOf(sorted: readonly PlacedPoint[]): Segment[] {
  const drawn = sorted.flatMap((p) => (p.height === null ? [] : [{ id: p.sceneId, h: p.height }]))
  return drawn.slice(1).map((to, i) => {
    const from = drawn[i]
    return { from: from.id, to: to.id, dir: to.h > from.h ? 'up' : to.h < from.h ? 'down' : 'same' }
  })
}

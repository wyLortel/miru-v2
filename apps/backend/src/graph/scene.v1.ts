// 숨은 문항 graph_scene의 칸(DC-46, D-054). 질문 리스트에 나오지 않도록 문항 파일 밖에 둔다.
// 칸 키는 slot_drafts에 남으므로 바꾸지 않는다.
import type { Level } from './point'

export const SCENE_QUESTION = 'graph_scene'
export const SCENE_VERSION = 1

// "무슨 일"은 떠올리기 턴의 열린 칸이다(D-071). 글은 칸 초안이 아니라 장면 한 줄(line_enc)에 담긴다
export const RECALL_SLOT = 'what'
export const SCENE_SLOTS = ['feeling', 'why_felt', 'support'] as const
export type SceneSlotKey = (typeof SCENE_SLOTS)[number]

// 낮은 때에 "무엇이 힘이 됐나"를 물으면 없던 극복담을 지어내게 된다 → 높이로 이름을 고른다(BR-418)
export function slotLabel(key: SceneSlotKey, height: Level | null): string {
  if (key === 'feeling') return '그때 기분'
  if (key === 'why_felt') return '왜 그렇게 느꼈나'
  if (height === null) return '무엇이 힘이 됐나 · 어떻게 지나왔나'
  return height <= 2 ? '어떻게 지나왔나' : '무엇이 힘이 됐나'
}

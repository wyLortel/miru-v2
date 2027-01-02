// 글을 칸별로 보일 때의 칸 목록(순수). 정리 확인(스펙 41)과 내 답변(스펙 44)이 함께 쓴다.
import type { Catalog } from './catalog'
import type { Question, SlotRole } from './types'

// 그 판의 칸 + 그 판에 없는 칸 키의 글이 있으면 맨 뒤에 그 글의 판의 이름으로(모듈7 5-4).
// 빼고 보이면 학생에게는 글이 사라진 것이다. role이 null이면 이 판에 없는 칸이다
export function shownSlots(
  cat: Catalog,
  q: Question,
  rows: readonly { slot_key: string; question_version: number }[],
): { key: string; label: string; role: SlotRole | null }[] {
  const shown = new Map<string, { label: string; role: SlotRole | null }>(
    q.slots.map((s) => [s.key, { label: s.label, role: s.role }]),
  )
  for (const row of rows) {
    if (shown.has(row.slot_key)) continue
    const old = cat
      .getQuestion(q.code, row.question_version)
      ?.slots.find((s) => s.key === row.slot_key)
    shown.set(row.slot_key, { label: old?.label ?? '예전 칸', role: null })
  }
  return [...shown].map(([key, slot]) => ({ key, ...slot }))
}

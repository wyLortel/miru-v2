// 이어 하기 첫마디(DC-29) — 순수 함수. AI에게 맡기면 요약이 되고, 요약에는 학생이 안 한 말이 섞인다(큰일 3).
// 그래서 칸 이름과 학생 원문만 쓰고, 원문은 한 글자도 바꾸거나 자르지 않는다.
export interface ResumeDraft {
  slotKey: string
  text: string
  createdAt: number
  excluded: boolean // 학생이 넘기거나 뺀 말(excluded_reason)
}

const MAX_QUOTE = 60 // 코드 포인트(DC-29). 넘으면 칸 이름만

// drafts는 칸 순서 → 담긴 순서. 쓸 초안이 없으면 null
export function resumeLine(
  drafts: readonly ResumeDraft[],
  slots: readonly { key: string; label: string }[],
): string | null {
  const usable = drafts.filter((d) => !d.excluded)
  const labels = slots.filter((s) => usable.some((d) => d.slotKey === s.key)).map((s) => s.label)
  if (labels.length === 0) return null
  const last = usable.reduce((a, b) => (b.createdAt >= a.createdAt ? b : a))
  const where = `지난번에는 ${labels.join(', ')}까지 이야기했어요.`
  return [...last.text].length > MAX_QUOTE ? where : `${where} 마지막에 '${last.text}'라고 했어요.`
}

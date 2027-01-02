// 이어 하기 첫마디(DC-29) — 순수 함수. AI에게 맡기면 요약이 되고, 요약에는 학생이 안 한 말이 섞인다(큰일 3).
// 그래서 칸 이름과 학생 원문만 쓰고, 원문은 한 글자도 바꾸거나 자르지 않는다.
import type { CareWord } from '../turnPolicy/careWords'
import { careOf } from '../turnPolicy/prefilter'

export interface ResumeDraft {
  slotKey: string
  text: string
  excluded: boolean // 학생이 넘기거나 뺀 말(excluded_reason)
}

const MAX_QUOTE = 60 // 코드 포인트(DC-29). 넘으면 칸 이름만

// drafts는 담긴 순서(칸 순서가 아니다). 쓸 초안이 없으면 null
export function resumeLine(
  drafts: readonly ResumeDraft[],
  slots: readonly { key: string; label: string }[],
  careWords?: readonly CareWord[], // 시험에서만 넣는다. 빼면 진짜 목록
): string | null {
  const usable = drafts.filter((d) => !d.excluded)
  const labels = slots.filter((s) => usable.some((d) => d.slotKey === s.key)).map((s) => s.label)
  if (labels.length === 0) return null
  const last = usable[usable.length - 1]
  const where = `지난번에는 ${labels.join(', ')}까지 이야기했어요.`
  // 힘든 말을 며칠 뒤 돌아온 첫 줄에서 다시 읽게 하지 않는다(BR-312, 2027-01-02 우영).
  // 그런 말은 칸에 안 담기지만(AC-22.9), 낱말 목록이 늘기 전에 담긴 초안이 남아 있을 수 있다
  const quotable = [...last.text].length <= MAX_QUOTE && !careOf([last.text], careWords)
  return quotable ? where + quoteOf(last) : where
}

// 화면(client lib/talk.ts)이 이 모양으로 내 글을 찾아 가린다
const quoteOf = (last: { text: string }) => ` 마지막에 '${last.text}'라고 했어요.`

// 학생이 뺀 문장이 첫마디에 남지 않게 인용만 뗀다(스펙 40). 그 문장을 인용한 첫마디가 아니면 null
export function withoutQuote(line: string, removed: string): string | null {
  const quote = quoteOf({ text: removed })
  return line.endsWith(quote) ? line.slice(0, -quote.length) : null
}

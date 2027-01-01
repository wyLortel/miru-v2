// 진행 상태 계산 — 순수 함수(DB·시계를 모른다). 상태는 저장하지 않고 있는 글에서만 나온다(I13, BR-802·803).
import { canStartNew } from '../catalog/catalog'
import type { Question } from '../catalog/types'
import { expiresAt } from '../cleanup/expiry'

export type QuestionState = '미작성' | '작성 중' | '작성 완료'
export type CardState = '시작 전' | '이야기 중' | '저장됨' | '클리어' | '클리어·고쳐 씀'

// 한 문항의 재료: 수와 시각뿐, 학생 글은 없다(BR-109)
export interface Facts {
  drafts: number
  sentences: number
  slotsWithText: ReadonlySet<string>
  completedAt: number | null
  lastEditAfterComplete: boolean
  // lastStudentAt: 마지막 학생 말, 한마디도 없으면 대화를 연 때
  restingTalk: { kind: 'explore' | 'probe'; lastStudentAt: number } | null
  lastTextAt: number | null
}

export const NO_FACTS: Facts = {
  drafts: 0,
  sentences: 0,
  slotsWithText: new Set(),
  completedAt: null,
  lastEditAfterComplete: false,
  restingTalk: null,
  lastTextAt: null,
}

// 카드 상태(D-046-5): 위에서 먼저 맞는 것 하나. 쉬는 대화는 상태를 바꾸지 않고 꼬리표만 켠다 —
// 클리어한 카드가 내려가면 학생은 "내 글이 사라졌나?"로 읽는다.
// 완료 시각만 있고 문장이 0개면 완료로 보지 않는다(BR-804).
export function cardState(f: Facts): { state: CardState; resting: boolean } {
  const resting = f.restingTalk !== null
  if (f.sentences > 0) {
    if (f.completedAt === null) return { state: '저장됨', resting }
    return { state: f.lastEditAfterComplete ? '클리어·고쳐 씀' : '클리어', resting }
  }
  return { state: f.drafts > 0 || resting ? '이야기 중' : '시작 전', resting }
}

// 작성 상태(BR-801)는 카드 상태를 묶은 이름이다. 조건을 두 번 적으면 둘이 어긋날 수 있다(BR-803).
const QUESTION_STATE: Record<CardState, QuestionState> = {
  '시작 전': '미작성',
  '이야기 중': '작성 중',
  저장됨: '작성 중',
  클리어: '작성 완료',
  '클리어·고쳐 씀': '작성 완료',
}

export function questionState(f: Facts): QuestionState {
  return QUESTION_STATE[cardState(f).state]
}

// 은퇴 문항을 목록에 남길지(BR-417): 내 글이나 쉬는 대화가 하나라도 있나
export function hasMine(f: Facts): boolean {
  return cardState(f).state !== '시작 전'
}

// 말이 있는 칸 수. 지금 파일에 없는 칸은 세지 않는다(전체 칸 수를 넘지 않게)
export function filledSlots(q: Question, f: Facts): number {
  return q.slots.filter((s) => f.slotsWithText.has(s.key)).length
}

// [이어서 하기](D-064): 먼저 지워질 대화부터 알려야 학생이 이야기를 잃지 않는다.
// 쉬는 대화가 없으면 하다 만 문항 중 가장 최근, 그것도 없으면 가장 최근 문항(우영 결정 2027-01-01) —
// 끝낸 답변의 글자 하나를 고쳤다고 하다 만 문항이 안내에서 밀리지 않게.
// questions는 문항 파일 순이라 같으면 앞 문항이 남는다.
export function pickResume(
  questions: readonly Question[],
  facts: ReadonlyMap<string, Facts>,
): string | null {
  let resting: { code: string; at: number } | null = null
  let unfinished: { code: string; at: number } | null = null
  let finished: { code: string; at: number } | null = null
  for (const q of questions) {
    const f = facts.get(q.code)
    if (!f) continue
    if (f.restingTalk) {
      const at = expiresAt(f.restingTalk.lastStudentAt)
      if (!resting || at < resting.at) resting = { code: q.code, at }
    }
    // 은퇴 문항은 새 대화를 못 연다(BR-417). 남은 글은 목록의 지난 문항에서 연다(스펙 14 정한 것 6)
    if (f.lastTextAt === null || !canStartNew(q)) continue
    const here = { code: q.code, at: f.lastTextAt }
    if (questionState(f) === '작성 완료') {
      if (!finished || here.at > finished.at) finished = here
    } else if (!unfinished || here.at > unfinished.at) unfinished = here
  }
  return (resting ?? unfinished ?? finished)?.code ?? null
}

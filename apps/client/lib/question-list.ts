// SC-04 질문 리스트 규칙 — docs/spec/18-question-list-screen.md. 상태·기한 계산은 서버(스펙 14)가 하고 여기서는 보이는 말로만 바꾼다.

export type Area = 'A' | 'B' | 'C' | 'D'
export type AreaTab = Area | 'all'
export type CardState = '시작 전' | '이야기 중' | '저장됨' | '클리어' | '클리어·고쳐 씀'
export type Status = '미작성' | '작성 중' | '작성 완료'

// API-07 응답 그대로(학생 글 0자, BR-109)
export type QuestionItem = {
  code: string
  title: string
  area: Area
  core: boolean
  road_order: number | null
  course: boolean
  slots: string[]
  retired_mine: boolean
  card_state: CardState
  filled: number
  total: number
  drafts_left: number
  resting: boolean
  expires_at?: string
}
export type QuestionList = { questions: QuestionItem[]; resume_code: string | null }

export const AREAS: readonly Area[] = ['A', 'B', 'C', 'D']
export const AREA_NAME: Record<Area, string> = {
  A: '지원동기',
  B: '전문성',
  C: '강점',
  D: '커리어',
}
export const STATUSES: readonly Status[] = ['미작성', '작성 중', '작성 완료']

const STATUS: Record<CardState, Status> = {
  '시작 전': '미작성',
  '이야기 중': '작성 중',
  저장됨: '작성 중',
  클리어: '작성 완료',
  '클리어·고쳐 씀': '작성 완료',
}
export const statusOf = (q: QuestionItem) => STATUS[q.card_state]

// resume_code로 판단하지 않는다: 은퇴 문항에만 글이 있으면 null이지만 처음 온 학생이 아니다(스펙 14 정한 것 6)
export const isFirstVisit = ({ questions }: QuestionList) =>
  questions.every((q) => q.card_state === '시작 전')

// DC-28·스펙 13 AC-13.8의 세 문항. API-07에 표시가 없어 화면이 코드를 안다
const STARTERS = ['why_japan', 'why_engineer', 'learning_struggle']
export const startersOf = (questions: readonly QuestionItem[]) =>
  STARTERS.flatMap((code) => questions.find((q) => q.code === code) ?? [])

const KST_MS = 9 * 60 * 60 * 1000
const WEEKDAYS = '일월화수목금토'
// 30일 0시에 지워지는 대화를 학생은 "29일 밤 12시"로 읽는다(D-048) → 바로 앞 순간의 한국 날짜.
// UTC로 밀어 읽어 학생 컴퓨터의 시간대에 흔들리지 않게
export function deadlineDay(expiresAt: string) {
  const d = new Date(Date.parse(expiresAt) + KST_MS - 1)
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${WEEKDAYS[d.getUTCDay()]})`
}

export const resumeOf = ({ questions, resume_code }: QuestionList) =>
  questions.find((q) => q.code === resume_code) ?? null

// ISO 시각은 글자 순서가 시간 순서다
export const otherResting = ({ questions, resume_code }: QuestionList) =>
  questions
    .filter((q) => q.resting && q.code !== resume_code)
    .sort((a, b) => (a.expires_at ?? '').localeCompare(b.expires_at ?? ''))

export function defaultArea(data: QuestionList): AreaTab {
  if (isFirstVisit(data)) return 'A'
  return resumeOf(data)?.area ?? 'all'
}

const inArea = (questions: readonly QuestionItem[], area: AreaTab) =>
  questions.filter((q) => area === 'all' || q.area === area)

export function countByArea(questions: readonly QuestionItem[]): Record<AreaTab, number> {
  const count = (area: AreaTab) => inArea(questions, area).length
  return { all: count('all'), A: count('A'), B: count('B'), C: count('C'), D: count('D') }
}

export function countByStatus(
  questions: readonly QuestionItem[],
  area: AreaTab,
): Record<Status, number> {
  const c: Record<Status, number> = { 미작성: 0, '작성 중': 0, '작성 완료': 0 }
  for (const q of inArea(questions, area)) c[statusOf(q)]++
  return c
}

export type Group = { key: Area | 'retired'; items: QuestionItem[] }

export function groupsOf(
  questions: readonly QuestionItem[],
  area: AreaTab,
  status: Status | null,
): Group[] {
  const shown = inArea(questions, area).filter((q) => status === null || statusOf(q) === status)
  return [
    ...AREAS.map((a) => ({ key: a, items: shown.filter((q) => q.area === a && !q.retired_mine) })),
    // 은퇴 문항은 새로 이야기할 수 없다 → 섞지 않고 맨 끝에(BR-417)
    { key: 'retired' as const, items: shown.filter((q) => q.retired_mine) },
  ].filter((g) => g.items.length > 0)
}

export async function fetchQuestionList(
  signal: AbortSignal,
  // 세션이 먼저 끝났을 수 있다 → 가드가 다시 확인해 SC-02로 보낸다
  recheck: () => void,
  fetcher: typeof fetch = fetch,
): Promise<QuestionList> {
  const res = await fetcher('/api/v2/questions', { cache: 'no-store', signal })
  if (res.status === 401) recheck()
  if (!res.ok) throw new Error(`questions ${res.status}`)
  return (await res.json()) as QuestionList
}

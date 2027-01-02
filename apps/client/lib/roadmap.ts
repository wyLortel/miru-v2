// SC-05 로드맵의 규칙 — docs/spec/19-roadmap.md. 상태 계산은 서버(API-07, 스펙 14)가 하고, 여기서는 보여 줄 말과 차례만 정한다.
// React와 떼어 두어 브라우저 없이 시험한다. 학생 글은 API에도 여기에도 없다(BR-109).

export type CardState = '시작 전' | '이야기 중' | '저장됨' | '클리어' | '클리어·고쳐 씀'
export type Area = 'A' | 'B' | 'C' | 'D'

// API-07 한 줄 중 이 화면이 쓰는 칸
export type QuestionRow = {
  code: string
  title: string
  area: Area
  core: boolean
  road_order: number | null
  card_state: CardState
  filled: number
  total: number
  drafts_left: number
  resting: boolean
  expires_at?: string
}
export type QuestionList = { questions: QuestionRow[]; resume_code: string | null }

export const TOTAL_QUESTIONS = 36 // D-055-3. 못 불러온 화면에도 보이는 글이라 숫자를 둔다(문항 파일과 같은지 시험이 본다)

export const AREAS: Record<Area, { name: string; jp: string }> = {
  A: { name: '지원동기', jp: '志望動機' },
  B: { name: '전문성', jp: '専門性' },
  C: { name: '강점', jp: '強み' },
  D: { name: '커리어', jp: 'キャリア' },
}

// 정차역 이름: 과거형과 미래형(스펙 13 AC-13.5의 짧은 말)
const PAST = ['장면', '한 일', '이유', '의미'] as const
const FUTURE = ['장면', '지금', '기준', '앞으로'] as const

// 카드에 쓰는 짧은 이름과 소재 힌트(시안 sc05.html). 추천 길 순서
export const ROAD: Record<string, { short: string; hint: string; stops: readonly string[] }> = {
  why_japan: { short: '왜 일본', hint: '일본어를 공부해 온 이야기면 충분해요', stops: PAST },
  why_engineer: {
    short: '왜 엔지니어',
    hint: '수업이나 일상에서 처음 코드를 만난 장면이면 돼요',
    stops: PAST,
  },
  engineer_vision: {
    short: '어떤 엔지니어',
    hint: '아직 막연해도 괜찮아요. 장면 하나에서 시작해요',
    stops: FUTURE,
  },
  job_hunting_axis: {
    short: '취업 축',
    hint: '①~③에서 나온 이유를 묶어 보는 자리예요',
    stops: FUTURE,
  },
  learning_struggle: { short: '막혔던 때', hint: '수업 과제 에러 하나면 돼요', stops: PAST },
  choice_in_assignment: {
    short: '직접 고른 방법',
    hint: '⑤와 같은 과제 이야기를 이어 가도 돼요',
    stops: PAST,
  },
  gakuchika: { short: 'ガクチカ', hint: '개발이 아닌 일도 괜찮아요', stops: PAST },
  strength: { short: '나의 강점', hint: '앞에서 모인 말을 묶는 자리예요', stops: PAST },
}

export const roadMark = (n: number | null) => (n ? ('①②③④⑤⑥⑦⑧'[n - 1] ?? '') : '')
export const shortName = (q: QuestionRow) => ROAD[q.code]?.short ?? q.title
// 핵심은 길 번호, 그 밖은 영역 글자를 앞에 붙인다(시안 tagOf)
export const taggedTitle = (q: QuestionRow) => `${roadMark(q.road_order) || q.area} ${q.title}`

export function coreCards(rows: readonly QuestionRow[]) {
  return rows
    .filter((q) => q.core && q.road_order !== null)
    .sort((a, b) => a.road_order! - b.road_order!)
}

export const isCleared = (q: QuestionRow) =>
  q.card_state === '클리어' || q.card_state === '클리어·고쳐 씀'

// 상태 글자(AC-19.2). 쉬는 대화는 상태를 바꾸지 않고 누르는 말만 바꾼다(AC-19.3, D-046-5)
export function cardText(q: QuestionRow): { label: string; sub: string; go: string } {
  const n = `${q.filled}/${q.total}`
  const text = {
    '시작 전': { label: '시작 전', sub: `${n}칸`, go: '누르면 탑승' },
    '이야기 중': { label: `이야기 중 ${n}`, sub: '이어 탈 수 있어요', go: '이어 타기' },
    저장됨: { label: '저장됨', sub: `${n}칸 · 완료 전`, go: '작성 완료하러 가기' },
    클리어: { label: '클리어', sub: `${n}칸 · 작성 완료`, go: '다시 보기' },
    '클리어·고쳐 씀': { label: '클리어', sub: `${n}칸 · 고쳐 씀`, go: '다시 보기' },
  }[q.card_state]
  return q.resting ? { ...text, go: '이어 타기' } : text
}

// 첫 방문 = 모든 문항이 시작 전(스펙 14 정한 것 6 — resume_code: null만으로는 모른다)
export const isFirstVisit = (rows: readonly QuestionRow[]) =>
  rows.every((q) => q.card_state === '시작 전')

// 처음 골라 둘 카드(AC-19.4)
export function startCard(rows: readonly QuestionRow[], resumeCode: string | null): string | null {
  const cards = coreCards(rows)
  const pick =
    cards.find((q) => q.code === resumeCode) ??
    cards.find((q) => q.card_state === '시작 전') ??
    cards[0]
  return pick?.code ?? null
}

// 가장 먼저 지워질 것부터(AC-19.6, D-064)
export function restingTalks(rows: readonly QuestionRow[]) {
  return rows
    .filter((q) => q.resting && q.expires_at)
    .sort((a, b) => Date.parse(a.expires_at!) - Date.parse(b.expires_at!))
}

const DAY = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
  weekday: 'short',
})
// expires_at은 한국 0시다. "밤 12시"라고 말하므로 바로 앞 날짜를 쓴다 — 그 날짜를 그대로 쓰면 하루 늦게 읽힌다
export function deleteDay(expiresAt: string) {
  const parts = DAY.formatToParts(Date.parse(expiresAt) - 1)
  const of = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${parseInt(of('month'), 10)}월 ${of('day')}일(${of('weekday')})`
}

// 카드를 타면 갈 곳(AC-19.16, 시안 APP_GO). 주소는 여기서 만들지 않는다 — 문항 코드는 URL에 넣지 않는다(P1)
export function destinationOf(q: QuestionRow): 'talk' | 'answer' {
  return !q.resting && (q.card_state === '저장됨' || isCleared(q)) ? 'answer' : 'talk'
}

// 저장·클리어 순간(AC-19.14): 앞서 읽은 상태와 다를 때만. 클리어에서 내려온 저장됨은 "저장했어요"가 아니다
export function changesOf(
  before: readonly QuestionRow[] | undefined,
  after: readonly QuestionRow[],
) {
  if (!before) return []
  const was = new Map(before.map((q) => [q.code, q]))
  return coreCards(after).flatMap((q): { code: string; kind: 'saved' | 'cleared' }[] => {
    const old = was.get(q.code)
    if (!old || isCleared(old)) return []
    if (isCleared(q)) return [{ code: q.code, kind: 'cleared' }]
    if (q.card_state === '저장됨' && old.card_state !== '저장됨')
      return [{ code: q.code, kind: 'saved' }]
    return []
  })
}

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type Season = (typeof SEASONS)[number]
// 들어올 때마다 하나(D-033). 어디에도 저장하지 않는다(공용 PC)
export const pickSeason = (random: () => number = Math.random): Season =>
  SEASONS[Math.floor(random() * SEASONS.length)]

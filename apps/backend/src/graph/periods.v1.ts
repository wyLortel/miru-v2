// 그래프 시기 파일(D-055-10, 대학 4학년 없음 D-057-1). 배열 순서가 곧 점의 순서다(BR-808).
// code는 point_enc 안에 잠겨 저장된다 — 저장된 code가 여기 없으면 그 학생의 그래프 전체가 열리지 않는다.
// 그래서 더하기만 하고, 빼거나 이름을 바꾸지 않는다. label은 바꿔도 된다.
export type PeriodGroup = 'univ_now' | 'high' | 'before' | 'other'

export const PERIODS = [
  { code: 'elementary', label: '초등학교', group: 'before' },
  { code: 'middle', label: '중학교', group: 'before' },
  { code: 'high_1', label: '고1', group: 'high' },
  { code: 'high_2', label: '고2', group: 'high' },
  { code: 'high_3', label: '고3', group: 'high' },
  { code: 'univ_1_1', label: '대학 1-1', group: 'univ_now' },
  { code: 'univ_1_2', label: '대학 1-2', group: 'univ_now' },
  { code: 'univ_2_1', label: '대학 2-1', group: 'univ_now' },
  { code: 'univ_2_2', label: '대학 2-2', group: 'univ_now' },
  { code: 'univ_3_1', label: '대학 3-1', group: 'univ_now' },
  { code: 'univ_3_2', label: '대학 3-2', group: 'univ_now' },
  { code: 'service_leave', label: '군 복무·휴학', group: 'other' },
  { code: 'work', label: '일했던 때', group: 'other' },
  { code: 'now', label: '지금', group: 'univ_now' },
] as const satisfies readonly { code: string; label: string; group: PeriodGroup }[]

export type PeriodCode = (typeof PERIODS)[number]['code']
export const PERIOD_CODES = PERIODS.map((p) => p.code)

// 떠올리기 첫 물음(AI 0번). 일 하나를 적어 달라는 말보다 마음 쪽 단서가 떠올리기 쉽다(DC-46).
// 교수님 방식 파일이 생기면(#140) 거기서 읽는다 — 같은 글을 두 곳에 두면 한쪽만 고쳐진다
const RECALL_FIRST: Record<PeriodGroup, string> = {
  univ_now: '그 무렵 제일 기다려지던 시간은 언제였어요?',
  high: '그 무렵 자주 같이 있던 사람은 누구였어요?',
  before: '그때 자주 가던 곳 중에 떠오르는 데가 있어요?',
  other: '그 무렵 하루 중 마음이 좀 움직이던 때가 있었어요?',
}

const indexOf = new Map<string, number>(PERIODS.map((p, i) => [p.code, i]))

export const isPeriodCode = (v: unknown): v is PeriodCode => typeof v === 'string' && indexOf.has(v)
export const periodIndex = (code: PeriodCode): number => indexOf.get(code)!
export const recallFirst = (code: PeriodCode): string =>
  RECALL_FIRST[PERIODS[periodIndex(code)].group]

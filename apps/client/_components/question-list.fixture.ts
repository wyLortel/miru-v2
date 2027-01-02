import type { Area, CardState, QuestionItem, QuestionList } from '@/lib/question-list'

// SC-04 스토리용 합성 자료. 문항 이름은 문항 파일 v1(apps/backend/src/catalog)을 옮긴 것 — 학생 글 없음(BR-109).
// 시안 sc04.html의 예시 진행(P·RESTS)과 같은 상태로 두어 캡처를 나란히 볼 수 있게 한다.
const ROWS: readonly [
  code: string,
  area: Area,
  title: string,
  road: number | null,
  course: 0 | 1,
][] = [
  ['why_japan', 'A', '왜 일본에서 일하고 싶나요?', 1, 0],
  ['why_engineer', 'A', '왜 엔지니어가 되고 싶나요?', 2, 1],
  ['job_hunting_axis', 'A', '회사를 고를 때 나의 기준은 무엇인가요?', 4, 0],
  ['why_it_industry', 'A', '여러 업계 중 왜 IT 업계인가요?', null, 0],
  ['why_japanese_language', 'A', '일본어 공부는 어떻게 시작했나요?', null, 1],
  ['japanese_work_worry', 'A', '일본어로 일할 때 가장 걱정되는 장면은?', null, 0],
  ['why_japanese_company', 'A', '왜 일본 회사인가요? (나라가 아니라 일하는 방식)', null, 0],
  ['cross_culture', 'A', '다른 나라·문화에서 겪은 일을 일에서 어떻게 쓸 수 있을까요?', null, 0],
  ['learning_struggle', 'B', '프로그래밍을 공부하다 가장 막혔던 때는 언제였나요?', 5, 1],
  [
    'choice_in_assignment',
    'B',
    '과제나 공부에서 내가 직접 고른 방법이 있나요? 왜 그걸 골랐나요?',
    6,
    1,
  ],
  ['how_you_solve_unknowns', 'B', '모르는 게 생기면 보통 어떻게 해결하나요?', null, 1],
  ['study_history', 'B', '학교에서 어떤 공부를 해 왔나요?', null, 1],
  ['own_work_intro', 'B', '지금까지 만든 것(과제 포함)을 하나 소개해 주세요', null, 1],
  ['why_built_it', 'B', '그걸 왜 만들려고 했나요?', null, 0],
  [
    'tech_choice_reason',
    'B',
    '언어·라이브러리를 직접 골라 본 적이 있나요? 왜 그걸 골랐나요?',
    null,
    0,
  ],
  ['hardest_technical_point', 'B', '만들면서 기술적으로 가장 힘들었던 점은?', null, 0],
  ['bug_handling', 'B', '버그를 잡을 때 내가 신경 쓰는 것은?', null, 1],
  ['team_tools_experience', 'B', '팀에서 Git이나 코드 리뷰를 써 본 경험은?', null, 0],
  ['team_project', 'B', '팀으로 무언가를 해낸 경험은?', null, 0],
  ['team_disagreement', 'B', '팀에서 의견이 갈렸을 때 어떻게 했나요?', null, 0],
  ['research_method_reason', 'B', '연구나 졸업작품에서 그 방법을 고른 이유는?', null, 0],
  ['tech_interest_recent', 'B', '요즘 관심 있는 IT 뉴스나 기술이 있나요?', null, 1],
  ['changed_view', 'B', '공부하며 생각이 바뀐 때가 있었나요?', null, 1],
  ['gakuchika', 'C', '학생 때 가장 힘을 쏟은 일은 무엇인가요?', 7, 1],
  ['strength', 'C', '나의 강점은 무엇이고, 그게 드러난 경험은?', 8, 0],
  ['strengths_weaknesses', 'C', '나의 장점과 단점은?', null, 0],
  ['failure_overcome', 'C', '실패했거나 어려움을 넘긴 경험은?', null, 1],
  [
    'why_you_can_do_it',
    'C',
    '아직 경험이 적어도 엔지니어로 해 나갈 수 있다고 보는 이유는?',
    null,
    0,
  ],
  ['weakness', 'C', '나의 약점은 무엇이고, 지금 어떻게 대처하고 있나요?', null, 0],
  ['proud_moment', 'C', '가장 뿌듯했던 일은 무엇인가요?', null, 1],
  ['self_intro', 'C', '30초로 나를 소개한다면?', null, 0],
  ['engineer_vision', 'D', '어떤 엔지니어가 되고 싶나요?', 3, 0],
  ['after_joining_wish', 'D', '입사하면 가장 먼저 해 보고 싶은 일은?', null, 0],
  ['career_5_10_years', 'D', '5년 뒤, 10년 뒤 나는 어떤 일을 하고 있을까요?', null, 0],
  ['years_in_japan', 'D', '일본에서 얼마나 일하고 싶나요?', null, 0],
  ['growth_at_company', 'D', '회사에서 어떻게 성장하고 싶나요?', null, 0],
]

type Mine = Partial<
  Pick<QuestionItem, 'filled' | 'drafts_left' | 'expires_at' | 'retired_mine'>
> & {
  card_state: CardState
}

export function makeList(
  mine: Partial<Record<string, Mine>> = {},
  resume: string | null = null,
): QuestionList {
  return {
    questions: ROWS.map(([code, area, title, road, course]) => ({
      code,
      title,
      area,
      core: road !== null,
      road_order: road,
      course: course === 1,
      slots: ['칸 1', '칸 2', '칸 3', '칸 4'],
      retired_mine: false,
      card_state: '시작 전',
      filled: 0,
      total: 4,
      drafts_left: 0,
      resting: mine[code]?.expires_at !== undefined,
      ...mine[code],
    })),
    resume_code: resume,
  }
}

const PROGRESS: Record<string, Mine> = {
  why_japan: { card_state: '클리어', filled: 4 },
  why_japanese_language: { card_state: '클리어·고쳐 씀', filled: 4 },
  why_engineer: { card_state: '저장됨', filled: 3, drafts_left: 4 },
  job_hunting_axis: { card_state: '저장됨', filled: 2, drafts_left: 1 },
  learning_struggle: { card_state: '이야기 중', filled: 2, drafts_left: 5 },
  how_you_solve_unknowns: { card_state: '이야기 중', filled: 1, drafts_left: 1 },
  engineer_vision: { card_state: '이야기 중', filled: 1, drafts_left: 1 },
}
const resting = (code: string, expires_at: string) => ({
  [code]: { ...PROGRESS[code]!, expires_at },
})

export const FIRST = makeList()
export const BACK = makeList(PROGRESS, 'learning_struggle')
export const RESTING = makeList(
  {
    ...PROGRESS,
    ...resting('learning_struggle', '2026-12-29T15:00:00.000Z'),
    ...resting('why_engineer', '2026-12-31T15:00:00.000Z'),
    ...resting('how_you_solve_unknowns', '2027-01-01T15:00:00.000Z'),
  },
  'learning_struggle',
)
export const RETIRED_ONLY = makeList({
  self_intro: { card_state: '저장됨', filled: 1, retired_mine: true },
})

// 문항 파일 v1 — 07 문항 목록 초안 2장 표(D-053 뒤, D-055-3 36문항)를 그대로 옮겼다. 순서 = 화면 순서.
// 첫 물음(`first`)은 07에 없어 시안 docs/design/app/questions.js의 `first`를 쓴다(스펙 13 정한 것 3).
// 한 번 배포한 판은 고치지 않는다 — 바꾸려면 questions.v2.ts를 새로 만들고, 코드·칸 키는 그대로 둔다(DC-19, BR-417).
// 상태: Claude 초안 → 우영 확인 → 교수님 확인 전(D-016).
import type { QuestionFile, SlotDefinition } from './types'

// 과거 경험형 기본 칸. 공통 물음은 원본 문장 그대로다:
// 04_AI설계/01 3절 "준비된 물음 예"(action·thought) + 03 9-1 `## 되묻는 방식` 사다리(역할마다 2개).
const PAST_SLOTS: readonly SlotDefinition[] = [
  {
    key: 'trigger',
    label: '계기',
    role: 'scene',
    prepared: ['그걸 처음 하게 된 건 어떤 일 때문이었어요?', '하면서 제일 막혔던 건 뭐였어요?'],
  },
  {
    key: 'action',
    label: '내가 한 일',
    role: 'action',
    prepared: ['그때 실제로 제일 먼저 한 일은 뭐였어요?', '혼자 했어요, 누가 도와줬어요?'],
  },
  {
    key: 'reason',
    label: '선택한 이유',
    role: 'thought',
    prepared: ['여러 방법 중에 그걸 고른 건 어떤 생각 때문이었어요?', '그때 다른 방법도 있었어요?'],
  },
  {
    key: 'meaning',
    label: '의미',
    role: 'meaning',
    prepared: ['해 보고 뭐가 달라졌어요?', '다시 그때로 가면 뭘 바꿀 것 같아요?'],
  },
]

// 미래·기준형 기본 칸(07 3장). "지금 돌아보면…"은 "앞으로" 칸에 맞지 않아(07 Q5) 공통 물음을 따로 둔다.
// 이 8문장은 Claude 초안이다(2027-01-01 우영: 유형별 공통).
const FUTURE_SLOTS: readonly SlotDefinition[] = [
  {
    key: 'future_scene',
    label: '그렇게 생각하게 된 장면',
    role: 'scene',
    prepared: [
      '그렇게 생각하게 된 장면이 하나 떠오르세요?',
      '그 생각이 처음 든 건 언제, 어디서였어요?',
    ],
  },
  {
    key: 'now_doing',
    label: '지금 하고 있는 것',
    role: 'action',
    prepared: [
      '그쪽으로 요즘 조금이라도 해 보고 있는 게 있어요?',
      '작은 것이라도 준비하고 있는 게 있어요?',
    ],
  },
  {
    key: 'criteria',
    label: '기준·이유',
    role: 'thought',
    prepared: [
      '그게 중요하게 느껴지는 건 어떤 생각 때문이에요?',
      '다른 것보다 그걸 먼저 보게 된 이유가 있어요?',
    ],
  },
  {
    key: 'ahead',
    label: '앞으로',
    role: 'meaning',
    prepared: [
      '앞으로 처음 해 보고 싶은 건 뭐예요?',
      '시간이 지나면 어떤 일을 할 수 있게 되고 싶어요?',
    ],
  },
]

// 칸 전용 물음(`prepared`) 중 "Claude 초안" 표시가 붙은 것은 원본에 없는 문장이다 — 공통 물음이 그 칸의 뜻과
// 어긋나는 곳(앞일을 묻는 넷째 칸, "방법"이 아닌 이유 칸)에만 둔다(리뷰 [1], 2027-01-01 우영).
export const questionsV1: QuestionFile = {
  version: 1,
  // 이름이 다르면 다른 칸이다 — 과거형과 미래형은 칸 키가 다르다(07 6장, 2027-01-01 우영)
  baseSlots: {
    single_experience: PAST_SLOTS,
    multiple_experiences: PAST_SLOTS,
    future_hope: FUTURE_SLOTS,
  },
  questions: [
    // ── A. 지원동기 (8) ──
    {
      code: 'why_japan',
      area: 'A',
      title: '왜 일본에서 일하고 싶나요?',
      road: 1,
      difficulty: 'easy',
      type: 'single_experience',
      labels: [
        '일본에 관심이 생긴 장면',
        '그 뒤 내가 해 본 것',
        '다른 나라가 아니라 일본인 이유',
        '일본에서 일하며 이루고 싶은 것',
      ],
      first: '일본에 처음 관심이 생긴 때가 언제였어요?',
      // trigger는 04_AI설계/01 3절 꺼내기 "준비된 물음 예"의 "왜 일본" 물음 그대로, reason·meaning은 Claude 초안
      prepared: {
        trigger: ['일본에 처음 관심이 생긴 장면이 있으세요?'],
        reason: [
          '다른 나라가 아니라 일본이 떠오른 건 어떤 생각 때문이었어요?',
          '일본에서만 해 볼 수 있을 것 같은 게 있어요?',
        ],
        meaning: [
          '일본에서 일하게 되면 꼭 해 보고 싶은 일이 있어요?',
          '일본에서 일하는 모습을 떠올리면 어떤 장면이 보여요?',
        ],
      },
      starter: true,
    },
    {
      code: 'why_engineer',
      area: 'A',
      title: '왜 엔지니어가 되고 싶나요?',
      road: 2,
      difficulty: 'normal',
      companyExperience: 'good',
      type: 'single_experience',
      labels: [
        '개발에 관심이 생긴 장면',
        '그 뒤 내가 해 본 것',
        '다른 일이 아니라 엔지니어인 이유',
        '엔지니어로 이어 가고 싶은 것',
      ],
      first: '처음 코드를 써 본 건 언제, 어디서였어요?',
      course: true,
      starter: true,
      // Claude 초안
      prepared: {
        meaning: [
          '엔지니어가 되면 이어서 해 보고 싶은 게 있어요?',
          '그때 느낀 걸 일에서 어떻게 이어 가고 싶어요?',
        ],
      },
    },
    {
      code: 'job_hunting_axis',
      area: 'A',
      title: '회사를 고를 때 나의 기준은 무엇인가요?',
      road: 4,
      difficulty: 'hard',
      type: 'future_hope',
      labels: [
        '그 기준이 생긴 장면',
        '그 기준으로 지금 고르고 있는 것',
        '그 기준이 나에게 중요한 이유',
        '회사에서 확인하고 싶은 것',
      ],
      first: '공고를 보면 제일 먼저 확인하는 게 뭐예요?',
      // Claude 초안
      prepared: {
        ahead: [
          '그 기준이 맞는지 회사에서 확인해 보고 싶은 게 있어요?',
          '회사를 알아볼 때 그 기준으로 보고 싶은 게 뭐예요?',
        ],
      },
    },
    {
      code: 'why_it_industry',
      area: 'A',
      title: '여러 업계 중 왜 IT 업계인가요?',
      difficulty: 'easy',
      companyExperience: 'good',
      type: 'single_experience',
      first: 'IT 말고 생각해 본 일이 있었어요?',
    },
    {
      code: 'why_japanese_language',
      area: 'A',
      title: '일본어 공부는 어떻게 시작했나요?',
      difficulty: 'easy',
      type: 'single_experience',
      labels: [
        '일본어를 시작한 장면',
        '공부하며 내가 한 일',
        '계속해 온 이유',
        '지금 돌아보는 의미',
      ],
      first: '일본어를 처음 배운 게 언제였어요?',
      course: true,
    },
    {
      code: 'japanese_work_worry',
      area: 'A',
      title: '일본어로 일할 때 가장 걱정되는 장면은?',
      difficulty: 'normal',
      type: 'single_experience',
      labels: ['일본어로 막혔던 장면', '그때 내가 한 일', '그렇게 한 이유', '앞으로 준비할 것'],
      first: '일본어로 말하다 막혔던 적이 있어요?',
      // Claude 초안
      prepared: {
        meaning: [
          '그 장면을 떠올리면 앞으로 준비해 보고 싶은 게 있어요?',
          '다음에 비슷한 일이 생기면 어떻게 해 보고 싶어요?',
        ],
      },
    },
    {
      code: 'why_japanese_company',
      area: 'A',
      title: '왜 일본 회사인가요? (나라가 아니라 일하는 방식)',
      difficulty: 'normal',
      type: 'single_experience',
      labels: [
        '일본 회사의 일하는 방식을 처음 느낀 장면',
        '그 뒤 알아보거나 해 본 것',
        '다른 나라 회사가 아니라 일본 회사인 이유',
        '그 방식 안에서 해 보고 싶은 일',
      ],
      first: '일본 회사에서 일하는 방식 중에 마음에 든 게 있었어요?',
      // Claude 초안
      prepared: {
        meaning: [
          '그런 방식의 회사라면 해 보고 싶은 일이 있어요?',
          '그 방식 안에서 내가 맡고 싶은 일은 어떤 거예요?',
        ],
      },
    },
    {
      code: 'cross_culture',
      area: 'A',
      title: '다른 나라·문화에서 겪은 일을 일에서 어떻게 쓸 수 있을까요?',
      difficulty: 'normal',
      type: 'single_experience',
      labels: [
        '문화 차이를 느낀 장면',
        '그때 내가 한 일',
        '그렇게 한 이유',
        '일에서 쓸 수 있는 곳',
      ],
      first: '다른 나라 사람과 같이 뭔가를 해 본 적이 있어요?',
      // Claude 초안
      prepared: {
        meaning: [
          '그때 겪은 게 일에서 쓰일 만한 곳이 있을까요?',
          '다른 나라 사람과 같이 일하는 장면이라면 어디서 도움이 될 것 같아요?',
        ],
      },
    },

    // ── B. 전문성 — 개발·전공·공부 (15) ──
    {
      code: 'learning_struggle',
      area: 'B',
      title: '프로그래밍을 공부하다 가장 막혔던 때는 언제였나요?',
      road: 5,
      difficulty: 'easy',
      companyExperience: 'prefer_univ',
      type: 'single_experience',
      labels: ['막혔던 장면', '풀려고 내가 한 일', '그 방법을 고른 이유', '배운 것·다음엔'],
      first: '수업 과제 중에 제일 오래 붙잡고 있던 건 뭐였어요?',
      course: true,
      starter: true,
    },
    {
      code: 'choice_in_assignment',
      area: 'B',
      title: '과제나 공부에서 내가 직접 고른 방법이 있나요? 왜 그걸 골랐나요?',
      road: 6,
      difficulty: 'normal',
      companyExperience: 'prefer_univ',
      type: 'single_experience',
      labels: [
        '과제와 내가 맡은 부분',
        '실제로 만든 것',
        '다른 방법 대신 고른 이유',
        '다음에 고친다면',
      ],
      first: '최근 과제에서 내가 맡은 부분은 뭐였어요?',
      course: true,
    },
    {
      code: 'how_you_solve_unknowns',
      area: 'B',
      title: '모르는 게 생기면 보통 어떻게 해결하나요?',
      difficulty: 'easy',
      companyExperience: 'good',
      type: 'single_experience',
      labels: ['최근에 모르던 장면', '찾아본 순서', '그 순서인 이유', '나의 방식'],
      first: '최근에 모르는 게 생겼던 때가 있어요?',
      course: true,
    },
    {
      code: 'study_history',
      area: 'B',
      title: '학교에서 어떤 공부를 해 왔나요?',
      difficulty: 'easy',
      companyExperience: 'prefer_univ',
      type: 'single_experience',
      first: '지금까지 들은 수업 중에 기억나는 게 있어요?',
      course: true,
    },
    {
      code: 'own_work_intro',
      area: 'B',
      title: '지금까지 만든 것(과제 포함)을 하나 소개해 주세요',
      difficulty: 'normal',
      companyExperience: 'prefer_univ',
      type: 'single_experience',
      labels: ['만든 것과 목적', '내가 맡은 일', '그렇게 만든 이유', '다음에 고칠 점'],
      first: '과제로 만든 것 중 하나만 떠올려 볼까요?',
      course: true,
    },
    {
      code: 'why_built_it',
      area: 'B',
      title: '그걸 왜 만들려고 했나요?',
      difficulty: 'normal',
      companyExperience: 'prefer_univ',
      type: 'single_experience',
      first: '그걸 만들기로 한 날을 기억해요?',
    },
    {
      code: 'tech_choice_reason',
      area: 'B',
      title: '언어·라이브러리를 직접 골라 본 적이 있나요? 왜 그걸 골랐나요?',
      difficulty: 'hard',
      type: 'single_experience',
      labels: [
        '그 기술을 처음 본 장면',
        '그 기술로 한 일',
        '다른 기술 대신 고른 이유',
        '써 보고 안 것',
      ],
      first: '직접 골라서 써 본 언어나 도구가 있어요?',
    },
    {
      code: 'hardest_technical_point',
      area: 'B',
      title: '만들면서 기술적으로 가장 힘들었던 점은?',
      difficulty: 'normal',
      type: 'single_experience',
      first: '만들다가 제일 오래 걸린 부분이 어디였어요?',
    },
    {
      code: 'bug_handling',
      area: 'B',
      title: '버그를 잡을 때 내가 신경 쓰는 것은?',
      difficulty: 'normal',
      type: 'single_experience',
      first: '최근에 잡은 버그 하나를 떠올려 볼까요?',
      course: true,
    },
    {
      code: 'team_tools_experience',
      area: 'B',
      title: '팀에서 Git이나 코드 리뷰를 써 본 경험은?',
      difficulty: 'normal',
      type: 'single_experience',
      first: '팀으로 코드를 같이 써 본 적이 있어요?',
    },
    {
      code: 'team_project',
      area: 'B',
      title: '팀으로 무언가를 해낸 경험은?',
      difficulty: 'normal',
      companyExperience: 'good',
      type: 'single_experience',
      first: '팀으로 끝까지 해낸 일이 있어요?',
    },
    {
      code: 'team_disagreement',
      area: 'B',
      title: '팀에서 의견이 갈렸을 때 어떻게 했나요?',
      difficulty: 'hard',
      companyExperience: 'good',
      type: 'single_experience',
      first: '팀에서 의견이 갈렸던 때가 있어요?',
    },
    {
      code: 'research_method_reason',
      area: 'B',
      title: '연구나 졸업작품에서 그 방법을 고른 이유는?',
      difficulty: 'hard',
      companyExperience: 'prefer_univ',
      type: 'single_experience',
      first: '졸업작품이나 연구에서 고른 방법이 있어요?',
    },
    {
      code: 'tech_interest_recent',
      area: 'B',
      title: '요즘 관심 있는 IT 뉴스나 기술이 있나요?',
      difficulty: 'normal',
      type: 'single_experience',
      labels: ['관심이 생긴 장면', '찾아본 것', '관심이 간 이유', '내 일과의 연결'],
      first: '요즘 눈에 들어온 기술 소식이 있어요?',
      course: true,
    },
    {
      code: 'changed_view',
      area: 'B',
      title: '공부하며 생각이 바뀐 때가 있었나요?',
      difficulty: 'normal',
      companyExperience: 'prefer_univ',
      type: 'single_experience',
      labels: [
        '생각이 바뀐 계기 장면',
        '그 뒤 달라진 행동',
        '예전 생각과 지금 생각이 다른 이유',
        '지금 공부·일하는 방식으로의 연결',
      ],
      first: '공부하다가 "아, 이게 아니었구나" 했던 때가 있어요?',
      course: true,
      // Claude 초안
      prepared: {
        reason: ['생각이 바뀐 건 무엇 때문이었을까요?', '예전 생각과 지금 생각은 어디가 달라요?'],
      },
    },

    // ── C. 나의 강점·ガクチカ (8) ──
    {
      code: 'gakuchika',
      area: 'C',
      title: '학생 때 가장 힘을 쏟은 일은 무엇인가요?',
      road: 7,
      difficulty: 'normal',
      companyExperience: 'prefer_univ',
      type: 'single_experience',
      first: '학교 다니면서 시간을 제일 많이 쓴 일이 뭐예요?',
      course: true,
    },
    {
      code: 'strength',
      area: 'C',
      title: '나의 강점은 무엇이고, 그게 드러난 경험은?',
      road: 8,
      difficulty: 'normal',
      companyExperience: 'good',
      type: 'multiple_experiences',
      labels: [
        '강점이 드러난 장면들',
        '그때마다 내가 한 일',
        '늘 그렇게 하는 이유',
        '일에서 쓰일 곳',
      ],
      first: '친구들이 나한테 자주 부탁하는 일이 있어요?',
      // Claude 초안
      prepared: {
        reason: ['그럴 때마다 그렇게 하게 되는 건 어떤 생각 때문이에요?'],
        meaning: [
          '그렇게 하는 게 일에서는 어디에 쓰일 것 같아요?',
          '엔지니어로 일하는 장면에서도 그럴 것 같은 때가 있어요?',
        ],
      },
    },
    {
      code: 'strengths_weaknesses',
      area: 'C',
      title: '나의 장점과 단점은?',
      difficulty: 'easy',
      companyExperience: 'good',
      type: 'single_experience',
      labels: [
        '장점·단점이 드러난 장면',
        '그때 내가 한 일',
        '그렇게 되는 이유',
        '단점을 다루는 방법',
      ],
      first: '내가 생각해도 나다운 일이 있었어요?',
    },
    {
      code: 'failure_overcome',
      area: 'C',
      title: '실패했거나 어려움을 넘긴 경험은?',
      difficulty: 'hard',
      type: 'single_experience',
      first: '생각대로 되지 않은 일이 하나 떠오르나요?',
      course: true,
    },
    {
      code: 'why_you_can_do_it',
      area: 'C',
      title: '아직 경험이 적어도 엔지니어로 해 나갈 수 있다고 보는 이유는?',
      difficulty: 'hard',
      type: 'multiple_experiences',
      first: '처음엔 몰랐는데 결국 해낸 일이 있어요?',
    },
    {
      code: 'weakness',
      area: 'C',
      title: '나의 약점은 무엇이고, 지금 어떻게 대처하고 있나요?',
      difficulty: 'normal',
      type: 'single_experience',
      labels: [
        '약점이 드러난 장면',
        '그 뒤 해 본 대처',
        '그 대처를 고른 이유',
        '지금 달라진 점과 남은 것',
      ],
      first: '고치고 싶은 내 버릇이 하나 있어요?',
    },
    {
      code: 'proud_moment',
      area: 'C',
      title: '가장 뿌듯했던 일은 무엇인가요?',
      difficulty: 'easy',
      type: 'single_experience',
      labels: ['뿌듯했던 장면', '그때 내가 한 일', '왜 뿌듯했는지', '그 마음이 말해 주는 나'],
      first: '최근에 혼자 "해냈다" 싶었던 때가 있어요?',
      course: true,
      // Claude 초안
      prepared: {
        reason: [
          '그게 뿌듯했던 건 어떤 점 때문이었어요?',
          '다른 일보다 그 일이 더 뿌듯했던 건 뭐가 달라서였어요?',
        ],
      },
    },
    {
      code: 'self_intro',
      area: 'C',
      title: '30초로 나를 소개한다면?',
      difficulty: 'hard',
      companyExperience: 'good',
      type: 'multiple_experiences',
      labels: [
        '나를 보여 주는 장면들',
        '그때마다 내가 한 일',
        '그래서 나는 어떤 사람인지',
        '일본 IT 회사에서 해 보고 싶은 일',
      ],
      first: '지금까지 이야기한 것 중에 처음 만난 사람에게 꼭 말하고 싶은 게 있어요?',
      // Claude 초안
      prepared: {
        reason: [
          '그 장면들을 나란히 보면, 나는 어떤 사람인 것 같아요?',
          '그 장면들에 비슷한 게 있어요?',
        ],
        meaning: [
          '일본 IT 회사에 들어가면 해 보고 싶은 일이 있어요?',
          '앞에서 이야기한 나를 일에서 어떻게 살려 보고 싶어요?',
        ],
      },
    },

    // ── D. 커리어 (5) ──
    {
      code: 'engineer_vision',
      area: 'D',
      title: '어떤 엔지니어가 되고 싶나요?',
      road: 3,
      difficulty: 'hard',
      type: 'future_hope',
      labels: [
        '그렇게 생각하게 된 장면',
        '그 모습에 가까워지려고 지금 하는 것',
        '그 모습을 고른 이유',
        '첫 3년에 해 보고 싶은 것',
      ],
      first: '내가 만든 걸 누가 쓰는 모습이 떠오른 적 있어요?',
    },
    {
      code: 'after_joining_wish',
      area: 'D',
      title: '입사하면 가장 먼저 해 보고 싶은 일은?',
      difficulty: 'normal',
      type: 'future_hope',
      first: '회사에 들어가면 제일 먼저 해 보고 싶은 게 떠올라요?',
    },
    {
      code: 'career_5_10_years',
      area: 'D',
      title: '5년 뒤, 10년 뒤 나는 어떤 일을 하고 있을까요?',
      difficulty: 'hard',
      type: 'future_hope',
      // 넷째 칸: 직함이 아니라 "어떤 일을 할 수 있는 사람"(D-053)
      labels: [
        '그렇게 생각하게 된 장면',
        '그걸 위해 지금 하고 있는 것',
        '그 모습을 고른 이유',
        '어떤 일을 할 수 있는 사람',
      ],
      first: '5년 뒤 평일 오후를 떠올려 볼까요?',
    },
    {
      code: 'years_in_japan',
      area: 'D',
      title: '일본에서 얼마나 일하고 싶나요?',
      difficulty: 'normal',
      type: 'future_hope',
      labels: [
        '그렇게 생각하게 된 장면',
        '지금 준비하고 있는 것',
        '그 기간인 이유',
        '일본에서의 앞으로',
      ],
      first: '일본에서 지내는 모습을 처음 떠올린 때가 있어요?',
    },
    {
      code: 'growth_at_company',
      area: 'D',
      title: '회사에서 어떻게 성장하고 싶나요?',
      difficulty: 'hard',
      type: 'future_hope',
      first: '1년 뒤에 할 수 있게 되고 싶은 일이 있어요?',
    },
  ],
}

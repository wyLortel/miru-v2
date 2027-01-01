import { describe, expect, it } from 'vitest'
import { buildCatalog, canStartNew, preparedQuestions } from '../src/catalog/catalog'
import { questionsV1 } from '../src/catalog/questions.v1'
import type { QuestionFile } from '../src/catalog/types'

// 기대값은 07 초안 2장 표(D-053 뒤)를 그대로 옮긴 것이다 — 파일과 따로 적어야 파일이 틀렸을 때 빨개진다.
const AREA_CODES = {
  A: [
    'why_japan',
    'why_engineer',
    'job_hunting_axis',
    'why_it_industry',
    'why_japanese_language',
    'japanese_work_worry',
    'why_japanese_company',
    'cross_culture',
  ],
  B: [
    'learning_struggle',
    'choice_in_assignment',
    'how_you_solve_unknowns',
    'study_history',
    'own_work_intro',
    'why_built_it',
    'tech_choice_reason',
    'hardest_technical_point',
    'bug_handling',
    'team_tools_experience',
    'team_project',
    'team_disagreement',
    'research_method_reason',
    'tech_interest_recent',
    'changed_view',
  ],
  C: [
    'gakuchika',
    'strength',
    'strengths_weaknesses',
    'failure_overcome',
    'why_you_can_do_it',
    'weakness',
    'proud_moment',
    'self_intro',
  ],
  D: [
    'engineer_vision',
    'after_joining_wish',
    'career_5_10_years',
    'years_in_japan',
    'growth_at_company',
  ],
} as const

const ROAD = {
  why_japan: 1,
  why_engineer: 2,
  engineer_vision: 3,
  job_hunting_axis: 4,
  learning_struggle: 5,
  choice_in_assignment: 6,
  gakuchika: 7,
  strength: 8,
}

const FUTURE = [
  'job_hunting_axis',
  'engineer_vision',
  'after_joining_wish',
  'career_5_10_years',
  'years_in_japan',
  'growth_at_company',
]
const MULTIPLE = ['strength', 'why_you_can_do_it', 'self_intro']

const GOOD = [
  'why_engineer',
  'why_it_industry',
  'how_you_solve_unknowns',
  'team_project',
  'team_disagreement',
  'strength',
  'strengths_weaknesses',
  'self_intro',
]
const PREFER_UNIV = [
  'learning_struggle',
  'choice_in_assignment',
  'study_history',
  'own_work_intro',
  'why_built_it',
  'research_method_reason',
  'changed_view',
  'gakuchika',
]

const COURSE = [
  'why_engineer',
  'why_japanese_language',
  'learning_struggle',
  'choice_in_assignment',
  'how_you_solve_unknowns',
  'study_history',
  'own_work_intro',
  'bug_handling',
  'changed_view',
  'tech_interest_recent',
  'gakuchika',
  'failure_overcome',
  'proud_moment',
]

// DB CHECK: question_code·slot_key <> '' AND NOT GLOB '*[^a-z0-9_]*' (drizzle/0003)
const DB_KEY = /^[a-z0-9_]+$/

const catalog = buildCatalog([questionsV1])
const v1 = catalog.listQuestions(1)

describe('문항 파일 v1 (스펙 13)', () => {
  it('[AC-13.1] 문항 파일 v1은 영역별 8·15·8·5 모두 36문항이고 graph_scene이 없다', () => {
    expect(v1).toHaveLength(36)
    for (const [area, codes] of Object.entries(AREA_CODES)) {
      expect(v1.filter((q) => q.area === area).map((q) => q.code)).toEqual(codes)
    }
    // 화면 순서는 표 순서(A→D, 표 안 위→아래)
    expect(v1.map((q) => q.displayOrder)).toEqual(v1.map((_, i) => i + 1))
    expect(catalog.getQuestion('graph_scene')).toBeNull()
    // 유형(07 0장 "유형")
    for (const q of v1) {
      const want = FUTURE.includes(q.code)
        ? 'future_hope'
        : MULTIPLE.includes(q.code)
          ? 'multiple_experiences'
          : 'single_experience'
      expect([q.code, q.type]).toEqual([q.code, want])
    }
    // 표에서 고른 몇 줄은 글자까지 맞춘다
    expect(catalog.getQuestion('why_japan')?.title).toBe('왜 일본에서 일하고 싶나요?')
    expect(catalog.getQuestion('why_japan')?.slots.map((s) => s.label)).toEqual([
      '일본에 관심이 생긴 장면',
      '그 뒤 내가 해 본 것',
      '다른 나라가 아니라 일본인 이유',
      '일본에서 일하며 이루고 싶은 것',
    ])
    expect(catalog.getQuestion('why_it_industry')?.slots.map((s) => s.label)).toEqual([
      '계기',
      '내가 한 일',
      '선택한 이유',
      '의미',
    ])
    expect(catalog.getQuestion('after_joining_wish')?.slots.map((s) => s.label)).toEqual([
      '그렇게 생각하게 된 장면',
      '지금 하고 있는 것',
      '기준·이유',
      '앞으로',
    ])
    expect(catalog.getQuestion('learning_struggle')?.difficulty).toBe('easy')
    expect(catalog.getQuestion('engineer_vision')?.difficulty).toBe('hard')
  })

  it('[AC-13.1] 배포한 v1은 문구·칸·물음이 고정된 기록과 글자까지 같다', () => {
    // 한 번 배포한 판은 고치지 않는다(DC-19). 바꾸려면 v2를 새로 만든다 — 이 기록을 고쳐 통과시키지 않는다.
    expect(
      v1.map((q) => ({
        code: q.code,
        title: q.title,
        difficulty: q.difficulty,
        first: q.first,
        slots: q.slots.map((s) => [s.key, s.label, s.role, ...s.prepared]),
      })),
    ).toMatchSnapshot()
  })

  it('[AC-13.2] 모든 문항은 칸이 1개 이상이고 칸마다 대체 물음이 있다', () => {
    expect(v1).toHaveLength(36) // 빈 자료면 아래 반복이 아무것도 안 본다
    const roles = ['scene', 'action', 'thought', 'meaning']
    for (const q of v1) {
      expect(q.slots.length, q.code).toBeGreaterThanOrEqual(1)
      expect(q.first.trim(), q.code).not.toBe('')
      for (const s of q.slots) {
        expect(s.label.trim(), `${q.code}.${s.key}`).not.toBe('')
        expect(roles, `${q.code}.${s.key}`).toContain(s.role)
        const p = preparedQuestions(q, s.key)
        expect(p.length, `${q.code}.${s.key}`).toBeGreaterThanOrEqual(1)
        expect(p.length, `${q.code}.${s.key}`).toBeLessThanOrEqual(2)
        for (const line of p) expect(line.trim(), `${q.code}.${s.key}`).not.toBe('')
      }
    }
  })

  it('[AC-13.3] 문항 코드는 서로 다르고 은퇴한 문항도 찾을 수 있다', () => {
    const codes = v1.map((q) => q.code)
    expect(new Set(codes).size).toBe(codes.length)
    expect(v1.every((q) => !q.retired && canStartNew(q))).toBe(true)

    // 합성 v2: 문항 하나를 은퇴시킨다. 파일에서 지우지 않았으니 찾을 수 있어야 한다(BR-417).
    const v2: QuestionFile = {
      ...questionsV1,
      version: 2,
      questions: questionsV1.questions.map((e) =>
        e.code === 'why_built_it' ? { ...e, retired: true } : e,
      ),
    }
    const two = buildCatalog([questionsV1, v2])
    expect(two.latestVersion).toBe(2)
    const retired = two.getQuestion('why_built_it')
    expect(retired?.version).toBe(2)
    expect(retired?.retired).toBe(true)
    expect(retired && canStartNew(retired)).toBe(false)
    expect(two.listQuestions().map((q) => q.code)).toContain('why_built_it')
    // 옛 판도 그대로 찾는다(대화는 시작한 판으로 끝까지, BR-410)
    const old = two.getQuestion('why_built_it', 1)
    expect(old?.version).toBe(1)
    expect(old && canStartNew(old)).toBe(true)
    // 없는 코드·없는 판
    expect(two.getQuestion('no_such_question')).toBeNull()
    expect(two.getQuestion('why_japan', 3)).toBeNull()
    expect(two.listQuestions(3)).toEqual([])
    // 같은 판 안 코드가 겹치면 만들 때 실패한다
    const dup: QuestionFile = {
      ...questionsV1,
      questions: [questionsV1.questions[0], questionsV1.questions[0]],
    }
    expect(() => buildCatalog([dup])).toThrow()
  })

  it('[AC-13.4] 코드와 칸 키는 DB CHECK 모양이고 문항 안에서 칸 키가 겹치지 않는다', () => {
    expect(v1).toHaveLength(36) // 빈 자료면 아래 반복이 아무것도 안 본다
    for (const q of v1) {
      expect(q.code).toMatch(DB_KEY)
      const keys = q.slots.map((s) => s.key)
      for (const k of keys) expect(k).toMatch(DB_KEY)
      expect(new Set(keys).size, q.code).toBe(keys.length)
    }
  })

  it('[AC-13.5] 과거형은 trigger·action·reason·meaning, 미래형은 future_scene·now_doing·criteria·ahead 칸이다', () => {
    expect(v1).toHaveLength(36) // 빈 자료면 아래 반복이 아무것도 안 본다
    for (const q of v1) {
      const want =
        q.type === 'future_hope'
          ? ['future_scene', 'now_doing', 'criteria', 'ahead']
          : ['trigger', 'action', 'reason', 'meaning']
      expect([q.code, q.slots.map((s) => s.key)]).toEqual([q.code, want])
      expect(q.slots.map((s) => s.role)).toEqual(['scene', 'action', 'thought', 'meaning'])
    }
  })

  it('[AC-13.6] 핵심 문항 8개가 추천 길 1~8을 하나씩 가진다', () => {
    const core = v1.filter((q) => q.core)
    expect(Object.fromEntries(core.map((q) => [q.code, q.road]))).toEqual(ROAD)
    expect(v1.filter((q) => !q.core).every((q) => q.road === null)).toBe(true)
  })

  it('[AC-13.7] 회사 경험 값을 적지 않은 문항은 ok다', () => {
    const entry = questionsV1.questions.find((e) => e.code === 'why_japan')
    expect(entry).toBeDefined()
    expect(entry?.companyExperience).toBeUndefined()
    expect(v1).toHaveLength(36)
    for (const q of v1) {
      const want = GOOD.includes(q.code)
        ? 'good'
        : PREFER_UNIV.includes(q.code)
          ? 'prefer_univ'
          : 'ok'
      expect([q.code, q.companyExperience]).toEqual([q.code, want])
    }
  })

  it('[AC-13.8] 시작 문항은 ①②⑤ 세 개이고 과제 표시는 13문항이다', () => {
    expect(v1.filter((q) => q.starter).map((q) => q.code)).toEqual([
      'why_japan',
      'why_engineer',
      'learning_struggle',
    ])
    expect(
      v1
        .filter((q) => q.course)
        .map((q) => q.code)
        .sort(),
    ).toEqual([...COURSE].sort())
  })

  it('[AC-13.9] 문항 전용 물음이 없으면 유형 공통 물음을 돌려준다', () => {
    const japan = catalog.getQuestion('why_japan')!
    const industry = catalog.getQuestion('why_it_industry')!
    const vision = catalog.getQuestion('engineer_vision')!
    // why_japan 장면 칸만 전용 물음이 있다(04_AI설계 01 3절 "왜 일본" 문항)
    expect(preparedQuestions(japan, 'trigger')).toEqual([
      '일본에 처음 관심이 생긴 장면이 있으세요?',
    ])
    // 나머지 칸은 과거형 공통 — 다른 과거형 문항과 같다
    expect(preparedQuestions(japan, 'action')).toEqual(preparedQuestions(industry, 'action'))
    expect(preparedQuestions(industry, 'trigger')).not.toEqual(preparedQuestions(japan, 'trigger'))
    // 미래형 공통은 과거형 공통과 다르다(07 Q5 — "지금 돌아보면…"이 "앞으로" 칸에 맞지 않음)
    expect(preparedQuestions(vision, 'ahead')).not.toEqual(preparedQuestions(industry, 'meaning'))
    // 그 문항에 없는 칸은 빈 목록
    expect(preparedQuestions(industry, 'ahead')).toEqual([])
  })

  it('[AC-13.10] 새 판에서 기본 칸을 바꿔도 옛 판의 칸은 그대로다', () => {
    const before = JSON.stringify(catalog.listQuestions(1))
    const v2: QuestionFile = {
      ...questionsV1,
      version: 2,
      baseSlots: {
        ...questionsV1.baseSlots,
        single_experience: questionsV1.baseSlots.single_experience.map((s) =>
          s.key === 'meaning' ? { ...s, label: '돌아보니', prepared: ['합성 물음'] } : s,
        ),
      },
    }
    const two = buildCatalog([questionsV1, v2])
    expect(two.getQuestion('why_it_industry', 2)?.slots[3]).toMatchObject({
      label: '돌아보니',
      prepared: ['합성 물음'],
    })
    expect(two.getQuestion('why_it_industry', 1)?.slots[3]).toMatchObject({ label: '의미' })
    expect(JSON.stringify(two.listQuestions(1))).toBe(before)
  })

  it('[AC-13.11] 앞일이나 다른 뜻을 묻는 칸은 과거형 공통 물음을 쓰지 않는다', () => {
    const common = catalog.getQuestion('why_it_industry')!
    const futureCommon = catalog.getQuestion('after_joining_wish')!
    const own: [string, 'reason' | 'meaning' | 'ahead'][] = [
      ['why_japan', 'reason'],
      ['why_japan', 'meaning'],
      ['why_engineer', 'meaning'],
      ['japanese_work_worry', 'meaning'],
      ['why_japanese_company', 'meaning'],
      ['cross_culture', 'meaning'],
      ['changed_view', 'reason'],
      ['strength', 'reason'],
      ['strength', 'meaning'],
      ['proud_moment', 'reason'],
      ['self_intro', 'reason'],
      ['self_intro', 'meaning'],
    ]
    for (const [code, slot] of own) {
      const q = catalog.getQuestion(code)!
      expect([code, slot, preparedQuestions(q, slot)]).not.toEqual([
        code,
        slot,
        preparedQuestions(common, slot),
      ])
    }
    const axis = catalog.getQuestion('job_hunting_axis')!
    expect(preparedQuestions(axis, 'ahead')).not.toEqual(preparedQuestions(futureCommon, 'ahead'))
  })
})

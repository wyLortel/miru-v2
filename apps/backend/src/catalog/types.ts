// 문항 파일의 모양(DC-19). 공용 자료라 DB 표가 없고, DB에는 의미 코드·칸 키·판 번호만 남는다.
// 문구·칸 이름·회사 경험 값은 우영 확인 → 교수님 확인 전이다(D-016, 스펙 13).

export type Area = 'A' | 'B' | 'C' | 'D'

// AI 지침은 칸 이름이 아니라 역할만 본다(04_AI설계 01).
export type SlotRole = 'scene' | 'action' | 'thought' | 'meaning'

export type QuestionType = 'single_experience' | 'multiple_experiences' | 'future_hope'

// 과거형과 미래형은 칸 키가 다르다 — 이름이 다르면 다른 칸이다(07 6장, 2027-01-01 우영).
// 학생 글이 저장된 뒤에는 키를 바꾸지 않는다(BR-417).
export type PastSlotKey = 'trigger' | 'action' | 'reason' | 'meaning'
export type FutureSlotKey = 'future_scene' | 'now_doing' | 'criteria' | 'ahead'
export type SlotKey = PastSlotKey | FutureSlotKey

export type Difficulty = 'easy' | 'normal' | 'hard'

// D-023·BR-318: good 특히 힘이 있음 / ok 써도 됨(기본) / prefer_univ 대학 경험을 한 번 권함.
export type CompanyExperience = 'good' | 'ok' | 'prefer_univ'

// 파일에 적는 한 줄. 빠진 값은 catalog.ts가 유형 기본값으로 채운다.
export interface QuestionEntry {
  code: string
  area: Area
  title: string
  road?: number // 추천 길 1~8, 핵심 문항만(D-032)
  difficulty: Difficulty
  companyExperience?: CompanyExperience // 없으면 ok(D-023)
  type: QuestionType
  labels?: readonly [string, string, string, string] // 칸 이름 덮어쓰기(07 0장 "문항마다")
  first: string // 코드가 내는 첫 물음(AI 0번, 04_AI설계 01 "첫 물음")
  prepared?: Partial<Record<SlotKey, readonly string[]>> // 칸 전용 준비된 물음(D-075-5)
  course?: boolean // "과제·공부 이야기로 돼요"(D-056)
  starter?: boolean // "처음이라면 여기부터"(DC-28)
  retired?: boolean // 은퇴 — 지우지 않고 새 대화만 막는다(BR-417)
}

export interface SlotDefinition {
  key: SlotKey
  label: string
  role: SlotRole
  prepared: readonly string[]
}

// 유형마다 기본 칸(키·이름·역할·공통 물음). 판 파일마다 따로 가진다 — 새 판을 만들어도 옛 판의 칸은 그대로다(DC-19).
export interface BaseSlots {
  single_experience: readonly SlotDefinition[]
  multiple_experiences: readonly SlotDefinition[]
  future_hope: readonly SlotDefinition[]
}

export interface QuestionFile {
  version: number
  baseSlots: BaseSlots
  questions: readonly QuestionEntry[]
}

export interface Question {
  code: string
  version: number
  displayOrder: number // 화면 순서. 열쇠는 code다(모듈4 H1)
  area: Area
  title: string
  core: boolean
  road: number | null
  difficulty: Difficulty
  companyExperience: CompanyExperience
  type: QuestionType
  slots: readonly SlotDefinition[]
  first: string
  course: boolean
  starter: boolean
  retired: boolean
}

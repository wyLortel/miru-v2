// 문항 찾기(DC-19). 순수 함수 층 — DB·AI·열쇠를 모른다(02 1-1, eslint 경계 규칙).
import { questionsV1 } from './questions.v1'
import type {
  FutureSlotKey,
  PastSlotKey,
  Question,
  QuestionEntry,
  QuestionFile,
  QuestionType,
  SlotDefinition,
  SlotKey,
  SlotRole,
} from './types'

export interface Catalog {
  latestVersion: number
  // 판을 주지 않으면 가장 새 판. 은퇴 문항도 들어 있다(BR-417) — 새 대화를 막는 것은 canStartNew.
  listQuestions(version?: number): readonly Question[]
  getQuestion(code: string, version?: number): Question | null
}

interface SlotBase<K extends SlotKey> {
  key: K
  label: string
  role: SlotRole
  prepared: readonly string[]
}

// 과거 경험형 기본 칸. 준비된 물음은 원본 문장 그대로다:
// 04_AI설계/01 3절 "준비된 물음 예"(action·thought) + 03 9-1 `## 되묻는 방식` 사다리(역할마다 2개).
// 검사에 걸린 한 턴에만 조용히 쓴다(D-075-4·5) — 늦음·멈춤에는 쓰지 않는다.
const PAST_SLOTS: readonly SlotBase<PastSlotKey>[] = [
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
// 이 8문장은 Claude 초안이다(2027-01-01 우영: 유형별 공통) — 우영 확인 → 교수님 확인 전(D-016).
const FUTURE_SLOTS: readonly SlotBase<FutureSlotKey>[] = [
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
      '그게 나한테 중요한 건 어떤 생각 때문이에요?',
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

// 이름이 다르면 다른 칸이다 — 과거형과 미래형은 칸 키가 다르다(07 6장, 2027-01-01 우영).
const BASE_SLOTS: Record<QuestionType, readonly SlotBase<SlotKey>[]> = {
  single_experience: PAST_SLOTS,
  multiple_experiences: PAST_SLOTS,
  future_hope: FUTURE_SLOTS,
}

function resolve(entry: QuestionEntry, version: number, displayOrder: number): Question {
  const slots: SlotDefinition[] = BASE_SLOTS[entry.type].map((base, i) => ({
    key: base.key,
    label: entry.labels?.[i] ?? base.label,
    role: base.role,
    // 문항 전용 물음이 있으면 그것, 없으면 유형 공통(02_비즈니스_로직 3-2)
    prepared: entry.prepared?.[base.key] ?? base.prepared,
  }))
  return {
    code: entry.code,
    version,
    displayOrder,
    area: entry.area,
    title: entry.title,
    core: entry.road !== undefined,
    road: entry.road ?? null,
    difficulty: entry.difficulty,
    companyExperience: entry.companyExperience ?? 'ok', // D-023 기본 ok
    type: entry.type,
    slots,
    first: entry.first,
    course: entry.course ?? false,
    starter: entry.starter ?? false,
    retired: entry.retired ?? false,
  }
}

export function buildCatalog(files: readonly QuestionFile[]): Catalog {
  const byVersion = new Map<number, readonly Question[]>()
  for (const file of files) {
    if (byVersion.has(file.version)) throw new Error(`question file version ${file.version} twice`)
    const seen = new Set<string>()
    for (const e of file.questions) {
      // 코드는 답변이 붙는 열쇠라 한 판에 둘이면 어느 문항의 글인지 모른다(모듈4 H1)
      if (seen.has(e.code)) throw new Error(`question code ${e.code} twice in v${file.version}`)
      seen.add(e.code)
    }
    byVersion.set(
      file.version,
      file.questions.map((e, i) => resolve(e, file.version, i + 1)),
    )
  }
  const latestVersion = Math.max(0, ...byVersion.keys())
  const listQuestions = (version = latestVersion) => byVersion.get(version) ?? []
  return {
    latestVersion,
    listQuestions,
    getQuestion: (code, version) => listQuestions(version).find((q) => q.code === code) ?? null,
  }
}

// 은퇴 문항은 새 대화만 막힌다. 내 답변·정리·고치기는 열린다(BR-417·705).
export function canStartNew(q: Question): boolean {
  return !q.retired
}

// 검사 탈락 한 턴에 쓰는 물음(D-075-5). 그 문항에 없는 칸이면 빈 목록.
export function preparedQuestions(q: Question, slot: SlotKey): readonly string[] {
  return q.slots.find((s) => s.key === slot)?.prepared ?? []
}

export const catalog: Catalog = buildCatalog([questionsV1])

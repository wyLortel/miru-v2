// 문항 찾기(DC-19). 순수 함수 층 — DB·AI·열쇠를 모른다(02 1-1, eslint 경계 규칙).
// 칸 키·기본 칸 이름·공통 물음은 여기 두지 않고 판 파일에 둔다 — 여기서 고치면 옛 판도 같이 바뀐다(DC-19, 리뷰 [2]).
import { questionsV1 } from './questions.v1'
import type { Question, QuestionEntry, QuestionFile, SlotDefinition, SlotKey } from './types'

export interface Catalog {
  latestVersion: number
  // 판을 주지 않으면 가장 새 판. 은퇴 문항도 들어 있다(BR-417) — 새 대화를 막는 것은 canStartNew.
  listQuestions(version?: number): readonly Question[]
  getQuestion(code: string, version?: number): Question | null
}

function resolve(file: QuestionFile, entry: QuestionEntry, displayOrder: number): Question {
  const slots: SlotDefinition[] = file.baseSlots[entry.type].map((base, i) => ({
    key: base.key,
    label: entry.labels?.[i] ?? base.label,
    role: base.role,
    // 문항 전용 물음이 있으면 그것, 없으면 유형 공통(02_비즈니스_로직 3-2 preparedQuestion)
    prepared: entry.prepared?.[base.key] ?? base.prepared,
  }))
  return {
    code: entry.code,
    version: file.version,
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
      file.questions.map((e, i) => resolve(file, e, i + 1)),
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

// 준비된 물음(D-075-5): 검사에 걸린 턴·넘기기 뒤 물음에 쓴다. 늦음·멈춤에는 쓰지 않는다(D-075-1·2).
// 그 문항에 없는 칸이면 빈 목록.
export function preparedQuestions(q: Question, slot: SlotKey): readonly string[] {
  return q.slots.find((s) => s.key === slot)?.prepared ?? []
}

export const catalog: Catalog = buildCatalog([questionsV1])

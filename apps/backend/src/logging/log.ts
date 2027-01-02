// 기록은 이 파일 한 곳에서만 쓴다(DC-21, I1). 이 밖의 console.*은 lint가 막는다.
// 허락 목록 방식: 아래 키만 통과하고, 값도 정한 모양일 때만 남긴다.
// 금지 목록 방식은 새 칸이 기본으로 통과해서 1인이 따라잡을 수 없다(#105 왜).

const CODE = /^[A-Z][A-Z0-9_]{0,39}$/
const NAME = /^[A-Za-z]{1,40}$/
const TOKEN = /^[A-Za-z0-9._:-]{1,60}$/

// 고정 코드 모양인가. Slack으로 나가는 코드도 같은 문을 지난다(스펙 34)
export const isCode = (v: unknown) => typeof v === 'string' && CODE.test(v)

function isCount(v: unknown) {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0
}

const matches = (pattern: RegExp) => (v: unknown) => typeof v === 'string' && pattern.test(v)

// 값이 틀 모양이 아니면 버린다 — 허락 키에 실수로 학생 글을 넣어도 남지 않게
const ALLOWED: Record<string, (v: unknown) => boolean> = {
  request_id: matches(/^r_[0-9a-f]{16}$/),
  // 경로 틀만(예 'POST /api/v2/auth/logout'). 실제 주소·쿼리는 안 됨(BR-514 ③)
  route: (v) => v === 'NOT_FOUND' || matches(/^[A-Z]{3,7} \/[A-Za-z0-9_/:*.-]{0,100}$/)(v),
  status: isCount,
  result: isCode,
  ms: isCount,
  error_name: matches(NAME),
  model: matches(TOKEN),
  prompt_version: matches(TOKEN),
  tokens_in: isCount,
  tokens_out: isCount,
  // 풀기 실패 기록(BR-514 ④): 표 이름·열쇠 판만. 줄 id는 남기지 않는다
  table: matches(/^[a-z_]{1,40}$/),
  key_version: matches(/^v[1-9][0-9]{0,3}$/),
}

export type LogEntry = Partial<{
  request_id: string
  route: string
  status: number
  result: string
  ms: number
  error_name: string
  model: string
  prompt_version: string
  tokens_in: number
  tokens_out: number
  table: string
  key_version: string
}>

export function log(entry: LogEntry) {
  const out: Record<string, unknown> = {}
  for (const [key, ok] of Object.entries(ALLOWED)) {
    const value = (entry as Record<string, unknown>)[key]
    if (ok(value)) out[key] = value
  }
  console.log(JSON.stringify(out))
}

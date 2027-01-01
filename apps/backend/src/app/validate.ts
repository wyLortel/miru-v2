import type { z } from 'zod'
import { createMiddleware } from 'hono/factory'
import { errorResponse, type FieldError } from '../shared/errors'

const FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/

// 칸 이름은 우리가 정한 이름만 돌려준다. 모르는 칸 이름은 보낸 쪽이 정한 글이라 '(unknown)'
function fieldName(path: PropertyKey[]) {
  const parts = path.map(String)
  if (parts.length === 0) return '(body)'
  return parts.every((p) => FIELD_NAME.test(p) || /^\d+$/.test(p)) ? parts.join('.') : '(unknown)'
}

// 422 본문은 칸 이름 + 규칙 이름만(5-4). 검사 라이브러리의 원래 오류 목록은
// 받은 값이 들어갈 수 있어 응답에도 기록에도 넣지 않는다(모듈9 STEP 5 "오류 처리")
function toFields(error: z.ZodError): FieldError[] {
  const fields = error.issues.flatMap((issue): FieldError[] =>
    issue.code === 'unrecognized_keys'
      ? issue.keys.map((k) => ({ field: fieldName([...issue.path, k]), rule: issue.code }))
      : [{ field: fieldName(issue.path), rule: issue.code }],
  )
  return [...new Map(fields.map((f): [string, FieldError] => [`${f.field}|${f.rule}`, f])).values()]
}

// 본문 검사: 스키마는 늘 .strict() — 모르는 칸(예: user_id)은 받지 않는다(5-2, BR-105)
export function validateJson<S extends z.ZodType>(schema: S) {
  return createMiddleware<{ Variables: { input: z.infer<S> } }>(async (c, next) => {
    let value: unknown
    try {
      value = JSON.parse(await c.req.text())
    } catch {
      // JSON.parse의 오류 메시지에는 받은 글이 들어간다 → 버리고 규칙 이름만
      return errorResponse(c, 'INVALID_INPUT', [{ field: '(body)', rule: 'invalid_json' }])
    }
    const parsed = schema.safeParse(value)
    if (!parsed.success) return errorResponse(c, 'INVALID_INPUT', toFields(parsed.error))
    c.set('input', parsed.data)
    await next()
  })
}

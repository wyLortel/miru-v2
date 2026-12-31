import type { Context } from 'hono'
import { errorResponse } from '../shared/errors'

// 표준 오류 이름만 기록한다. 원래 메시지는 버린다 —
// JSON.parse 오류 메시지에는 받은 글이 그대로 들어간다(모듈9 L3·L-4)
const STANDARD_NAMES = new Set([
  'Error',
  'TypeError',
  'SyntaxError',
  'RangeError',
  'ReferenceError',
  'URIError',
  'EvalError',
  'AggregateError',
])

export function safeErrors(err: Error, c: Context) {
  c.set('errorName', STANDARD_NAMES.has(err.name) ? err.name : 'Other')
  c.set('result', 'UNCAUGHT')
  return errorResponse(c, 'INTERNAL')
}

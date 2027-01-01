import type { Context } from 'hono'
import { ConsentNeededError } from '../consent/consent'
import { KeyError } from '../crypto/canary'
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
  // 잠글 열쇠를 못 얻음: 학생 글 쓰기를 멈춘다(BR-517). 서비스가 잡지 않아도 여기서 503.
  // 풀기 쪽 오류(KeyringError·TextOpenError)는 여기서 바꾸지 않는다 — 읽기 문구는 읽기 API 이슈에서(리뷰 [3])
  if (err instanceof KeyError) {
    c.set('result', 'KEY_UNAVAILABLE')
    return errorResponse(c, 'KEY_UNAVAILABLE')
  }
  if (err instanceof ConsentNeededError) {
    c.set('result', 'CONSENT_NEEDED')
    return errorResponse(c, 'CONSENT_NEEDED')
  }
  c.set('errorName', STANDARD_NAMES.has(err.name) ? err.name : 'Other')
  c.set('result', 'UNCAUGHT')
  return errorResponse(c, 'INTERNAL')
}

import type { Context } from 'hono'
import { ConsentNeededError } from '../consent/consent'
import { KeyError } from '../crypto/canary'
import { KeyringError } from '../crypto/keyring'
import { TextOpenError } from '../crypto/textCrypto'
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

export const safeErrorName = (err: unknown) =>
  err instanceof Error && STANDARD_NAMES.has(err.name) ? err.name : 'Other'

export function safeErrors(err: Error, c: Context) {
  // 잠글 열쇠를 못 얻음: 학생 글 쓰기를 멈춘다(BR-517). 서비스가 잡지 않아도 여기서 503.
  if (err instanceof KeyError) {
    c.set('result', 'KEY_UNAVAILABLE')
    return errorResponse(c, 'KEY_UNAVAILABLE')
  }
  // 저장된 글을 못 풀었다. 쓰기 쪽과 문구를 나눈다(스펙 20 AC-20.13)
  if (err instanceof KeyringError || err instanceof TextOpenError) {
    c.set('result', 'TEXT_UNAVAILABLE')
    return errorResponse(c, 'TEXT_UNAVAILABLE')
  }
  if (err instanceof ConsentNeededError) {
    c.set('result', 'CONSENT_NEEDED')
    return errorResponse(c, 'CONSENT_NEEDED')
  }
  c.set('errorName', safeErrorName(err))
  c.set('result', 'UNCAUGHT')
  return errorResponse(c, 'INTERNAL')
}

import { createMiddleware } from 'hono/factory'
import { reportServerError } from '../ops/report-error'
import type { AppEnv } from './app-env'

// 5xx 응답을 세고 알린다(스펙 34). 4xx는 학생 쪽 일이라 빼고, 오류 객체는 넘기지 않는다 — 고정 결과 코드만 나간다
export const reportErrors = createMiddleware<AppEnv>(async (c, next) => {
  await next()
  if (c.res.status < 500) return
  const work = reportServerError(c.env, c.get('result') ?? 'UNKNOWN', c.get('now'))
  try {
    c.executionCtx.waitUntil(work) // 학생 응답을 늦추지 않는다
  } catch {
    // 시험의 app.request에는 실행 문맥이 없다. work는 스스로 끝난다
  }
})

// 모든 경로가 함께 쓰는 환경 타입
// 요청마다 다른 값은 모듈 맨 위가 아니라 Hono의 c에만 둔다(모듈1 B1 — 한 isolate가 여러 요청을 번갈아 처리)
export type AppVariables = {
  requestId: string
  now: number
  // 이 요청의 고정 결과 코드. 라우트·서비스는 로그를 쓰지 않고 이것만 정한다(DC-21)
  result?: string
  errorName?: string
}

export type AppEnv = { Bindings: Env; Variables: AppVariables }

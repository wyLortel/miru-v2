// API 목록 — docs/spec/02-server-skeleton.md "API 목록" 표와 같아야 한다(BR-113).
// 서버에 경로를 더하면 이 표와 스펙 표를 함께 고친다. 표에 없는 경로가 등록되면 경로 목록 시험이 실패한다.
export const API_LIST = [
  ['API-01', 'GET', '/auth/google'],
  ['API-02', 'GET', '/auth/google/callback'],
  ['API-03', 'POST', '/auth/logout'],
  ['API-04', 'POST', '/auth/logout-all'],
  ['API-05', 'GET', '/me'],
  ['API-06', 'PUT', '/me/consent'],
  ['API-07', 'GET', '/questions'],
  ['API-08', 'GET', '/question'],
  ['API-09', 'POST', '/question/talk'],
  ['API-10', 'GET', '/question/talk'],
  ['API-11', 'POST', '/question/talk/turns'],
  ['API-12', 'POST', '/question/talk/skip'],
  ['API-13', 'DELETE', '/question/talk'],
  ['API-15', 'POST', '/question/drafts'],
  ['API-16', 'POST', '/question/drafts/move'],
  ['API-17', 'POST', '/question/drafts/remove'],
  ['API-18', 'GET', '/question/wrapup'],
  ['API-19', 'POST', '/question/wrapup/observations'],
  ['API-20', 'POST', '/question/wrapup/save'],
  ['API-21', 'GET', '/question/answer'],
  ['API-22', 'PATCH', '/question/answer'],
  ['API-23', 'PUT', '/question/answer/completion'],
  ['API-24', 'POST', '/question/answer/review'],
  ['API-25', 'DELETE', '/me'],
  ['API-26', 'GET', '/ops/health'],
  ['API-27', 'GET', '/graph'],
  ['API-28', 'POST', '/graph/scenes'],
  ['API-29', 'GET', '/graph/scene'],
  ['API-30', 'PATCH', '/graph/scene'],
  ['API-31', 'DELETE', '/graph/scene'],
  ['API-32', 'GET', '/graph/common'],
  ['API-33', 'PUT', '/graph/reflection'],
  ['API-34', 'POST', '/graph/send'],
  ['API-35', 'GET', '/answers'],
] as const

// 목록 밖 예외(2026-12-31 우영 결정): 개발 확인용 health, 개발 모드에서만 열리는 DB 점검
export const OUTSIDE_LIST = [
  ['GET', '/health'],
  ['GET', '/orm-test'],
] as const

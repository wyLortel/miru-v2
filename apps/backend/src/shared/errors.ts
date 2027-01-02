import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

// 오류 응답은 여기 한 곳에서만 만든다(01_API_목록 5-4).
// message는 이 표에서만 고른다 — 오류 메시지·SQL·받은 값은 절대 넣지 않는다(BR-514, I1)
const ERRORS = {
  UNAUTHORIZED: [401, '로그인이 끝났어요. 다시 로그인해 주세요.'],
  FORBIDDEN: [403, '요청을 확인하지 못했어요. 화면을 새로고침해 주세요.'],
  // 옛 판에 동의한 학생 — 새 판 동의 전에는 AI로 보내지 않는다(I7, 스펙 17)
  CONSENT_NEEDED: [403, '동의 내용이 바뀌었어요. 새 내용을 확인해 주세요.'],
  NOT_FOUND: [404, '찾을 수 없어요.'],
  UNSUPPORTED_MEDIA_TYPE: [415, '요청을 확인하지 못했어요. 화면을 새로고침해 주세요.'],
  // 같은 문항에 다른 종류의 대화가 쉬는 중 — 지우지 않고 알린다(API-09, I2)
  TALK_EXISTS: [409, '이 문항에 쉬고 있는 다른 대화가 있어요.'],
  // 다른 창이 먼저 대화를 바꿨다. 화면은 대화를 다시 불러오고 입력창 글은 지우지 않는다(API-11)
  TALK_STALE: [409, '대화가 그사이 바뀌었어요. 새로 불러온 뒤 다시 보내 주세요.'],
  // 다른 창이 먼저 답변을 고치거나 저장했다(API-20·22)
  ANSWER_STALE: [409, '답변이 그사이 바뀌었어요. 새로 불러온 뒤 다시 해 주세요.'],
  // 문장 없는 완료는 켜지 않는다(I9, API-23)
  NO_SENTENCES: [409, '저장한 문장이 있어야 작성 완료를 누를 수 있어요.'],
  PENDING_REPLY: [409, '앞에 한 말의 답을 기다리고 있어요. 잠시 뒤 다시 보내 주세요.'],
  // 뒤에 다른 말이 이어졌거나 뺀 말이라 답 자리를 바꿀 수 없다(스펙 32)
  RETRY_STALE: [409, '이 말은 이제 다시 보낼 수 없어요. 대화를 새로 불러와 주세요.'],
  // 다른 창이 먼저 장면을 고쳤다. 화면은 장면을 다시 불러오고 고치던 글은 지우지 않는다(API-30)
  SCENE_STALE: [409, '장면이 그사이 바뀌었어요. 새로 불러온 뒤 다시 고쳐 주세요.'],
  INVALID_INPUT: [422, '보낸 내용의 모양이 맞지 않아요.'],
  INTERNAL: [500, '잠시 문제가 생겼어요. 요청 번호를 알려 주세요.'],
  // 열쇠 확인값이 안 풀림 — 학생 글을 잠그지 않고 멈춘다(BR-517). 화면은 입력창 글을 남긴다
  KEY_UNAVAILABLE: [503, '저장되지 않았어요. 잠시 뒤 다시 시도해 주세요.'],
  // 저장된 글을 못 푼 읽기. "저장되지 않았어요"라고 하면 학생은 글이 사라졌다고 믿는다(스펙 05 정한 것 5)
  TEXT_UNAVAILABLE: [503, '잠시 열 수 없어요. 잠시 뒤 다시 시도해 주세요.'],
} as const satisfies Record<string, readonly [ContentfulStatusCode, string]>

export type ErrorCode = keyof typeof ERRORS

// 422의 칸 이름 + 규칙 이름(5-4). 받은 값은 넣지 않는다
export type FieldError = { field: string; rule: string }

// 개인 응답은 브라우저·중간 서버가 저장하지 않게(공용 PC 뒤로 가기)
// securityHeaders도 붙이지만, createApp 밖에서 쓰여도 빠지지 않게 여기서도 붙인다
export function noStore(c: Context) {
  c.header('Cache-Control', 'no-store')
}

export function errorResponse(c: Context, code: ErrorCode, fields?: FieldError[]) {
  const [status, message] = ERRORS[code]
  // 라우트가 먼저 더 자세한 결과 코드를 정했으면 그것을 둔다
  if (!c.get('result')) c.set('result', code)
  noStore(c)
  return c.json(
    { error: { code, message, request_id: c.get('requestId'), ...(fields && { fields }) } },
    status,
  )
}

// 없는 자료와 남의 자료는 이 한 함수의 같은 404(I6, BR-106, DC-12)
export function notFound(c: Context) {
  return errorResponse(c, 'NOT_FOUND')
}

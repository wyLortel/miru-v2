// 학생 글이 바뀌는 요청(저장·수정·삭제·로그아웃)이 함께 쓰는 함수
// - 위조 방지 값을 헤더에 붙임
// - 실패해도 자동으로 다시 보내지 않음 (다시 보낼지는 학생이 정함)
export type WriteResult =
  | { ok: true; response: Response }
  // response: 오류 이유(409의 종류 등)를 읽을 화면을 위해. 서버에 닿지 못했으면 없다
  | { ok: false; reason: 'expired' | 'forbidden' | 'failed'; response?: Response }

export const CSRF_HEADER = 'x-csrf-token'
// 문항 코드는 주소가 아니라 헤더로 보낸다(P1, D-045)
export const QUESTION_HEADER = 'x-question-code'

export async function apiWrite(
  path: string,
  {
    method,
    csrfToken,
    questionCode,
    body,
  }: {
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'
    // null은 세션이 없는 가입 대기(SC-03)뿐 — 위조 방지 값을 받을 세션이 없다(docs/spec/04 "정하지 않은 것").
    // 세션이 있는 쓰기는 늘 값을 넘긴다. 서버는 세션이 있으면 값이 없을 때 403이다
    csrfToken: string | null
    questionCode?: string
    body?: unknown
  },
): Promise<WriteResult> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      cache: 'no-store',
      headers: {
        ...(csrfToken === null ? {} : { [CSRF_HEADER]: csrfToken }),
        ...(questionCode === undefined ? {} : { [QUESTION_HEADER]: questionCode }),
        // 본문이 없어도(로그아웃·탈퇴) 늘 붙인다 — 서버는 JSON이 아닌 쓰기를 415로 막는다(BR-110, 2026-12-28 우영 결정)
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    return { ok: false, reason: 'failed' }
  }

  if (res.ok) return { ok: true, response: res }
  if (res.status === 401) return { ok: false, reason: 'expired', response: res }
  if (res.status === 403) return { ok: false, reason: 'forbidden', response: res }
  return { ok: false, reason: 'failed', response: res }
}

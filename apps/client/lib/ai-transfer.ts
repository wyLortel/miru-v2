// 교수님(AI)에게 가는 글 — 동의서(SC-03)와 처리방침이 함께 쓰는 한 벌(BR-614, docs/spec/06-consent-screen.md AC-1.8).
// 두 곳에 따로 적으면 한쪽만 고쳐져 학생이 동의한 것과 실제로 나가는 것이 달라진다(큰일 4).
// 여기 글이 바뀌면 lib/consent.ts와 서버의 CONSENT_VERSION을 함께 올리고 CHANGED_LINES도 새로 적는다(D-074-6).
// 처리방침 초안(docs/ops/privacy-notice.draft.md)의 표는 시험이 이 자료와 비교한다.

const REVIEW_PURPOSE = '내 답변에서 면접 때 조심할 곳도 찾아봐요.'
const RECENT = '이 문항의 최근 대화 12마디' // 서버 talk/context.ts RECENT_LINES(스펙 22 AC-22.4)
const REVIEW = 'AI 검토 때는 이 문항의 내 답변' // SC-11, API-24(#143)
const RETENTION =
  'AI 회사에 저장하지 말라고 요청해요. 그래도 남용 감시 기록에 보통 최대 30일 남을 수 있어요. 법이나 안전 때문에 더 오래 남는 예외가 있어요.'
// 판을 올리는 조건과 같다: 받는 곳·보내는 범위·보관 기간(스펙 28 AC-28.6)
const ASK_AGAIN = '보내는 곳이나 보내는 것, 보관 기간이 바뀌면 다음에 들어올 때 다시 물어봐요.'

export const AI_TRANSFER = {
  receiver: 'OpenAI',
  country: '미국',
  purpose: ['MIRU의 교수님(AI)이 내 말에 맞춰 하나씩 물어봐요.', REVIEW_PURPOSE],
  sent: [
    RECENT,
    '네 칸에 담긴 말, 어느 칸이 비었는지',
    '정리할 때는 칸에 담긴 말(교수님 관찰용)',
    '면접 연습 때는 고른 문장과 이 문항의 내 답변',
    '그래프 대화 때는 그 장면의 칸과 최근 대화',
    REVIEW,
  ],
  notSent: [
    '이름·이메일·계정 정보',
    '다른 문항의 글, 뺀 문장, 넘긴 이야기',
    '고치기 전 문장, 교수님이 했던 물음의 글',
  ],
  retention: RETENTION,
  // D-074-2: 철회 = 탈퇴
  withdrawal:
    '그만 쓰고 싶으면 내 계정에서 탈퇴하면 돼요. 내 글이 모두 지워져요. 이미 AI로 보낸 글은 되돌릴 수 없어요.',
  askAgain: ASK_AGAIN,
} as const

// 바로 앞 판(2026-12-28)과 달라진 줄. 새 판 모양에서만 "바뀜"을 붙인다(AC-1.7)
export const CHANGED_LINES: readonly string[] = [
  REVIEW_PURPOSE,
  RECENT,
  REVIEW,
  RETENTION,
  ASK_AGAIN,
]

// 처리방침의 표 [항목, 내용] — BR-614의 차례(회사·나라·목적·항목·보관 기간·철회)
export function transferRows(): string[][] {
  const t = AI_TRANSFER
  return [
    ['받는 회사', t.receiver],
    ['나라', t.country],
    ['목적', t.purpose.join(' ')],
    ['보내는 것', t.sent.join(' / ')],
    ['보내지 않는 것', t.notSent.join(' / ')],
    ['보관 기간', t.retention],
    ['그만두려면', t.withdrawal],
  ]
}

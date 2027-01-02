// 대화 장치의 숫자는 이 파일 한 곳에만 둔다(06 STEP 5). 모두 처음 값이라 시범 운영 뒤 바뀔 수 있다.
// 숫자를 지키는 것은 언제나 코드다 — AI 지침 파일이 바꿀 수 없다(DC-15).
export const MAX_ASKS_PER_SLOT = 3 // 빈 칸을 묻는 횟수(BR-403)
export const MAX_CONSECUTIVE_QUESTIONS = 3 // NC-01, BR-316
export const MAX_RECAPS = 2 // 되짚기 턴, 대화당

export const LONG_TEXT = 100 // 이만큼 길게 말하면 이어 말하기 초대 허용
export const SHORT_TEXT = 15 // 두 번 이어지면 선택지 허용
export const ONE_WORD = 6 // 공백 없이 두 번 이어지면 선택지만(D-056)

export const OPEN_QUESTIONS_BEFORE_CHOICES = 2 // 꺼내기에서 이만큼 물어도 빈손이면 선택지로
export const OPEN_QUESTIONS_BEFORE_TAKE_TIME = 4 // 다음이 꺼내기 5번째 물음이면 쉬어도 된다고 말한다
export const HOW_TO_SAY_TURNS = 2 // 말하는 방식 주의를 알린 뒤 과정을 묻는 턴 수(D-023)
export const FILLED_TO_REFLECT = 2 // 행동 칸이 닫혔을 때 비추기로 가는 찬 칸 수(07 Q4)

export const FIRST_WRAPUP_TURN = 12 // NC-03
export const SECOND_WRAPUP_TURN = 15
export const MAX_WRAPUP_SUGGESTIONS = 2
export const DONT_KNOW_STREAK = 3

export const FILLED_TO_MID_RECAP = 2 // 열린 칸이 처음 이만큼 차면 중간 정리(D-056)
export const QUESTION_RUN_TO_MID_RECAP = 4 // 물음표로 끝난 턴이 이만큼 이어져도 중간 정리

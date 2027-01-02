// 면접 주의 목록 v1(D-009·D-023). AI는 번호만 고르고 문구는 여기서 나간다(BR-315).
// 원본(04_AI설계/02 3절)에 적힌 두 항목만 옮겼다. 상태: 우영 확인 전 → 교수님 확인 전(D-016).
export type CautionType = 'avoid' | 'how_to_say'

export interface CautionItem {
  id: string
  type: CautionType
  hint: string // AI에게 가는 설명
  line: string // 학생에게 나가는 문구
}

const AVOID = '면접에 쓸지는 나중에 정해도 돼요.' // D-056-1
const HOW_TO_SAY =
  '이 이야기는 말하는 방식이 중요해요. 누구 탓보다 그때 내가 어떻게 했는지로 같이 정리해 봐요.'

export const CAUTIONS_V1: readonly CautionItem[] = [
  { id: 'C-A01', type: 'avoid', hint: '가족의 병·사별 같은 무거운 가족사', line: AVOID },
  {
    id: 'C-H01',
    type: 'how_to_say',
    hint: '상사·동료와의 갈등, 큰 실패, 퇴사 이유, 불만',
    line: HOW_TO_SAY,
  },
]

// 코드가 내는 고정 문구. 글자를 바꾸면 학생이 보는 말이 바뀐다 → 우영 확인(D-016).
import type { SlotRole } from '../catalog/types'

export const HELP_LINES = [
  '면접보다 지금 내 마음이 먼저예요.',
  '지도 교수님과 꼭 한번 이야기해 보세요.',
] as const // D-055
export const THANKS = '말해 줘서 고마워요.'
export const CARE_LINE = '이 이야기는 여기까지 해도 괜찮아요. 다른 이야기로 가도 돼요.'

export const DELAY = '답이 늦어요. 내 말은 저장됐어요.' // D-075
export const STOPPED =
  '지금 교수님이 답을 못 하고 있어요. 내 글은 그대로 있어요. 잠시 뒤 다시 와 주세요.'

export const LIMITED = 'MIRU를 더 쓸 수 없어요.' // OV-06
// "내일"이라고 쓰지 않는다: 저장된 글이라 다음 날 다시 열면 거짓이 된다(스펙 32 정한 것 2)
const koreanDate = (day: string) => {
  const [, month, date] = day.split('-').map(Number)
  return `${month}월 ${date}일`
}
// until은 한도가 풀리는 날, keptTo는 대화가 남아 있는 마지막 날. 월 한도는 7일보다 늦게 풀릴 수 있어
// 늘 "그대로 있어요"라고 하면 학생이 믿고 기다리다 쓴 말을 잃는다(D-048)
export const limitedUntil = (until: string, keptTo: string) => {
  const kept = keptTo < until ? `${koreanDate(keptTo)}까지 남아 있어요.` : '그대로 있어요.'
  return `${LIMITED}\n${koreanDate(until)}부터 다시 쓸 수 있어요. 보낸 말은 ${kept}`
}

export const ANSWER_REQUEST =
  '남의 답은 면접에서 설명하기 어려워요. AI로 짠 코드도 직접 설명할 수 있어야 하는 것처럼요.'
export const REASSURE = '평범한 일부터 살펴봐도 괜찮아요.'

export const TAKE_TIME = '오늘 안 떠올라도 괜찮아요. 생각나면 이어서 해요.' // 01 3절 단계 A, 꺼내기 물음 5번째

export const INVITE = '더 떠오르는 게 있으면 편하게 이어 적어 주세요.'
export const SLOT_USED_UP = '이 이야기는 여기까지 해도 괜찮아요. [넘길게요]로 다음으로 가도 돼요.'

const MAX_QUOTE = 40
// 학생 원문을 그대로 보인다. 끝의 문장 부호만 떼고(따옴표 뒤에 말이 이어져서) 길면 자른다
const quote = (text: string) => {
  const chars = [...text.trim().replace(/[\s.!?。？！]+$/, '')]
  return `‘${chars.length > MAX_QUOTE ? `${chars.slice(0, MAX_QUOTE).join('')}…` : chars.join('')}’`
}

export const recapOf = (text: string) =>
  `${quote(text)}라고 하셨죠. 이 이야기를 조금 더 해 볼래요, 다음 이야기로 갈까요?`
export const midRecapOf = (texts: readonly string[]) =>
  `여기까지 들은 말을 모아 볼게요. ${texts.map(quote).join(' · ')}. ${INVITE}`
export const MID_RECAP_SHORT = '짧게 적어도 괜찮아요. 떠올리기 쉬운 쪽을 골라 이어 적어도 돼요.'

// 준비된 보기 물음(D-056, 04_AI설계/03). 보기는 답이 아니라 이야기할 방향이다
export const CHOICES: Record<SlotRole, { text: string; chips: readonly string[] }> = {
  scene: {
    text: '처음 시작할 때, 가장 막혔을 때, 끝났을 때 중 어느 쪽이 떠올리기 쉬워요?',
    chips: ['처음 시작할 때', '가장 막혔을 때', '끝났을 때'],
  },
  action: {
    text: '혼자 한 일, 같이 한 일, 남이 해 준 일 중 어느 쪽부터 말해 볼까요?',
    chips: ['혼자 한 일', '같이 한 일', '남이 해 준 일'],
  },
  thought: {
    text: '그때 시간, 사람, 실력 중에 제일 신경 쓰인 건 어느 쪽이었어요?',
    chips: ['시간', '사람', '실력'],
  },
  meaning: {
    text: '그 뒤에 달라진 게 생각, 습관, 사람 중 어느 쪽에 있어요?',
    chips: ['생각', '습관', '사람'],
  },
}

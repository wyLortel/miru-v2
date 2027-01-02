// 위험한 낱말 목록(BR-312). 낱말은 우영이 정한다(D-049, #151) — AI가 더하거나 빼지 않는다. 이 파일이 원본이다.
// 2027-01-02 우영 확정. 스스로를 해치는 말만 담는다. 놓치는 말과 잘못 걸리는 말은 스펙 26에 있다.
//
//   '죽고 싶'                  띄어쓰기를 지우고 찾는다 — "죽고싶다"도 걸린다. 보통은 이 모양.
//   { keepSpaces: '자살' }     띄어쓰기를 지키고 찾는다 — 짧은 낱말용. 지우면 "혼자 살았어요"에 걸린다.
//
// 비어 있으면 care가 늘 거짓이라 도움 두 줄이 안 나온다 → `node check-deploy.mjs --release`가 실패한다(D-045-5).
export type CareWord = string | { keepSpaces: string }

export const CARE_WORDS: readonly CareWord[] = [
  { keepSpaces: '자살' },

  // '자해' 하나만 적으면 "시간을 투자해서"에 걸린다
  { keepSpaces: '자해하' },
  { keepSpaces: '자해한' },
  { keepSpaces: '자해할' },
  { keepSpaces: '자해했' },
  { keepSpaces: '자해 했' },
  { keepSpaces: '자해해' },
  { keepSpaces: '자해를' },
  { keepSpaces: '자해 충동' },

  '죽고 싶',
  '죽고만 싶',
  '죽어 버리고 싶',
  '죽는 게 나을',
  '죽는 게 낫',
  '죽을 생각',
  '더 이상 살고 싶지 않',
  '더 이상 살기 싫',
  '세상에서 사라지고 싶',

  '목숨을 끊',
  '스스로 목숨',
  '손목을 그었',
  '손목을 그은',
  '손목을 긋',
  '뛰어내리고 싶',
]

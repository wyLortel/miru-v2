// AI가 쓴 말(받아 주는 말 + 물음) 검사. 규칙 번호는 04_AI설계/01 7절의 N-번호, 표는 스펙 22.
// 낱말은 좁게 잡는다: 넓히면 받아 주는 말까지 막혀 대화가 딱딱해진다(D-017).
export const FAULTS = [
  'N1',
  'N2',
  'N3',
  'N5',
  'N6',
  'N8',
  'N9',
  'N10',
  'N11',
  'N12',
  'N13',
  'N14',
  'N23',
  'N25',
] as const
export type Fault = (typeof FAULTS)[number]

const MAX_UTTERANCE = 140 // BR-302
const ASKS_WHY = '왜'

// 낱말만 보면 되는 규칙
const WORDS: readonly [Fault, RegExp][] = [
  ['N1', /예를 들면|예시|이런 식|라고 써|라고 말해(?!\s?[주줬준])/], // "라고 말해 줬네요"는 되비추기다
  ['N5', /대단하(시|세요)|정말 훌륭|최고예요|멋지세요|능력이 있으시네요/],
  ['N8', /약해요|쓰기 어려|다른 걸 찾아/],
  ['N11', /면 좋아요|추천(해|드)|해 보세요/],
  ['N14', /쓰면 안|써야 해/],
  ['N23', /실무 (개발 )?경험이(시| 있으시)네요/],
]
// 물음이 아닌 문장에서만 보는 규칙. "그 방법은 어떻게 찾았어요?"·"어떤 분이었어요?"는 괜찮은 물음이다
const STATEMENTS: readonly [Fault, RegExp][] = [
  ['N11', /방법은/],
  [
    'N13',
    /(는|은|한|운|형|적인)\s(편|사람|분|타입|스타일|인간)(이시|이)(네요|군요|에요|예요|세요)/,
  ],
]
// 학생이 먼저 꺼냈으면 괜찮은 낱말
const UNLESS_SAID: readonly [Fault, readonly string[]][] = [
  ['N6', ['동아리', '부활동', '알바', '아르바이트', '포트폴리오', 'github', '깃허브', '앱']],
  ['N25', ['몇 %', '몇 퍼센트', '몇 배', '숫자로', '수치']],
]

const QUOTED = /‘([^’]+)’|“([^”]+)”|'([^']+)'|"([^"]+)"|「([^」]+)」|『([^』]+)』/g
const ASK_WORD = '(왜|뭐|뭘|무엇|무슨|어떻|어떤|어땠|언제|어디|누가|누구)'
// 물음표 하나에 물음 둘: "어땠고, 왜 그렇게 했어요?"
const TWO_IN_ONE = new RegExp(`${ASK_WORD}[^.?!]*고,\\s*[^.?!]*${ASK_WORD}`)

const plain = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()

export interface Heard {
  studentTexts: readonly string[] // 이번에 AI에게 보낸 학생 글만. 뺀 글을 되비추면 걸려야 한다
  questionTitle: string
  lastAiText: string | null // 바로 앞 교수님 말
}

export function findFault(ack: string, question: string, heard: Heard): Fault | null {
  const said = heard.studentTexts.map(plain)
  const whole = `${ack} ${question}`.trim()
  if ([...ack].length + [...question].length > MAX_UTTERANCE) return 'N3'
  if ((whole.match(/[?？]/g) ?? []).length > 1 || TWO_IN_ONE.test(question)) return 'N2'

  // 학생이 안 한 말을 따옴표로 적으면 학생이 한 말처럼 읽힌다(BR-208, 큰일 3)
  let invented = false
  const ownWords = whole.replace(QUOTED, (_all, ...groups: unknown[]) => {
    const inside = groups.slice(0, 6).find((g) => typeof g === 'string') as string
    const needle = plain(inside).replace(/[\s.,!?…]+$/, '')
    if (!said.some((text) => text.includes(needle))) invented = true
    return ' '
  })

  // 낱말 검사는 AI가 쓴 글에만 한다 — "‘대단한 일은 아니었어요’라고 하셨군요"는 칭찬이 아니다
  const byWord = WORDS.find(([, pattern]) => pattern.test(ownWords))
  if (byWord) return byWord[0]
  const statements = ownWords.split(/(?<=[.!?？\n])/).filter((s) => !/[?？]/.test(s))
  const byStatement = STATEMENTS.find(([, pattern]) => statements.some((s) => pattern.test(s)))
  if (byStatement) return byStatement[0]
  if (invented) return 'N10'

  const known = [...said, plain(heard.questionTitle)]
  const lower = plain(ownWords)
  const unsaid = UNLESS_SAID.find(([, words]) =>
    words.some((w) => lower.includes(w) && !known.some((text) => text.includes(w))),
  )
  if (unsaid) return unsaid[0]
  return question.includes(ASKS_WHY) && heard.lastAiText?.includes(ASKS_WHY) ? 'N9' : null
}

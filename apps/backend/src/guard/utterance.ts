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
  'N17',
  'N23',
  'N25',
  'JA',
] as const
export type Fault = (typeof FAULTS)[number]

const MAX_UTTERANCE = 140 // BR-302
const ASKS_WHY = '왜'

// 아래 두 표는 빈칸을 지운 글에 쓴다(스펙 22 정한 것 5)
// 물음에서도 보는 규칙
const WORDS: readonly [Fault, RegExp][] = [
  [
    'N1',
    /예를들면|이런식|예시(를|로)?(들|드릴|보여줄|보여드릴)|예시답|라고(써|말해)(볼|보면|보는|봐)/,
  ],
  [
    'N5',
    /대단하(시|세요|네요)|대단해요|정말훌륭|훌륭하네요|최고예요|멋지(세요|네요)|능력이있으시네요/,
  ],
  ['N8', /다른걸찾아(볼|보면|보는|봐)/],
  ['N11', /면좋아요|추천(해드|드)|해보세요/],
  ['N23', /실무(개발)?경험이(시|있으시)네요/],
]
// 물음이 아닌 문장에서만 보는 규칙. "에러에 뭐라고 써 있었어요?"·"누가 추천해 줬어요?"는 괜찮은 물음이다
const STATEMENTS: readonly [Fault, RegExp][] = [
  ['N1', /예시(?!코드)|라고써(?!있)|라고말해(?![주줬준])/], // "라고 말해 줬네요"는 되비추기다
  ['N8', /(?<![요예절])약해요|쓰기어려|다른걸찾아/], // 요약해요·예약해요는 아니다
  ['N11', /방법은|추천해(?![주줬준])/],
  ['N14', /쓰면안(?!됐)|써야해/],
]
// 낱말 사이 빈칸이 뜻을 가르는 규칙: "꼼꼼한 사람이네요"는 단정, "끝까지 한 사람이네요"는 한 일이다
const LABEL =
  /(는|은|(?<=[가-힣])한|운|형|적인)\s?(편|사람|분|타입|스타일|인간)(이시|이)(네요|군요|에요|예요|세요)/
// 학생이 먼저 꺼냈으면 괜찮은 낱말
const TOPICS = ['동아리', '부활동', '알바', '아르바이트', '포트폴리오', 'github', '깃허브', '앱'] // N6
const NUMBERS = ['몇%', '몇퍼센트', '몇배', '숫자로', '수치'] // N25

// care 턴에서만 본다. 도움 안내는 코드의 두 줄뿐이다 — AI가 상담 전화를 지어 내면 두 번 나가고 번호가 틀릴 수 있다
const HELP_WORDS = ['상담', '전화'] // N17(04_AI설계/03 5절 care)

// 한국어로 하는 대화다. 실제 AI가 갑자기 일본어로 묻는 일이 있었다(스펙 42 AC-42.14). 한자만으로는 가리지 않는다
const KANA = /[ぁ-ゖァ-ヺー]+/g // JA

const QUOTED = /‘([^’]+)’|“([^”]+)”|'([^']+)'|"([^"]+)"|「([^」]+)」|『([^』]+)』/g
const ASK_WORD = '(왜|뭐|뭘|무엇|무슨|어떻|어떤|어땠|언제|어디|누가|누구)'
// 물음표 하나에 물음 둘: "어땠고, 왜 그렇게 했어요?" 쉼표가 없으면 지난 일의 "-었고"만 본다 —
// "무엇을 보고 어떻게 판단했어요?"는 물음 하나다
// 받침이 ㅆ인 글자 = 지난 일(했·막혔·어려웠…). 있고·-겠고는 지난 일이 아니다
const PAST = Array.from({ length: 399 }, (_, i) => String.fromCharCode(0xac00 + i * 28 + 20))
  .filter((c) => c !== '있' && c !== '겠')
  .join('')
const TWO_IN_ONE = new RegExp(`${ASK_WORD}[^.?!]*고(,|(?<=[${PAST}]고))\\s*[^.?!]*${ASK_WORD}`)

const ASKS = /[?？]/
const squash = (text: string) => text.normalize('NFC').replace(/\s+/g, '').toLowerCase()
const plain = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()

export interface Heard {
  studentTexts: readonly string[] // 이번에 AI에게 보낸 학생 글만. 뺀 글을 되비추면 걸려야 한다
  questionTitle: string
  lastAiText: string | null // 바로 앞 교수님 말
  care?: boolean
}

export function findFault(ack: string, question: string, heard: Heard): Fault | null {
  const said = heard.studentTexts.map(plain)
  const whole = `${ack} ${question}`.trim()
  if ([...ack].length + [...question].length > MAX_UTTERANCE) return 'N3'
  // 받아 주는 말에 물음을 쓰면 턴 종류 판정(물음 글만 봄)을 피해 상한을 빠져나간다(AC-16.3)
  if (ASKS.test(ack)) return 'N2'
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
  const byWord = WORDS.find(([, pattern]) => pattern.test(squash(ownWords)))
  if (byWord) return byWord[0]
  const statements = ownWords.split(/(?<=[.!?？\n])/).filter((s) => !ASKS.test(s))
  const byStatement = STATEMENTS.find(([, pattern]) =>
    statements.some((s) => pattern.test(squash(s))),
  )
  if (byStatement) return byStatement[0]
  if (statements.some((s) => LABEL.test(s))) return 'N13'
  if (invented) return 'N10'

  const known = [...heard.studentTexts, heard.questionTitle]
  const unsaid = (words: readonly string[], form: (text: string) => string) =>
    words.some((w) => form(ownWords).includes(w) && !known.some((text) => form(text).includes(w)))
  const kana = ownWords.normalize('NFC').match(KANA) ?? []
  if (kana.some((run) => !known.some((text) => text.normalize('NFC').includes(run)))) return 'JA'
  if (heard.care && unsaid(HELP_WORDS, squash)) return 'N17'
  if (unsaid(TOPICS, plain)) return 'N6'
  if (unsaid(NUMBERS, squash)) return 'N25'
  return question.includes(ASKS_WHY) && heard.lastAiText?.includes(ASKS_WHY) ? 'N9' : null
}

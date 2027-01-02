import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  cardText,
  changesOf,
  coreCards,
  deleteDay,
  destinationOf,
  isFirstVisit,
  pickSeason,
  restingTalks,
  ROAD,
  SEASONS,
  startCard,
  TOTAL_QUESTIONS,
  type CardState,
  type QuestionRow,
} from './roadmap'

const client = join(import.meta.dirname, '..')
const STATES: CardState[] = ['시작 전', '이야기 중', '저장됨', '클리어', '클리어·고쳐 씀']

const CORE = [
  'why_japan',
  'why_engineer',
  'engineer_vision',
  'job_hunting_axis',
  'learning_struggle',
  'choice_in_assignment',
  'gakuchika',
  'strength',
]
const row = (code: string, over: Partial<QuestionRow> = {}): QuestionRow => ({
  code,
  title: `${code}?`,
  area: 'A',
  core: CORE.includes(code),
  road_order: CORE.includes(code) ? CORE.indexOf(code) + 1 : null,
  card_state: '시작 전',
  filled: 0,
  total: 4,
  drafts_left: 0,
  resting: false,
  ...over,
})
// 일부러 길 순서와 다르게 섞고 핵심이 아닌 문항을 넣는다
const rows = (over: Record<string, Partial<QuestionRow>> = {}) =>
  [...[...CORE].reverse(), 'bug_handling'].map((c) => row(c, over[c]))

describe('로드맵 규칙 (docs/spec/19-roadmap.md)', () => {
  it('[AC-19.1] 핵심 문항만 추천 길 순서로 카드가 된다', () => {
    expect(coreCards(rows()).map((c) => c.code)).toEqual(CORE)
  })

  it('[AC-19.1] 화면의 짧은 이름은 서버 문항 파일의 핵심 8문항과 코드·길 번호·전체 수가 맞다', () => {
    const file = readFileSync(join(client, '../backend/src/catalog/questions.v1.ts'), 'utf8')
    const entries = file.split(/\n {4}\{\n/).slice(1)
    const road = entries
      .map((e) => [/code: '(\w+)'/.exec(e)?.[1], Number(/road: (\d)/.exec(e)?.[1])] as const)
      .filter(([, n]) => n > 0)
      .sort((a, b) => a[1] - b[1])
      .map(([code]) => code)
    expect(road).toEqual(Object.keys(ROAD))
    expect(entries).toHaveLength(TOTAL_QUESTIONS)
  })

  it('[AC-19.2] 카드 상태 다섯 가지의 글자가 모두 다르고, 저장됨은 완료 전이라고 말한다', () => {
    const texts = STATES.map((card_state) => cardText(row('why_japan', { card_state, filled: 2 })))
    expect(new Set(texts.map((t) => `${t.label} ${t.sub}`)).size).toBe(5)
    expect(texts.map((t) => t.label)).toEqual([
      '시작 전',
      '이야기 중 2/4',
      '저장됨',
      '클리어',
      '클리어',
    ])
    expect(texts[2].sub).toBe('2/4칸 · 완료 전')
    expect(texts[4].sub).toBe('2/4칸 · 고쳐 씀')
  })

  it('[AC-19.3] 쉬는 대화가 생겨도 상태 글자는 그대로이고 누르는 말만 이어 타기가 된다', () => {
    for (const card_state of STATES.slice(1)) {
      const q = row('why_japan', { card_state, filled: 3 })
      const rest = cardText({ ...q, resting: true })
      expect(rest.label).toBe(cardText(q).label)
      expect(rest.sub).toBe(cardText(q).sub)
      expect(rest.go).toBe('이어 타기')
    }
  })

  it('[AC-19.4] 처음 골라진 카드는 이어서 하기 문항이다', () => {
    expect(startCard(rows(), 'learning_struggle')).toBe('learning_struggle')
  })

  it('[AC-19.4] 이어서 할 문항이 핵심이 아니거나 없으면 길에서 처음 만나는 시작 전 문항이다', () => {
    const r = rows({ why_japan: { card_state: '클리어' } })
    expect(startCard(r, 'bug_handling')).toBe('why_engineer')
    expect(startCard(rows(), null)).toBe('why_japan')
  })

  it('[AC-19.4] 시작 전 문항이 하나도 없으면 ①이다', () => {
    const all = Object.fromEntries(CORE.map((c) => [c, { card_state: '클리어' as const }]))
    expect(startCard(rows(all), 'bug_handling')).toBe('why_japan')
  })

  it('[AC-19.7] 첫 방문은 모든 문항이 시작 전일 때뿐이다 — 핵심 밖에서 이야기했어도 첫 방문이 아니다', () => {
    expect(isFirstVisit(rows())).toBe(true)
    expect(isFirstVisit(rows({ bug_handling: { card_state: '이야기 중' } }))).toBe(false)
  })

  it('[AC-19.6] 지워지는 날짜는 expires_at 바로 앞의 한국 날짜다(12월 30일 0시 → 12월 29일 밤 12시)', () => {
    expect(deleteDay('2026-12-29T15:00:00.000Z')).toBe('12월 29일(화)')
    // 해가 바뀌는 밤
    expect(deleteDay('2026-12-31T15:00:00.000Z')).toBe('12월 31일(목)')
  })

  it('[AC-19.6] 쉬는 대화는 핵심이 아니어도 지워지는 순서대로 나온다', () => {
    const r = rows({
      why_engineer: { resting: true, expires_at: '2026-12-31T15:00:00.000Z' },
      bug_handling: { resting: true, expires_at: '2026-12-29T15:00:00.000Z' },
    })
    expect(restingTalks(r).map((q) => q.code)).toEqual(['bug_handling', 'why_engineer'])
  })

  it('[AC-19.9] 무작위 값에 따라 계절 넷이 모두 나온다', () => {
    expect([0, 0.25, 0.5, 0.999].map((n) => pickSeason(() => n))).toEqual([...SEASONS])
  })

  it('[AC-19.14] 앞서 본 상태와 다를 때만 저장·클리어 순간이다', () => {
    const before = rows({ gakuchika: { card_state: '저장됨' }, strength: { card_state: '클리어' } })
    const after = rows({
      why_japan: { card_state: '저장됨' },
      gakuchika: { card_state: '클리어' },
      strength: { card_state: '클리어·고쳐 씀' },
    })
    expect(changesOf(before, after)).toEqual([
      { code: 'why_japan', kind: 'saved' },
      { code: 'gakuchika', kind: 'cleared' },
    ])
    // 처음 읽은 것은 비교할 앞이 없다 — 예전에 클리어한 카드가 들어올 때마다 뒤집히지 않는다
    expect(changesOf(undefined, after)).toEqual([])
    // 클리어에서 다시 작성 중으로 돌아간 것은 "저장했어요"가 아니다
    expect(changesOf(after, rows({ gakuchika: { card_state: '저장됨' } }))).toEqual([])
  })

  it('[AC-19.16] 저장됨·클리어는 내 답변으로, 쉬는 대화가 있으면 늘 대화로 간다', () => {
    expect(STATES.map((card_state) => destinationOf(row('strength', { card_state })))).toEqual([
      'talk',
      'talk',
      'answer',
      'answer',
      'answer',
    ])
    for (const card_state of STATES)
      expect(destinationOf(row('strength', { card_state, resting: true }))).toBe('talk')
  })
})

describe('로드맵 색과 스타일', () => {
  const read = (p: string) => readFileSync(join(client, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const over = (top: number[], bottom: number[], a: number) =>
    top.map((v, i) => v * a + bottom[i] * (1 - a))
  const lum = (c: number[]) => {
    const [r, g, b] = c.map((v) => {
      const s = v / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a: number[], b: number[]) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
    return (x + 0.05) / (y + 0.05)
  }

  it('[AC-19.10] 계절 4종의 글자는 모두 4.5 이상 대비가 난다', () => {
    const tokens = read('app/tokens.css')
    for (const season of SEASONS) {
      const block = tokens.match(new RegExp(`\\[data-season=${season}\\]\\s*\\{([^}]*)\\}`))?.[1]
      expect(block, season).toBeDefined()
      const t = (name: string) => {
        const hex = block!.match(new RegExp(`--rm-${name}:\\s*(#[0-9a-f]{6})`))?.[1]
        expect(hex, `${season} ${name}`).toBeDefined()
        return rgb(hex!)
      }
      const white = [255, 255, 255]
      const pairs: [string, number[], number[]][] = [
        ['본문/판', t('tx'), t('card1')],
        ['보조/판', t('tx2'), t('card1')],
        ['보조/안내판', t('tx2'), t('deck')],
        ['이야기 중/판', t('talk'), t('card1')],
        ['강조/판', t('accent'), t('card1')],
        ['강조/안내판', t('accent'), t('deck')],
        ['고른 카드 본문', white, t('on1')],
        ['고른 카드 보조', t('ontx2'), t('on1')],
        ['탑승 버튼 위', t('gotx'), t('go1')],
        ['탑승 버튼 아래', t('gotx'), t('go2')],
        ['추천 길 띠', t('bytx'), t('by')],
        ['질문 리스트 띠', white, t('bb')],
        // 배너 글자판: 판 색 80%가 가장 밝은 하늘(흰색) 위에 놓인 때
        ['배너 글자판', t('tx2'), over(t('deck'), white, 0.8)],
      ]
      for (const [name, a, b] of pairs)
        expect(contrast(a, b), `${season} ${name}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('[AC-19.13] 움직임 줄이기면 꽃잎·낙엽·눈을 그리지 않는다', () => {
    expect(read('app/roadmap/roadmap.css')).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.rm-fx \{\s*display: none;/,
    )
  })

  it('[AC-19.17] 로드맵 CSS의 선택자는 모두 rm- 클래스로 시작한다', () => {
    const css = read('app/roadmap/roadmap.css').replace(
      /@keyframes\s+rm-[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g,
      '',
    )
    expect(css).not.toMatch(/@keyframes/)
    const selectors = [...css.matchAll(/([^{}]+)\{/g)]
      .map((m) => m[1].trim())
      .filter((s) => !s.startsWith('@'))
      .flatMap((s) => s.split(/,(?![^(]*\))/))
      .map((s) => s.trim())
    expect(selectors.length).toBeGreaterThan(50)
    for (const s of selectors) expect(s).toMatch(/^\.rm-/)
  })
})

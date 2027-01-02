// 시기 파일 · 점 값 · 선 계산(스펙 25) — 순수 함수 표 시험
import { describe, expect, it } from 'vitest'
import { segmentsOf, sortPoints, type PlacedPoint } from '../src/graph/line'
import { PERIODS, recallFirst, type PeriodCode } from '../src/graph/periods.v1'
import { parsePoint, pointText, toLevel, type Level } from '../src/graph/point'

const at = (
  sceneId: string,
  period: PeriodCode,
  height: Level | null,
  createdAt = 0,
): PlacedPoint => ({ sceneId, period, height, createdAt })

describe('시기 파일', () => {
  it('[AC-25.1] 시기는 14개이고 이름과 순서가 정한 그대로다', () => {
    expect(PERIODS.map((p) => p.label)).toEqual([
      '초등학교',
      '중학교',
      '고1',
      '고2',
      '고3',
      '대학 1-1',
      '대학 1-2',
      '대학 2-1',
      '대학 2-2',
      '대학 3-1',
      '대학 3-2',
      '군 복무·휴학',
      '일했던 때',
      '지금',
    ])
  })

  // 코드는 잠긴 글 안에 저장된다. 이 표가 깨지면 이미 저장된 장면이 시기를 잃는다
  it('[AC-25.1] 시기 코드는 고정된 값이다', () => {
    expect(PERIODS.map((p) => p.code)).toEqual([
      'elementary',
      'middle',
      'high_1',
      'high_2',
      'high_3',
      'univ_1_1',
      'univ_1_2',
      'univ_2_1',
      'univ_2_2',
      'univ_3_1',
      'univ_3_2',
      'service_leave',
      'work',
      'now',
    ])
  })

  it('[AC-25.13] 첫 물음은 시기 묶음마다 하나다', () => {
    const univ = '그 무렵 제일 기다려지던 시간은 언제였어요?'
    const high = '그 무렵 자주 같이 있던 사람은 누구였어요?'
    const before = '그때 자주 가던 곳 중에 떠오르는 데가 있어요?'
    const other = '그 무렵 하루 중 마음이 좀 움직이던 때가 있었어요?'
    expect(PERIODS.map((p) => recallFirst(p.code))).toEqual([
      ...[before, before],
      ...[high, high, high],
      ...[univ, univ, univ, univ, univ, univ],
      ...[other, other],
      univ,
    ])
  })
})

describe('점 값', () => {
  it('[AC-25.15] 높이는 1~5 정수와 null만 지나간다', () => {
    for (const ok of [1, 2, 3, 4, 5, null]) expect(toLevel(ok)).toBe(ok)
    for (const bad of [0, 6, 2.5, -1, NaN, '3', '', true, undefined, {}]) {
      expect(() => toLevel(bad), String(bad)).toThrow(RangeError)
    }
  })

  it('[AC-25.15] 점은 시기 코드와 높이 두 칸으로 적히고 그대로 돌아온다', () => {
    expect(JSON.parse(pointText({ period: 'high_2', height: null }))).toEqual({
      p: 'high_2',
      h: null,
    })
    for (const p of [
      { period: 'now', height: 5 },
      { period: 'elementary', height: null },
    ] as const) {
      expect(parsePoint(pointText(p))).toEqual(p)
    }
  })

  it('[AC-25.15] 모르는 시기·높이나 깨진 글은 받은 값을 말하지 않고 실패한다', () => {
    for (const bad of [
      '비밀문장',
      '{"p":"비밀문장","h":1}',
      '{"p":"now","h":9}',
      '{"p":"now"}',
      'null',
    ]) {
      let message = ''
      try {
        parsePoint(bad)
      } catch (e) {
        message = (e as Error).message
      }
      expect(message, bad).not.toBe('')
      expect(message).not.toContain('비밀문장')
    }
  })
})

describe('점의 순서와 선', () => {
  it('[AC-25.5] 시기 파일 순서 → 만든 시각 → 장면 번호로 놓고 받은 배열은 바꾸지 않는다', () => {
    const input = [
      at('d', 'now', 1, 1),
      at('c', 'high_1', 2, 9),
      at('b', 'high_1', 3, 5),
      at('a', 'high_1', 4, 9),
      at('e', 'elementary', 5, 99),
    ]
    const before = [...input]
    expect(sortPoints(input).map((p) => p.sceneId)).toEqual(['e', 'b', 'a', 'c', 'd'])
    expect(input).toEqual(before)
  })

  it.each([
    [1, 5, 'up'],
    [2, 3, 'up'],
    [5, 1, 'down'],
    [3, 2, 'down'],
    [3, 3, 'same'],
  ] as const)('[AC-25.6] 이웃한 두 점 → 상승·하락·변화 없음 (%i → %i = %s)', (a, b, dir) => {
    expect(segmentsOf([at('x', 'high_1', a), at('y', 'high_2', b)])).toEqual([
      { from: 'x', to: 'y', dir },
    ])
  })

  it('[AC-25.6] 높이를 고르지 않은 점은 건너뛰고 앞뒤 점을 잇는다', () => {
    const points = [
      at('a', 'middle', null),
      at('b', 'high_1', 2),
      at('c', 'high_2', null),
      at('d', 'high_3', 4),
      at('e', 'now', 4),
    ]
    expect(segmentsOf(points)).toEqual([
      { from: 'b', to: 'd', dir: 'up' },
      { from: 'd', to: 'e', dir: 'same' },
    ])
    expect(segmentsOf([])).toEqual([])
    expect(segmentsOf([at('b', 'high_1', 2), at('c', 'high_2', null)])).toEqual([])
  })
})

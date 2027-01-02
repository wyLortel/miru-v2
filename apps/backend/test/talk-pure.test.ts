// 대화 열기의 순수 함수(스펙 20): 지워지는 시각과 첫마디. DB 없이 표로 본다.
import { describe, expect, it } from 'vitest'
import { cutoffFor, expiresAt, isExpired } from '../src/cleanup/expiry'
import { resumeLine, type ResumeDraft } from '../src/talk/resumeLine'

const kst = (s: string) => Date.parse(`${s}+09:00`)

describe('7일 만료', () => {
  const TABLE = [
    ['낮에 말함', '2026-12-22T14:00:00', '2026-12-30T00:00:00'],
    ['그날 0시 정각', '2026-12-22T00:00:00', '2026-12-30T00:00:00'],
    ['그날 마지막 1ms', '2026-12-22T23:59:59.999', '2026-12-30T00:00:00'],
    ['다음 날 0시 정각', '2026-12-23T00:00:00', '2026-12-31T00:00:00'],
    ['UTC로는 전날인 아침 8시', '2026-12-22T08:00:00', '2026-12-30T00:00:00'],
    ['해를 넘김', '2026-12-28T20:00:00', '2027-01-05T00:00:00'],
    ['윤년 2월을 넘김', '2028-02-25T10:00:00', '2028-03-04T00:00:00'],
  ] as const

  it.each(TABLE)('[AC-20.4] expiresAt — 마지막 말이 %s이면 지워지는 시각', (_n, last, end) => {
    expect(new Date(expiresAt(kst(last))).toISOString()).toBe(new Date(kst(end)).toISOString())
  })

  // SQL은 cutoffFor로, 화면에 알리는 날짜는 expiresAt으로 정한다. 둘이 1ms라도 어긋나면
  // 아직 남았다고 알린 대화가 지워진다
  it.each(TABLE)('[I10] SQL의 기준과 알린 시각이 1ms도 어긋나지 않는다 — %s', (_n, last, end) => {
    const at = kst(last)
    for (const now of [at, kst(end) - 1, kst(end), kst(end) + 1]) {
      expect(at < cutoffFor(now), String(now - kst(end))).toBe(isExpired(at, now))
    }
    expect(at < cutoffFor(kst(end) - 1)).toBe(false)
    expect(at < cutoffFor(kst(end))).toBe(true)
  })
})

describe('이어 하기 첫마디 (DC-29)', () => {
  const SLOTS = [
    { key: 'trigger', label: '계기' },
    { key: 'action', label: '내가 한 일' },
    { key: 'reason', label: '선택한 이유' },
  ] as const
  // 배열 순서 = 담긴 순서
  const d = (slotKey: string, text: string, excluded = false): ResumeDraft => ({
    slotKey,
    text,
    excluded,
  })

  it('[AC-20.11] 칸 이름은 칸 순서로, 원문은 가장 늦게 담긴 것으로 만든다', () => {
    const drafts = [d('action', '표를 직접 그려 봤어요'), d('trigger', '수업에서 봤어요')]
    expect(resumeLine(drafts, SLOTS)).toBe(
      "지난번에는 계기, 내가 한 일까지 이야기했어요. 마지막에 '수업에서 봤어요'라고 했어요.",
    )
  })

  it('[AC-20.12] 따옴표 안 글은 초안 원문과 글자까지 같다', () => {
    const text = " 선생님이 '해 봐'라고…\n그래서  했어요!? $& "
    expect(resumeLine([d('trigger', text)], SLOTS)).toBe(
      `지난번에는 계기까지 이야기했어요. 마지막에 '${text}'라고 했어요.`,
    )
  })

  it('[AC-20.12] 60자까지는 원문을 넣고 61자부터는 자르지 않고 칸 이름만 말한다', () => {
    // 그림글자는 코드 포인트 하나지만 length는 2다
    const sixty = '가'.repeat(59) + '😀'
    expect(resumeLine([d('trigger', sixty)], SLOTS)).toContain(`'${sixty}'`)
    expect(resumeLine([d('trigger', sixty + '가')], SLOTS)).toBe(
      '지난번에는 계기까지 이야기했어요.',
    )
  })

  it('[AC-20.12] 첫마디는 위험한 낱말이 든 원문을 되읽지 않고 칸 이름만 말한다', () => {
    const words = ['가짜낱말']
    const only = '지난번에는 계기, 내가 한 일까지 이야기했어요.'
    for (const heavy of ['가짜낱말 생각이 났어요', '가짜.. 낱말이었어요']) {
      const drafts = [d('trigger', '수업에서 봤어요'), d('action', heavy)]
      // 앞의 괜찮은 말을 대신 인용하지도 않는다
      expect(resumeLine(drafts, SLOTS, words)).toBe(only)
    }
    // 마지막 말이 괜찮으면 그대로 인용한다
    const fine = [d('trigger', '가짜낱말 생각이 났어요'), d('action', '표를 그려 봤어요')]
    expect(resumeLine(fine, SLOTS, words)).toBe(`${only} 마지막에 '표를 그려 봤어요'라고 했어요.`)
  })

  it('[AC-20.12] 칸에서 뺀 문장은 첫마디에 나오지 않고 그 칸 이름도 빠진다', () => {
    const drafts = [d('trigger', '남긴 말'), d('action', '넘긴 말', true)]
    expect(resumeLine(drafts, SLOTS)).toBe(
      "지난번에는 계기까지 이야기했어요. 마지막에 '남긴 말'라고 했어요.",
    )
    expect(resumeLine([d('action', '넘긴 말', true)], SLOTS)).toBeNull()
  })

  it('[AC-20.11] 초안이 없으면 첫마디가 없다', () => {
    expect(resumeLine([], SLOTS)).toBeNull()
  })
})

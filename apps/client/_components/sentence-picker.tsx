'use client'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useState } from 'react'

const sentences = [
  { id: 's1', text: '팀이 발표했어요.' },
  { id: 's2', text: '저는 순서만 바꿨어요.' },
]

const savedAnswer = '제가 자료를 모았어요'

//selectedIds 선택된 id목록
//useState<string[]>([]) 스트링 배열이 오고 초기값은 빈 배열

export function SentencePicker() {
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [isHidden, setIsHidden] = useState(false)

  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      //prev.includes(id) 배열에 특정 값이 있는지 확인하는 함수
      const isSelected = prev.includes(id)
      //이미 선택 되있는건 선택해제
      if (isSelected) {
        return prev.filter((x) => x !== id)
      }
      //안되잇는건추가
      return [...prev, id]
    })
  }

  //미리보기에서 보여줄 문장 = 원문중에서 체크된 것만
  const previewSentences = sentences.filter((s) => selectedIds.includes(s.id))

  if (isHidden) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-lg bg-surface-faint px-4 py-6">
        <p className="text-lg">무슨 일을 왜 했는지 말해 보세요</p>
        <Button variant="outline" onClick={() => setIsHidden(false)}>
          다시보기
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-8">
      <ul className="flex flex-col gap-2">
        {sentences.map((sentence) => (
          <li
            key={sentence.id}
            className="flex items-center gap-3 rounded-lg border border-line px-4 py-3"
          >
            <Checkbox
              id={sentence.id}
              checked={selectedIds.includes(sentence.id)}
              onCheckedChange={() => toggle(sentence.id)}
            />
            <label htmlFor={sentence.id}>{sentence.text}</label>
          </li>
        ))}
      </ul>
      {/* 내 답변 미리보기 */}
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-fg-mute">내 답변 미리보기</h2>
        <div className="rounded-lg bg-surface-faint px-4 py-3">
          {previewSentences.length === 0 ? (
            <p className="text-fg-mute">남길 문장을 하나 이상 골라주세요</p>
          ) : (
            previewSentences.map((s) => <p key={s.id}>{s.text}</p>)
          )}
        </div>

        {/* 가리기 버튼 */}
        <Button
          className="self-start"
          disabled={selectedIds.length === 0}
          onClick={() => setIsHidden(true)}
        >
          가리고 말하기
        </Button>
      </section>
      {/* 기존답변 */}
      <section className="flex flex-col gap2">
        <h2 className="text-sm font-medium text-fg-mute">기존답변</h2>
        <p className="rounded-lg border border-dashed border-input-line px-4 py-3">{savedAnswer}</p>
      </section>
    </div>
  )
}

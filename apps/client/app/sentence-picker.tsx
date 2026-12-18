'use client'

import { Checkbox } from '@/components/ui/checkbox'
import { useState } from 'react'

const sentences = [
  { id: 's1', text: '팀이 발표했어요.' },
  { id: 's2', text: '저는 순서만 바꿨어요.' },
]

//selectedIds 선택된 id목록
//useState<string[]>([]) 스트링 배열이 오고 초기값은 빈 배열

export function SentencePicker() {
  const [selectedIds, setSelectedIds] = useState<string[]>([])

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

  return (
    <ul className="flex flex-col gap-2">
      {sentences.map((sentence) => (
        <li
          key={sentence.id}
          className="flex items-center gap-3 rounded-lg border border-zinc-200 px-4 py-3"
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
  )
}

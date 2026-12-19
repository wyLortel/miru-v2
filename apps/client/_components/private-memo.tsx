'use client'

import { useState } from 'react'

import { Textarea } from '@/components/ui/textarea'

// 가상 개인 글: 공용 PC 시험용 입력란
// 브라우저 저장소(localStorage 등)에 저장하지 않음 → 화면이 내려가면 함께 사라짐
export function PrivateMemo() {
  const [text, setText] = useState('')
  return (
    <section className="flex flex-col gap-2">
      <label htmlFor="private-memo" className="text-sm font-medium text-zinc-500">
        가상 메모 (저장되지 않아요)
      </label>
      <Textarea
        id="private-memo"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="여기에 쓴 내용은 로그아웃하거나 계정이 바뀌면 지워져요"
      />
    </section>
  )
}

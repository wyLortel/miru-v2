// 토큰 견본 (#103) — docs/design/kit.html과 나란히 열어 색·글자·여백·부품 모양을 비교한다(DK-01).
// 값은 쓰지 않고 토큰 이름만 쓴다(harness:check tokens).
import preview from '../../.storybook/preview'

import { Badge } from './badge'
import { Button } from './button'
import { Card, CardContent, CardHeader, CardTitle } from './card'
import { Input } from './input'
import { Textarea } from './textarea'

const COLORS = [
  ['--c-primary-50', '선택 배경'],
  ['--c-primary-100', '옅은 테두리'],
  ['--c-primary-200', '포커스 안쪽'],
  ['--c-primary-600', '주 버튼 · 링크'],
  ['--c-primary-700', 'hover · 파랑 글자'],
  ['--c-primary-800', '누를 때'],
  ['--c-gray-25', '옅은 칸 바탕'],
  ['--c-gray-50', 'MIRU 말풍선'],
  ['--c-gray-100', '칩'],
  ['--c-gray-200', '선 · 카드 테두리'],
  ['--c-gray-300', '선(강)'],
  ['--c-input-line', '입력 테두리(UI 3:1)'],
  ['--c-gray-500', '가장 흐린 글자'],
  ['--c-gray-600', '설명 글'],
  ['--c-gray-700', '보조 본문'],
  ['--c-gray-900', '본문'],
  ['--c-success', '성공'],
  ['--c-warning', '경고'],
  ['--c-danger', '위험(탈퇴 하나)'],
  ['--c-info', '안내'],
] as const

const SIZES = [
  'fs-12',
  'fs-13',
  'fs-14',
  'fs-15',
  'fs-16',
  'fs-17',
  'fs-18',
  'fs-20',
  'fs-24',
  'fs-28',
  'fs-30',
] as const
const SPACES = ['sp-1', 'sp-2', 'sp-3', 'sp-4', 'sp-5', 'sp-6', 'sp-8', 'sp-10', 'sp-12', 'sp-16']

function Sheet() {
  return (
    <div className="flex max-w-(--content-wide) flex-col gap-10 p-6 text-fg">
      <section className="flex flex-col gap-3">
        <h2 className="text-fs-18 font-bold">색</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {COLORS.map(([name, use]) => (
            <div key={name} className="flex items-center gap-3">
              <span
                aria-hidden
                className="size-10 shrink-0 rounded-md border border-line"
                style={{ background: `var(${name})` }}
              />
              <span className="flex flex-col">
                <code className="text-fs-13">{name}</code>
                <span className="text-fs-13 text-fg-3">{use}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-fs-18 font-bold">글자 크기 (rem)</h2>
        {SIZES.map((s) => (
          <p key={s} style={{ fontSize: `var(--${s})` }}>
            <code className="mr-3 text-fs-13 text-fg-mute">--{s}</code>
            자기분석은 내 말로 남겨요
          </p>
        ))}
        <p className="hw-title">
          MIRU와 자기분석 시작하기 <span className="text-fs-13">(.hw-title)</span>
        </p>
        <p className="hw-label">질문 리스트</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-fs-18 font-bold">여백 (4px 기반)</h2>
        {SPACES.map((s) => (
          <div key={s} className="flex items-center gap-3">
            <code className="w-16 text-fs-13 text-fg-mute">--{s}</code>
            <span
              aria-hidden
              className="h-3 rounded-sm bg-primary-200"
              style={{ width: `var(--${s})` }}
            />
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-fs-18 font-bold">부품</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button>여기까지 정리하기</Button>
          <Button variant="outline">대화로 돌아가기</Button>
          <Button variant="secondary">다른 칸으로 옮기기</Button>
          <Button variant="link">자세히 보기</Button>
          <Button variant="ghost">취소</Button>
          <Button disabled>저장하기</Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm">작은 버튼</Button>
          <Button size="lg">큰 버튼</Button>
          <Button variant="destructive">탈퇴하기</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="chip" size="chip">
            기억이 안 나요
          </Button>
          <Button variant="chip" size="chip">
            다르게 물어봐요
          </Button>
          <Button variant="chip" size="chip" aria-disabled>
            넘길게요
          </Button>
          <Button variant="chip" size="chip">
            그만할게요
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">시작 전</Badge>
          <Badge variant="secondary">저장됨</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button aria-disabled>고른 0문장 저장하기</Button>
          <Button variant="outline" className="max-w-40">
            탈퇴하고 모두 지우기 전에 한 번 더 확인하기
          </Button>
        </div>
        <div className="grid max-w-(--content) gap-3">
          <Input placeholder="한 줄 입력" aria-label="한 줄 입력" />
          <Input aria-invalid placeholder="오류 입력" aria-label="오류 입력" />
          <Textarea placeholder="여러 줄 입력" aria-label="여러 줄 입력" />
        </div>
        <Card className="max-w-(--content)">
          <CardHeader>
            <CardTitle>12. 팀에 기여한 경험을 말씀해 주세요.</CardTitle>
          </CardHeader>
          <CardContent className="text-fg-2">
            내 글이 있는 곳만 카드로 묶어요(키트 4절).
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

const meta = preview.meta({
  title: 'Design/Tokens',
  component: Sheet,
  parameters: { layout: 'fullscreen' },
})

export const 견본 = meta.story({})

// 클래스 합치기 — MIRU 토큰 이름을 알려 준 cn (#103).
// 왜: cn(=tailwind-merge 규칙)은 처음 보는 `text-fs-15`를 글자 **색**으로 보고 앞의 `text-primary-foreground`를 지운다.
// 그러면 주 버튼 글자가 흰색이 아니게 된다(대비 5.68 → 2.96, 키트 1-6 위반). globals.css @theme에 이름을 더하면 여기에도 더한다.
import { createCn } from 'cn/config'

const FONT_SIZES = [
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
]

export const cn = createCn({
  extend: {
    classGroups: {
      'font-size': [{ text: FONT_SIZES }],
      rounded: [{ rounded: ['field', 'banner', 'card'] }],
      shadow: [{ shadow: ['card', 'float', 'modal'] }],
    },
  },
})

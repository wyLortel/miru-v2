import type { ReactNode } from 'react'

// 안내 페이지의 손그림(시안 sc15.html의 symbol 묶음). 모두 장식이라 읽는 도구에는 글자만 간다.
// 앱 화면의 겹밑줄은 _components/hand-underline.tsx — 여기 것은 한 번 그려지고 칠판 위에서 색이 바뀐다(D-066-4)
const PATHS = {
  circle: {
    viewBox: '0 0 200 70',
    d: [
      'M30 11 C 82 1, 168 5, 191 24 C 207 40, 184 60, 128 64 C 78 68, 20 61, 9 43 C 0 27, 22 11, 66 7 C 98 4, 126 6, 142 9',
      'M152 6 C 182 12, 202 30, 189 47 C 176 63, 118 70, 68 64 C 28 59, 3 47, 8 31 C 13 17, 42 7, 92 5',
    ],
  },
  under: {
    viewBox: '0 0 200 20',
    d: [
      'M3 6 C 50 2, 110 1.5, 150 4 C 172 5, 188 6, 197 3',
      'M14 15 C 62 11, 120 12, 160 13 C 176 13, 186 14, 193 11.5',
    ],
  },
  strike: { viewBox: '0 0 200 20', d: ['M2 12 C 40 7, 80 13, 120 8 S 180 11, 198 6'] },
} as const

export function Mark({
  kind,
  children,
  stars = [],
}: {
  kind: keyof typeof PATHS
  children: ReactNode
  stars?: readonly ('s1' | 's2' | 's3')[]
}) {
  const { viewBox, d } = PATHS[kind]
  return (
    // 지움 줄은 처음부터 그어져 있다 — 그려지는 것은 동그라미·밑줄만(15 문서 4-4)
    <span className={`lp-mk lp-mk--${kind}${kind === 'strike' ? '' : ' lp-draw'}`}>
      {children}
      <svg aria-hidden="true" focusable="false" viewBox={viewBox} preserveAspectRatio="none">
        {d.map((path) => (
          <path key={path} pathLength={1} d={path} />
        ))}
      </svg>
      {stars.map((s) => (
        <svg
          key={s}
          className={`lp-star ${s}`}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M12 2.8 L13.9 9.4 L21 9.6 L15.3 13.7 L17.6 20.6 L12 16.4 L6.3 20.7 L8.6 13.8 L3 9.5 L10.1 9.3 Z" />
        </svg>
      ))}
    </span>
  )
}

// 하지 않는 것 아이콘의 빗금
export function Struck({ children }: { children: ReactNode }) {
  return (
    <span className="lp-strike">
      {children}
      <svg className="s" viewBox="0 0 42 42" aria-hidden="true" focusable="false">
        <path d="M4 38 C 14 26, 26 16, 38 4" />
      </svg>
    </span>
  )
}

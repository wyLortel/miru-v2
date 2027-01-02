'use client'

import { useState, type CSSProperties, type ReactNode, type Ref } from 'react'

import type { Season } from '@/lib/roadmap'

// 계절 배너. 그림은 scripts/roadmap/build-scenes.mjs가 시안에서 만든 층별 파일이고, 그 계절 것만 내려받는다.
// 움직이는 것(구름·차단기·등·전철·문)만 따로 겹친다. 모두 장식이라 읽는 도구에는 글자판만 간다.
const XING = { pc: 120, m: 860 } // 건널목 x (그림 좌표, 스크립트의 LAYOUTS와 같다)
const FALLING: Partial<Record<Season, { cls: string; pc: number; m: number }>> = {
  spring: { cls: 'rm-petal', pc: 20, m: 8 },
  autumn: { cls: 'rm-leaf', pc: 20, m: 8 },
  winter: { cls: 'rm-snow', pc: 46, m: 16 },
}

function Layer({ name, className }: { name: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 정적 내보내기(D-070)라 next/image 최적화를 못 쓴다
    <img src={`/img/roadmap/${name}.svg`} alt="" className={className} draggable={false} />
  )
}

function Falling({ season, layout }: { season: Season; layout: 'pc' | 'm' }) {
  const kind = FALLING[season]
  const [pieces] = useState(() =>
    Array.from({ length: kind?.[layout] ?? 0 }, () => {
      const r = Math.random
      const snow = season === 'winter'
      return {
        '--rm-x': `${r() * 100}%`,
        '--rm-s': `${snow ? 2 + r() * 3.2 : 6 + r() * 6}px`,
        '--rm-d': `${snow ? 8 + r() * 8 : 9 + r() * 7}s`,
        '--rm-dl': `${-r() * 16}s`,
        '--rm-dx': `${(r() - 0.35) * 180}px`,
        '--rm-r': `${r() * 360}deg`,
        '--rm-o': 0.55 + r() * 0.45,
      } as CSSProperties
    }),
  )
  if (!kind) return null
  return (
    <div className={`rm-fx ${kind.cls}`} aria-hidden="true">
      {pieces.map((style, i) => (
        <i key={i} style={style} />
      ))}
    </div>
  )
}

export function Banner({
  season,
  layout,
  stageRef,
  trainRef,
  children,
}: {
  season: Season
  layout: 'pc' | 'm'
  stageRef: Ref<HTMLDivElement>
  trainRef: Ref<HTMLDivElement>
  children: ReactNode
}) {
  return (
    <div className="rm-banner">
      <div
        ref={stageRef}
        className="rm-stage"
        aria-hidden="true"
        style={{ '--rm-xing-x': XING[layout] } as CSSProperties}
      >
        <Layer name={`${season}-sky`} />
        <Layer name={`${season}-clouds`} className="rm-cloud" />
        <Layer name={`${season}-far-${layout}`} />
        <span className="rm-lamp" style={{ '--rm-dx': -17 } as CSSProperties} />
        <span className="rm-lamp" style={{ '--rm-dx': 17 } as CSSProperties} />
        <Layer name="arm" className="rm-arm" />
        <Layer name={`${season}-rail`} />
        <div ref={trainRef} className="rm-train">
          <div className="rm-sway">
            <Layer name={`${season}-train`} />
            <span className="rm-door" />
          </div>
        </div>
        <Layer name={`${season}-front`} />
      </div>
      <Falling key={season} season={season} layout={layout} />
      {children}
    </div>
  )
}

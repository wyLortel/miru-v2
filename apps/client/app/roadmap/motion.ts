// 로드맵의 움직임 — 시안 sc05.html의 runTo·guide·board·clear를 옮겼다. 위치를 재서 DOM을 직접 만지는 일만 여기 둔다.
// 애니메이션 라이브러리를 쓰지 않는다(08 1절 "작은 rAF 하나"). 움직임 줄이기면 모두 바로 끝난다(AC-19.13).

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

// 보이면 바로, 가려져 있으면(로그인 확인 중) 보이는 때에 한 번 부른다. 돌려주는 함수로 그만둔다
export function whenShown(el: HTMLElement, run: () => void) {
  const shown = () => el.getClientRects().length > 0
  if (shown()) {
    run()
    return () => {}
  }
  const watch = new ResizeObserver(() => {
    if (!shown()) return
    watch.disconnect()
    run()
  })
  watch.observe(el)
  return () => watch.disconnect()
}

const DOOR = 270 // 앞 차량 가운데 문의 x (그림 좌표)
const SCENE_W = 1200

// 전철을 고른 카드 위로 보낸다: 부드럽게 출발하고 미끄러지듯 선다(감쇠 스프링)
export class TrainRunner {
  private x = 0 // 그림 좌표
  private v = 0
  private raf = 0
  private done: (() => void) | null = null

  constructor(
    private stage: HTMLElement,
    private train: HTMLElement,
    private board: HTMLElement,
  ) {}

  private put(x: number) {
    this.x = x
    this.train.style.transform = `translateX(${(x * this.stage.clientWidth) / SCENE_W}px)`
  }

  private finish() {
    cancelAnimationFrame(this.raf)
    this.v = 0
    this.board.classList.remove('rm-moving')
    this.done?.()
    this.done = null
  }

  stop() {
    this.finish()
  }

  // card의 가운데에 문을 맞춘다
  runTo(card: HTMLElement, instant: boolean): Promise<void> {
    const s = this.stage.getBoundingClientRect()
    const c = card.getBoundingClientRect()
    const target = ((c.left + c.width / 2 - s.left) * SCENE_W) / s.width - DOOR
    this.finish()
    if (instant || reducedMotion()) {
      this.put(target)
      return Promise.resolve()
    }
    this.board.classList.add('rm-moving')
    return new Promise((resolve) => {
      this.done = resolve
      let last = performance.now()
      const step = (now: number) => {
        const dt = Math.min(40, now - last) / 16.7
        last = now
        const dx = target - this.x
        this.v = (this.v + dx * 0.05 * dt) * Math.pow(0.6, dt)
        this.v = Math.max(-24, Math.min(24, this.v))
        this.put(this.x + this.v * dt)
        if (Math.abs(dx) < 0.5 && Math.abs(this.v) < 0.1) {
          this.put(target)
          this.finish()
          return
        }
        this.raf = requestAnimationFrame(step)
      }
      this.raf = requestAnimationFrame(step)
    })
  }
}

// 연결선: "여기서 출발" → 고른 카드 윗변. 카드 폭이 바뀐 뒤에 부른다
export function drawGuide(board: HTMLElement, card: HTMLElement, animate: boolean) {
  const path = board.querySelector<SVGPathElement>('.rm-guide path')
  const dot = board.querySelector<SVGCircleElement>('.rm-guide circle')
  const track = board.querySelector('.rm-track')
  const here = board.querySelector('.rm-here')
  if (!path || !dot || !track || !here) return () => {}
  const b = board.getBoundingClientRect()
  const c = card.getBoundingClientRect()
  const y = track.getBoundingClientRect().top - b.top + 15
  const sx = here.getBoundingClientRect().right - b.left + 2
  const cx = Math.max(sx + 14, Math.min(c.left - b.left + c.width / 2, b.width - 30))
  path.setAttribute(
    'd',
    `M${sx} ${y} H${cx - 10} Q${cx} ${y} ${cx} ${y + 10} V${c.top - b.top - 1}`,
  )
  const len = path.getTotalLength()
  const dotAt = (l: number) => {
    const p = path.getPointAtLength(l)
    dot.setAttribute('cx', `${p.x}`)
    dot.setAttribute('cy', `${p.y}`)
  }
  if (!animate || reducedMotion()) {
    path.style.strokeDasharray = ''
    path.style.strokeDashoffset = ''
    dotAt(len)
    return () => {}
  }
  path.style.strokeDasharray = `${len}`
  const t0 = performance.now()
  let raf = 0
  const step = (t: number) => {
    const k = Math.min(1, Math.max(0, (t - t0) / 560))
    const e = 1 - Math.pow(1 - k, 3)
    path.style.strokeDashoffset = `${len * (1 - e)}`
    dotAt(len * e)
    if (k < 1) raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
  return () => cancelAnimationFrame(raf)
}

export function hideGuide(board: HTMLElement) {
  const path = board.querySelector<SVGPathElement>('.rm-guide path')
  if (path) path.style.strokeDasharray = '0 99999'
  board.querySelector('.rm-guide circle')?.setAttribute('cx', '-20')
}

// 탑승: 문이 열리고 → 카드가 떠오르고 → 고른 카드 색 원이 화면을 덮는다
export async function playBoarding(root: HTMLElement, from: HTMLElement) {
  if (reducedMotion()) return
  const door = root.querySelector('.rm-door')
  const board = root.querySelector('.rm-board')
  const wipe = document.createElement('div')
  wipe.className = 'rm-wipe'
  board?.classList.add('rm-boarding')
  door?.classList.add('rm-open')
  try {
    await wait(380)
    from.animate([{ transform: 'none' }, { transform: 'translateY(-8px) scale(1.02)' }], {
      duration: 260,
      easing: 'ease-out',
    })
    await wait(140)
    const r = from.getBoundingClientRect()
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    const radius = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy))
    root.appendChild(wipe)
    wipe.animate(
      [
        { clipPath: `circle(0px at ${cx}px ${cy}px)` },
        { clipPath: `circle(${radius}px at ${cx}px ${cy}px)` },
      ],
      { duration: 480, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' },
    )
    // .finished를 기다리지 않는다. 컴퓨터가 바쁘면 브라우저가 그림을 몇 초씩 시작하지 않아(pending) 타도 넘어가지 않았다(#222)
    await wait(480)
  } finally {
    // 화면이 바뀌지 않았으면 덮은 색을 걷는다
    setTimeout(() => {
      wipe.remove()
      board?.classList.remove('rm-boarding')
      door?.classList.remove('rm-open')
    }, 420)
  }
}

// 저장은 빛 쓸림만, 클리어는 글자판 뒤집기 + 정차역 + 배지(1초 안, AC-19.14)
export async function playMoment(card: HTMLElement, kind: 'saved' | 'cleared', before: string) {
  if (reducedMotion()) return
  card.animate([{ backgroundPosition: '120% 0' }, { backgroundPosition: '-40% 0' }], {
    duration: 700,
    pseudoElement: '::after',
    easing: 'ease-in-out',
  })
  if (kind === 'saved') return
  const flap = card.querySelector<HTMLElement>('.rm-fl')
  card
    .querySelectorAll('.rm-c-stops > i')
    .forEach((el, i) =>
      el.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 200, delay: i * 60 }),
    )
  card
    .querySelector('.rm-c-ok')
    ?.animate(
      [
        { transform: 'scale(0) rotate(-30deg)' },
        { transform: 'scale(1.35) rotate(0)', offset: 0.6 },
        { transform: 'scale(1)' },
      ],
      { duration: 420, easing: 'cubic-bezier(.3,1.5,.5,1)' },
    )
  if (!flap) return
  // 앞 상태 글자는 CSS가 data 속성에서 읽는다 — React가 그린 글자를 직접 바꾸지 않는다
  flap.dataset.before = before
  await flap.animate([{ transform: 'rotateX(0)' }, { transform: 'rotateX(-90deg)' }], {
    duration: 120,
    easing: 'ease-in',
  }).finished
  delete flap.dataset.before
  flap.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0)' }], {
    duration: 160,
    easing: 'ease-out',
  })
}

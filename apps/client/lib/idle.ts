// OV-01 15분 무활동 시계 — docs/spec/09-idle-logout.md
// 공용 PC에서 자리를 뜬 학생의 글을 다음 사람이 보지 않게(D-024, SC-DC3).
// React와 떼어 두어 가짜 시계로 13분 경고·15분 끝·탭끼리 공유를 시험한다.

// 탭끼리 공유하는 것은 이 숫자 하나뿐이다(epoch ms, 학생 글 없음 — BR-108·Q18).
// 메모리가 아니라 localStorage라서 탭을 다 닫아도 남는다 → 다음 사람이 새 탭을 열 때 검사가 돈다(BR-108 최종 점검)
export const IDLE_KEY = 'miru.lastActive'
export const WARN_AFTER_MS = 13 * 60_000
export const LOGOUT_AFTER_MS = 15 * 60_000
// 마우스 움직임처럼 잦은 활동은 1초에 한 번만 쓴다(1초 오차는 15분에 영향 없음)
const WRITE_EVERY_MS = 1_000
const TICK_MS = 1_000

export type IdleStorage = Pick<Storage, 'getItem' | 'setItem'>
export type IdleStatus =
  { phase: 'active' } | { phase: 'warning'; remainingMs: number } | { phase: 'expired' }
// strong: 키·클릭·터치·[계속하기] — 경고도 닫는다
// weak: 마우스 움직임·스크롤 — 경고 전에만 활동(스펙 09 "정한 것" 3, 지나가는 사람이 스쳐도 가린 글이 안 보이게)
export type Activity = 'strong' | 'weak'

function readLastActive(storage: IdleStorage): number | null {
  let raw: string | null
  try {
    raw = storage.getItem(IDLE_KEY)
  } catch {
    return null // 저장소가 막혔으면 없는 것과 같다 → 끝난 시계(안전한 쪽)
  }
  // 숫자만 받는다. Number('')=0·Number('12e')=NaN 같은 틈을 막으려 글자부터 본다
  if (raw === null || !/^\d+$/.test(raw)) return null
  return Number(raw)
}

// AC-1.3: 없음·숫자 아님·미래(시계를 되돌렸거나 손댄 값)·15분 지남 = 끝남
export function idleStatus(now: number, last: number | null): IdleStatus {
  if (last === null || last > now) return { phase: 'expired' }
  const idle = now - last
  if (idle >= LOGOUT_AFTER_MS) return { phase: 'expired' }
  if (idle >= WARN_AFTER_MS) return { phase: 'warning', remainingMs: LOGOUT_AFTER_MS - idle }
  return { phase: 'active' }
}

export function isIdleExpired(storage: IdleStorage, now: number): boolean {
  return idleStatus(now, readLastActive(storage)).phase === 'expired'
}

function write(storage: IdleStorage, now: number) {
  try {
    storage.setItem(IDLE_KEY, String(now))
  } catch {
    // 못 쓰면 시계가 끝난 채로 남는다 → 로그아웃 쪽으로 넘어진다
  }
}

// 시계를 새로 거는 곳: 로그인 시작 버튼, SC-03 처음 가입 동의 성공(스펙 09 AC-1.4·"정한 것" 1).
// 로그아웃한 브라우저의 값은 오래됐거나(204 로그아웃) 401의 Clear-Site-Data로 지워져 있어,
// 안 걸면 로그인 직후 `/`에서 곧장 로그아웃된다. 게스트 창은 처음부터 값이 없다
export function startIdleClock(storage: IdleStorage, now: number) {
  write(storage, now)
}

// 브라우저에서 부르는 편의 함수(SC-01·SC-02)
export function startIdleClockNow() {
  if (typeof localStorage === 'undefined') return
  startIdleClock(localStorage, Date.now())
}

// SC-03 동의 성공 뒤(스펙 09 "정한 것" 1, 2027-01-01 리뷰 뒤 우영).
// signup: 방금 Google 로그인한 사람(가입 대기는 10분뿐) → 다시 건다.
// renew: 이미 있던 세션이다. 앞 학생이 새 판 동의 화면에 두고 떠났을 수 있어 끝난 시계는 되살리지 않는다 —
// 읽는 학생은 그 화면의 활동(useIdleActivity)이 시계를 살려 둔다
export function startIdleClockAfterConsent(
  mode: 'signup' | 'renew',
  storage: IdleStorage,
  now: number,
) {
  if (mode === 'signup') startIdleClock(storage, now)
}

// AC-2.5: "1분 52초". 0초 전에는 올림 — 창이 떠 있는데 "0분 00초"로 보이지 않게
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}분 ${String(total % 60).padStart(2, '0')}초`
}

type WatcherDeps = {
  storage: IdleStorage
  now: () => number
  onStatus: (s: IdleStatus) => void
  // 15분 — 한 번만 부른다
  onExpire: () => void
}

// 탭 하나에서 1초마다 공유 숫자를 읽어 단계를 정한다. 다른 탭의 활동도 같은 숫자로 보인다(AC-1.5) —
// 탭끼리 따로 알리지 않는다
export class IdleWatcher {
  private status: IdleStatus = { phase: 'active' }
  private timer: ReturnType<typeof setInterval> | null = null
  private lastWrite = 0
  private expired = false

  constructor(private deps: WatcherDeps) {}

  start() {
    if (this.timer) return
    this.tick()
    this.timer = setInterval(() => this.tick(), TICK_MS)
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  getStatus = () => this.status

  activity(kind: Activity) {
    const now = this.deps.now()
    // 저장소의 지금 값으로 판단한다(다른 탭이 이미 되돌렸을 수 있다)
    const current = idleStatus(now, readLastActive(this.deps.storage))
    // AC-1.4: 끝난 시계는 되살리지 않는다 — 다음 사람이 마우스를 건드려 앞 학생의 시계를 되돌리지 않게
    if (current.phase === 'expired') return
    // AC-2.4: 경고 중에는 키·클릭·터치만
    if (current.phase === 'warning' && kind === 'weak') return
    if (kind === 'weak' && now - this.lastWrite < WRITE_EVERY_MS) return

    write(this.deps.storage, now)
    this.lastWrite = now
    // 경고를 누른 즉시 닫는다(다음 초를 기다리지 않음)
    if (this.status.phase !== 'active') this.tick()
  }

  private tick() {
    if (this.expired) return
    const next = idleStatus(this.deps.now(), readLastActive(this.deps.storage))
    const changed =
      next.phase !== this.status.phase ||
      (next.phase === 'warning' &&
        this.status.phase === 'warning' &&
        next.remainingMs !== this.status.remainingMs)
    this.status = next
    if (changed) this.deps.onStatus(next)
    if (next.phase === 'expired') {
      this.expired = true
      this.stop()
      this.deps.onExpire()
    }
  }
}

// 공용 PC 보호: 브라우저에 이미 도착한 개인 화면을 언제 가리고 언제 열지 정하는 상태 관리
// React와 분리해 두어 테스트에서 늦은 응답·다른 탭 로그아웃을 재현할 수 있음

// consent: 동의서 판이 지금 판인지(API-05, D-074-6). outdated면 SC-03 새 판 동의로(needs-consent)
export type Me = { loggedIn: true; consent: 'current' | 'outdated'; csrfToken: string }
export type MeResult = { status: 'authenticated'; me: Me } | { status: 'unauthenticated' }
export type LogoutResult = 'ok' | 'expired' | 'failed'

// phase
// - checking: 본인 확인 중 (가림)
// - hidden: 탭이 숨겨졌거나 페이지를 떠남 (가림, 돌아오면 다시 확인)
// - ready: 본인 확인 완료 (보임)
// - error: 확인 실패·네트워크 오류 (가림 유지, 다시 확인 버튼)
// - signed-out: 로그인 필요 (개인 화면 제거)
// - needs-consent: 로그인은 됐지만 동의서 판이 옛것 (개인 화면 제거, /consent로 — docs/spec/06 AC-4.1)
// - logging-out / logout-failed: 로그아웃 중 / 실패 (가림)
export type Phase =
  | 'checking'
  | 'hidden'
  | 'ready'
  | 'error'
  | 'signed-out'
  | 'needs-consent'
  | 'logging-out'
  | 'logout-failed'

export type GuardState = {
  phase: Phase
  // 마지막으로 확인된 접속. null이면 개인 화면을 아예 그리지 않음
  // 값이 바뀌면(다른 접속) 화면을 새로 만들어 이전 입력을 버림
  me: Me | null
  // signed-out일 때 이유: 사용 중 만료 / 직접 로그아웃 / 15분 무활동 자동 로그아웃(스펙 09) / 처음부터 로그인 안 됨
  reason: 'expired' | 'logged-out' | 'auto' | 'none'
}

// reason 'auto' = 15분 자동 로그아웃 — 받은 탭도 SC-02 자동 문구로(스펙 09 AC-3.4)
export type AuthMessage = { type: 'logout'; reason?: 'auto' } | { type: 'session-changed' }

export type GuardDeps = {
  fetchMe: (signal: AbortSignal) => Promise<MeResult>
  postLogout: (csrfToken: string) => Promise<LogoutResult>
  // 다른 탭에 알리기 (BroadcastChannel)
  broadcast: (message: AuthMessage) => void
  // 이전 계정의 임시 데이터 지우기 + 진행 중인 요청 취소 (React Query 캐시 등)
  resetData: () => void
  // 15분 무활동 시계가 끝났나(localStorage `miru.lastActive`, lib/idle.ts). 열 때·돌아올 때 개인 화면보다 먼저 본다(스펙 09 AC-4.1).
  // 선택 인자로 두지 않는다 — 빠뜨리면 조용히 보호가 꺼진다
  idleExpired: () => boolean
}

// AuthGate가 어디로 보낼지. 그리기 때 잡아 둔 값이 아니라 가드의 지금 상태로 정한다 —
// 동의 뒤 '/'로 돌아와 verify()가 막 checking을 넣었는데 옛 needs-consent로 다시 보내지 않게(#110 리뷰 [1])
export function redirectTarget(state: GuardState): string | null {
  if (state.phase === 'needs-consent') return '/consent'
  // 로그아웃·쓰던 중 만료는 SC-02(09 SC-02·OV-03, 스펙 08 AC-5.1·5.2). 처음부터 로그인 안 한 사람만 SC-01
  if (state.phase === 'signed-out') {
    if (state.reason === 'expired') return '/logged-out?state=expired'
    if (state.reason === 'auto') return '/logged-out?state=auto'
    if (state.reason === 'logged-out') return '/logged-out'
    return '/login'
  }
  return null
}

export const INITIAL_STATE: GuardState = { phase: 'checking', me: null, reason: 'none' }

export class AuthGuard {
  private state: GuardState = INITIAL_STATE
  private listeners = new Set<() => void>()
  // 확인 요청마다 새 번호. 화면에서만 쓰는 번호이며 세션 번호와 무관
  private requestNo = 0
  private inflight: AbortController | null = null

  constructor(private deps: GuardDeps) {}

  // useSyncExternalStore용
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getState = () => this.state

  private set(next: Partial<GuardState>) {
    this.state = { ...this.state, ...next }
    this.listeners.forEach((l) => l())
  }

  // 진행 중인 확인 요청을 취소하고, 늦게 와도 버리도록 번호를 올림
  private cancelInflight() {
    this.requestNo++
    this.inflight?.abort()
    this.inflight = null
  }

  // 이전 계정 흔적 제거: 개인 화면을 내리고(입력 버림) 임시 데이터 삭제
  private dropAccount(phase: Phase, reason: GuardState['reason']) {
    this.cancelInflight()
    this.deps.resetData()
    this.set({ phase, me: null, reason })
  }

  // 가린 상태로 /me를 다시 확인. 성공해야만 ready
  verify = async () => {
    if (this.state.phase === 'logging-out') return

    // 15분 시계를 /me보다 먼저 읽는다 — 처음 열 때·뒤로 가기 복원·탭 복귀 모두 여기를 지난다(스펙 09 AC-4.1·4.3)
    const idleExpired = this.deps.idleExpired()
    this.cancelInflight()
    const no = this.requestNo
    const controller = new AbortController()
    this.inflight = controller
    this.set({ phase: 'checking' })

    let result: MeResult
    try {
      result = await this.deps.fetchMe(controller.signal)
    } catch {
      if (no !== this.requestNo) return // 더 새로운 확인이 있으면 무시
      this.inflight = null
      this.set({ phase: 'error' }) // 가림 유지
      return
    }

    // 이전 번호의 응답은 늦게 도착해도 버림
    if (no !== this.requestNo) return
    this.inflight = null

    const previous = this.state.me

    // 응답을 기다리는 사이에 15분이 지났을 수 있어 한 번 더 본다 — 느린 /me 뒤에 앞 학생 화면을 열지 않게(#114 리뷰 [1])
    const expired = idleExpired || this.deps.idleExpired()

    // 시계가 끝났으면 개인 화면을 만들지 않고 로그아웃한다. /me는 위조 방지 값만 받으려고 불렀다(학생 글 없음, 스펙 09 "정한 것" 4).
    // 다른 탭의 자동 로그아웃 알림으로 온 확인이면 알림을 되돌려 보내지 않는다(탭끼리 핑퐁, #114 리뷰 [5])
    if (expired && result.status === 'authenticated') {
      this.signOutIdle(result.me.csrfToken, this.state.reason !== 'auto')
      return
    }

    if (result.status === 'unauthenticated') {
      // 쓰던 중 끊김 = 만료(시계가 끝났으면 자동 로그아웃). 다른 탭 알림으로 비운 뒤라면 그 이유를 잇는다(receive가 남김).
      // 처음부터 로그인 안 한 사람은 시계가 끝나 있어도 SC-01(스펙 09 AC-4.2)
      const reason = previous
        ? expired
          ? 'auto'
          : 'expired'
        : this.state.reason === 'logged-out' || this.state.reason === 'auto'
          ? this.state.reason
          : 'none'
      this.dropAccount('signed-out', reason)
      if (previous) this.deps.broadcast({ type: 'logout' })
      return
    }

    // 새 판에 동의하기 전에는 쓰지 않는다(D-074-6). 숨긴 채 그려 두면 안쪽 화면이 개인 자료를 불러오므로
    // me를 비워 아예 그리지 않는다. 같은 세션이라 다른 탭에 알릴 것은 없다(다른 탭도 다음 확인에서 같은 답을 받는다)
    if (result.me.consent !== 'current') {
      this.dropAccount('needs-consent', 'none')
      return
    }

    if (previous?.csrfToken !== result.me.csrfToken) {
      // 다른 접속(계정 변경, 재로그인) → 이전 데이터 지우고 새로 시작
      if (previous) this.deps.resetData()
      this.set({ phase: 'ready', me: result.me, reason: 'none' })
      this.deps.broadcast({ type: 'session-changed' })
      return
    }

    this.set({ phase: 'ready' })
  }

  // 페이지를 떠나거나 탭이 숨겨질 때: 바로 가림 (입력은 유지, 돌아오면 다시 확인)
  hide = () => {
    if (this.state.phase === 'ready' || this.state.phase === 'checking') {
      this.cancelInflight()
      this.set({ phase: 'hidden' })
    }
  }

  // 다른 탭에서 온 알림
  receive = (message: AuthMessage) => {
    if (message.type === 'logout') {
      // 다른 탭에서 로그아웃 → 이 탭의 입력·데이터도 즉시 버리고 다시 확인
      // 행선지를 기억해 둔다: 확인 결과가 401이면 이 탭도 SC-02로(스펙 08 AC-5.4, D-015 안내를 어느 탭에서든).
      // 자동 로그아웃이면 자동 문구로(스펙 09 AC-3.4)
      this.dropAccount('checking', message.reason === 'auto' ? 'auto' : 'logged-out')
    }
    void this.verify()
  }

  // 15분 무활동(스펙 09 AC-3.1). 직접 로그아웃과 달리 서버 응답을 기다리지 않는다(AC-3.2) —
  // 자리를 뜬 사람은 실패 화면을 볼 수 없다. 서버가 못 끊으면 [모든 기기 로그아웃]·서버 유휴 2시간이 뒷그물(D-041)
  autoLogout = () => {
    const me = this.state.me
    if (!me) return
    this.signOutIdle(me.csrfToken, true)
  }

  // 지우기 → 알리기 → 서버에 요청(기다리지 않음) 순서. 응답은 버린다: 늦게 "실패"가 와도 되돌리지 않는다(BR-112)
  private signOutIdle(csrfToken: string, announce: boolean) {
    this.dropAccount('signed-out', 'auto')
    if (announce) this.deps.broadcast({ type: 'logout', reason: 'auto' })
    void this.deps.postLogout(csrfToken).catch(() => {})
  }

  logout = async () => {
    const me = this.state.me
    if (!me) return

    this.cancelInflight()
    this.set({ phase: 'logging-out' }) // 누르는 즉시 가림
    const result = await this.deps.postLogout(me.csrfToken)
    // 기다리는 사이 자동 로그아웃(15분)이 먼저 끝냈으면 늦은 결과로 되돌리지 않는다(#114 리뷰 [4])
    if (this.state.phase !== 'logging-out') return

    // expired = 이미 서버에서 끊긴 접속 → 로그아웃된 것과 같음
    if (result === 'ok' || result === 'expired') {
      this.dropAccount('signed-out', 'logged-out')
      this.deps.broadcast({ type: 'logout' })
      return
    }
    // 실패하면 완료로 표시하지 않음
    this.set({ phase: 'logout-failed' })
  }

  // 로그아웃 실패 화면에서 돌아가기: 다시 본인 확인 후 열기
  cancelLogout = () => {
    if (this.state.phase === 'logout-failed') void this.verify()
  }
}

'use client'

import { useSearchParams } from 'next/navigation'
import { Alert, AlertDescription } from '../../components/ui/alert'

//백엔드가 /login?error=코드 로 보내주는 에러코드별 안내문구
const ERROR_MESSAGES: Record<string, string> = {
  google_not_configured: '지금은 Google 로그인을 사용할 수 없어요. 잠시 후 다시 시도해 주세요.',
  google_cancelled: 'Google 로그인을 취소했어요. 다시 로그인하려면 버튼을 눌러 주세요.',
  google_invalid_state: '로그인 요청이 만료됐거나 이미 사용됐어요. 처음부터 다시 시도해 주세요.',
  session_expired: '오랫동안 사용하지 않아 로그아웃됐어요. 다시 로그인해 주세요.',
  google_verification_failed: 'Google 계정을 확인하지 못했어요. 다시 시도해 주세요.',
  // 처음 온 계정: 가입 동의 화면(#109) 전까지 새 계정을 만들지 않는다(D-074). 다시 눌러도 같으니 재시도를 권하지 않는다
  // SC-03에서 가입 대기 10분이 지나 동의가 401(docs/spec/06 AC-2.2·4.2). 문구는 AI 제안(원본에 없음)
  signup_expired: '가입 확인 시간이 지났어요. 처음부터 다시 로그인해 주세요.',
  // 허용 목록에 없는 계정(docs/spec/07 AC-4.1) — 09 SC-01 "테스트 참여자 아님" 문구 그대로.
  // [다른 Google 계정으로 시작하기]는 SC-01 화면 이슈(#113)
  not_invited: '아직 테스트 참여자만 쓸 수 있어요. 참여하고 싶으면 만드는 사람에게 말해 주세요.',
  signup_not_ready: '아직 새 계정을 만들 수 없어요. 이미 쓰던 Google 계정으로 로그인해 주세요.',
}

//모르는 코드가 오면 보여줄 기본문구
const DEFAULT_MESSAGE = '로그인하지 못했어요. 다시 시도해 주세요.'

// 정적 내보내기(D-070-2)에서는 요청 때만 아는 주소 쿼리를 서버에서 읽을 수 없다 → 브라우저에서 읽는다.
// useSearchParams를 쓰는 곳은 page의 Suspense 안에 있어야 빌드가 나머지 화면을 미리 그릴 수 있다.
export function LoginError() {
  // 같은 이름이 여러 번 와도(?error=a&error=b) get은 첫 번째만 준다
  const code = useSearchParams().get('error')
  if (!code) return null

  return (
    <Alert variant="destructive">
      <AlertDescription>{ERROR_MESSAGES[code] ?? DEFAULT_MESSAGE}</AlertDescription>
    </Alert>
  )
}

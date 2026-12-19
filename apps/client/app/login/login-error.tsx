import { Alert, AlertDescription } from '../../components/ui/alert'

//백엔드가 /login?error=코드 로 보내주는 에러코드별 안내문구
const ERROR_MESSAGES: Record<string, string> = {
  google_not_configured: '지금은 Google 로그인을 사용할 수 없어요. 잠시 후 다시 시도해 주세요.',
  google_cancelled: 'Google 로그인을 취소했어요. 다시 로그인하려면 버튼을 눌러 주세요.',
  google_invalid_state: '로그인 요청이 만료됐거나 이미 사용됐어요. 처음부터 다시 시도해 주세요.',
  session_expired: '오랫동안 사용하지 않아 로그아웃됐어요. 다시 로그인해 주세요.',
  google_verification_failed: 'Google 계정을 확인하지 못했어요. 다시 시도해 주세요.',
}

//모르는 코드가 오면 보여줄 기본문구
const DEFAULT_MESSAGE = '로그인하지 못했어요. 다시 시도해 주세요.'

//searchParams는 Promise라서 await로 꺼내야함
//주소 쿼리는 요청할때만 알수있는 값이라 page에서 Suspense로 감싸서 사용
export async function LoginError({ searchParams }: Pick<PageProps<'/login'>, 'searchParams'>) {
  const { error } = await searchParams

  //?error=a&error=b 처럼 여러개면 배열로 오니까 첫번째만 사용
  const code = Array.isArray(error) ? error[0] : error
  if (!code) return null

  return (
    <Alert variant="destructive">
      <AlertDescription>{ERROR_MESSAGES[code] ?? DEFAULT_MESSAGE}</AlertDescription>
    </Alert>
  )
}

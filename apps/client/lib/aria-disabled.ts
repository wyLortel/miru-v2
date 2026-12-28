// aria-disabled 버튼 지키기 (#103 독립 리뷰 [1])
// 키트 4절은 꺼진 버튼을 `aria-disabled`로 둔다(포커스가 남아 화면 읽기가 "꺼짐"을 알려 줌).
// 하지만 진짜 button이라 Tab → Enter·Space를 누르면 onClick이 돈다 → 생각 중 두 번 보내기·"넘길게요" 잠금이 깨진다.
// 그래서 aria-disabled면 눌러도 아무 일도 하지 않게 한다(서버의 같은 client_send_id가 두 번째 방어선, DC-30).
type Handler<E> = ((event: E) => void) | undefined

export function blockWhenAriaDisabled<E extends { preventDefault(): void }>(
  ariaDisabled: boolean | 'true' | 'false' | undefined,
  onClick: Handler<E>,
): Handler<E> {
  if (ariaDisabled !== true && ariaDisabled !== 'true') return onClick
  return (event) => {
    event.preventDefault()
  }
}

import { useSyncExternalStore } from 'react'

// 폭에 따라 그리는 것이나 동작이 달라질 때만 쓴다(SC-05·SC-06). 모양만 다르면 CSS로 한다
const MOBILE = '(max-width: 767.98px)' // design-system 기준점 768

export function useMobile() {
  return useSyncExternalStore(
    (notify) => {
      const m = matchMedia(MOBILE)
      m.addEventListener('change', notify)
      return () => m.removeEventListener('change', notify)
    },
    () => matchMedia(MOBILE).matches,
    () => false,
  )
}

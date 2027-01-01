import { AboutScreen } from './about-screen'

export const metadata = {
  title: '자기분석이란? · MIRU',
  description: '일본 신졸 채용에서 자기분석이 왜 중요한지, 무엇을 어떻게 꺼내는지 알려 드려요.',
}

// SC-15 — 로그인 전에도 여는 안내(docs/spec/15-about-ask.md)
export default function Page() {
  return <AboutScreen />
}

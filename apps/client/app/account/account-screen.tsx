'use client'

import { useAuth } from '@/_components/auth-gate'

import { AccountView } from './account-view'

// [모든 기기에서 로그아웃]은 헤더 [로그아웃]과 같은 가드 흐름(누르면 가림 → 204·401이면 SC-02, 실패면 [다시 시도]) — AC-12.3
export function AccountScreen() {
  const { logoutAll } = useAuth()
  return <AccountView onLogoutAll={logoutAll} />
}

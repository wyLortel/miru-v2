'use client'

import { Button } from '@/components/ui/button'
import { useAuth } from './auth-gate'

export function LogoutButton() {
  const { logout } = useAuth()
  return (
    <Button variant="outline" size="sm" onClick={logout}>
      로그아웃
    </Button>
  )
}

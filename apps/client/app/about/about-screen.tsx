'use client'

import { PublicShell } from '@/_components/app-shell'
import { PublicGate } from '@/_components/auth-gate'

import { AboutView } from './about-view'

// 로그인 여부는 헤더와 시작 버튼만 바꾼다. 글은 확인을 기다리지 않는다(AC-15.1·15.4)
export function AboutScreen() {
  return (
    <PublicGate>
      {({ viewer, logout }) => (
        <PublicShell viewer={viewer} onLogout={logout}>
          <AboutView viewer={viewer} />
        </PublicShell>
      )}
    </PublicGate>
  )
}

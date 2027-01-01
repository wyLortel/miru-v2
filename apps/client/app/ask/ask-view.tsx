import { MessageSquare } from 'lucide-react'
import Link from 'next/link'

import { Page } from '@/_components/app-shell'
import { Button } from '@/components/ui/button'
import { mailHref } from '@/lib/contact'
import { ACCOUNT_HREF } from '@/lib/nav'

// SC-16 1:1 문의 그리기 부품 — docs/spec/15-about-ask.md, 시안 docs/design/app/sc16.html.
// 입력 칸이 없다: 학생 글을 받지 않고 요청 번호만 받는다(BR-514, D-048-2).
export function AskView({ email }: { email: string | null }) {
  const href = mailHref(email)
  return (
    <Page width="narrow">
      <article className="mx-auto max-w-170">
        <h1 className="mb-5 hw-title text-fg">1:1 문의</h1>
        <p className="text-fs-16 leading-7 text-fg-2">
          궁금한 점이나 고장 난 곳이 있으면 MIRU를 만드는 사람(지금은 같은 학과 학생 우영 1명)에게
          메일로 알려 주세요.
        </p>

        <section
          aria-labelledby="ask-mail"
          className="mt-5 rounded-card border border-line bg-background p-6 shadow-card max-md:p-4"
        >
          <h2 id="ask-mail" className="mb-1.5 text-fs-18 leading-(--lh-tight) font-bold text-fg">
            메일로 문의하기
          </h2>
          <p className="text-fs-16 text-fg-2">
            받는 곳: <span className="text-fs-14 text-fg-3">{email ?? '아직 정하지 않았어요'}</span>
          </p>
          <ul className="mt-3 list-disc pl-5 text-fg-2">
            <li>내 답변이나 대화 글은 메일에 붙이지 말아 주세요.</li>
            <li>
              오류 화면에 <b>요청 번호</b>가 보이면 그 번호만 적어 주세요. 화면 캡처는 보내지 않아도
              돼요.
            </li>
          </ul>
          <div className="mt-4">
            {href ? (
              <Button asChild className="min-h-11">
                <a href={href}>
                  <MessageSquare aria-hidden="true" />
                  메일 쓰기
                </a>
              </Button>
            ) : (
              <Button disabled className="min-h-11">
                <MessageSquare aria-hidden="true" />
                메일 쓰기
              </Button>
            )}
          </div>
        </section>

        <h2 className="mt-6 mb-2 text-fs-18 leading-(--lh-tight) font-bold text-fg">
          메일 없이 바로 할 수 있는 것
        </h2>
        {/* 시안의 "AI 이용 동의 켜고 끄기"는 뺐다 — 끄기가 없다(D-074, AC-15.14) */}
        <p className="text-fs-16 leading-7 text-fg-2">
          모든 기기에서 로그아웃, 탈퇴와 전체 삭제는{' '}
          <Link
            href={ACCOUNT_HREF}
            className="whitespace-nowrap text-primary-700 underline underline-offset-2"
          >
            내 계정
          </Link>
          에서 바로 할 수 있어요.
        </p>
      </article>
    </Page>
  )
}

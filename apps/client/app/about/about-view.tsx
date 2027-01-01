'use client'

import {
  ArrowRight,
  Book,
  Building2,
  ChartLine,
  CircleQuestionMark,
  Columns2,
  Flag,
  GraduationCap,
  Hash,
  Heart,
  Info,
  Languages,
  LayoutGrid,
  Lightbulb,
  List,
  MessageSquareText,
  Pencil,
  RotateCcw,
  Split,
  UserRound,
  Users,
} from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { startLink, type Viewer } from '@/lib/public-view'

import { Mark, Struck } from './hand-marks'
import './landing.css'

// SC-15 자기분석이란? 그리기 부품 — docs/spec/15-about-ask.md, 시안 docs/design/app/sc15.html.
// 글은 시안 그대로다. 다른 곳은 FAQ "내가 쓴 글은 누가 보나요?" 하나(D-074, 스펙 15 "정한 것" 1).

const TOC = [
  ['why', '왜 중요할까'],
  ['what', '무엇을 꺼낼까'],
  ['how', 'MIRU에서는'],
  ['tips', '자기분석 팁'],
  ['talk', '면접에서 말할 때'],
  ['words', '취업 낱말'],
  ['not', '하지 않는 것'],
  ['faq', '자주 묻는 질문'],
] as const

const WANTS = [
  {
    icon: Users,
    title: '함께 일할 수 있을까',
    body: '어려운 일을 만났을 때 어떻게 생각하고 움직이는 사람인지 알고 싶어 해요.',
  },
  {
    icon: Heart,
    title: '우리와 잘 맞을까',
    body: '무엇을 소중히 여기고, 어떤 곳에서 힘이 나는 사람인지 봐요.',
  },
  {
    icon: Flag,
    title: '정말 오고 싶을까',
    body: '왜 이 일을, 왜 일본에서 하고 싶은지 나만의 이유가 있는지 들어 봐요.',
  },
]

const SLOTS = [
  {
    name: '장면',
    ask: '언제, 무슨 일이 있었나요?',
    example: '자바 과제를 실행할 때마다 에러가 났어요.',
  },
  {
    name: '한 일',
    ask: '그때 내가 직접 한 일은요?',
    example: '에러 줄 번호부터 보고, 값을 하나씩 찍어 봤어요.',
  },
  {
    name: '이유',
    ask: '왜 그 방법을 골랐나요?',
    example: '수업에서 배운 방법이라 믿을 수 있었어요.',
  },
  {
    name: '의미',
    ask: '무엇을 알게 됐고, 다음엔요?',
    example: '막히면 작게 나눠 확인하는 습관이 생겼어요.',
  },
]

const STEPS = [
  {
    icon: List,
    title: '질문 고르기',
    body: '질문 리스트에서 마음 가는 것 하나. 어디서 시작해도 괜찮아요.',
  },
  {
    icon: MessageSquareText,
    title: '교수님과 이야기',
    body: '한 번에 하나씩 물어봐요. 떠오르지 않으면 “기억이 안 나요”를 눌러도 돼요.',
  },
  {
    icon: LayoutGrid,
    title: '내 말로 정리',
    body: '대답이 네 칸에 담기고, 남길 문장은 내가 골라요. 교수님은 대신 쓰지 않아요.',
  },
  {
    icon: ChartLine,
    title: '그래프와 공통점',
    body: '마음이 움직인 장면을 그래프에 모으고, 공통점은 내가 써요.',
  },
  {
    icon: CircleQuestionMark,
    title: '“왜요?” 연습',
    body: '교수님과 면접 연습. 내 문장에 “왜요?” 하고 되물으면, 고치는 건 내가 해요.',
  },
]

const TIPS = [
  {
    icon: Book,
    title: '특별한 경험이 없어도 돼요',
    body: '과제, 아르바이트, 동아리, 혼자 한 공부도 충분해요. 크기보다 그때 어떻게 생각하고 움직였는지가 중요해요.',
  },
  {
    icon: Columns2,
    title: '있었던 일과 내 생각을 나눠요',
    body: '“에러가 났다”는 있었던 일, “내 탓 같아 불안했다”는 내 생각. 나눠 두면 이야기가 또렷해져요.',
  },
  {
    icon: UserRound,
    title: '“우리”보다 “나는”',
    body: '팀 이야기라도 내가 맡은 일, 내가 내린 판단을 말해요. 면접관이 알고 싶은 건 나예요.',
  },
  {
    icon: Hash,
    title: '숫자는 억지로 만들지 않아요',
    body: '있으면 좋지만, 없으면 “전에는 이랬는데 뒤에는 이렇게 됐다”처럼 달라진 모습으로 말해도 돼요.',
  },
  {
    icon: RotateCcw,
    title: '실패도 좋은 재료예요',
    body: '잘 안 된 일에서 무엇을 알았고, 다음에 무엇을 바꿨는지가 자라는 모습을 보여 줘요.',
  },
  {
    icon: CircleQuestionMark,
    title: '“왜?”를 세 번',
    body: '“왜 그랬지?”를 몇 번 묻다 보면 행동 뒤에 있는 내 기준이 보여요.',
  },
  {
    icon: Split,
    title: '다른 방법도 떠올려 봐요',
    body: '그때 고를 수 있었던 다른 길과, 그중 이걸 고른 이유. 판단하는 힘은 여기서 보여요.',
  },
  {
    icon: Lightbulb,
    title: '외우지 말고 이해해요',
    body: '문장을 외우면 질문이 조금만 바뀌어도 막혀요. 장면 → 한 일 → 이유 → 의미의 흐름을 기억해요.',
  },
]

const TALK = [
  ['결론부터 한 문장', '먼저 한 문장으로 답하고, 면접관이 더 물으면 그때 펼쳐요.'],
  [
    '질문의 뜻부터 생각해요',
    '“이 질문으로 무엇이 궁금할까?” 애매하면 무엇을 묻는지 확인해도 돼요.',
  ],
  [
    '아는 데까지, 솔직하게',
    '“여기까지는 해 봤고, 그다음은 아직 몰라요.” 지어낸 대답보다 훨씬 나아요.',
  ],
  ['잠깐 생각해도 괜찮아요', '잠시 생각할 시간을 달라고 말하고, 정리한 뒤에 답해도 돼요.'],
  ['다 말했으면 멈춰요', '길게 이어 가기보다 멈추고 다음 질문을 기다리면 대화가 돼요.'],
] as const

// D-002: 낱말과 뜻까지만. 답변 문장·표현은 두지 않는다
const WORDS: readonly {
  word: string
  read: string
  mean: string
  more: string
  note?: string
}[] = [
  {
    word: '自己分析',
    read: '지코분세키',
    mean: '자기분석.',
    more: '내 경험과 마음을 돌아보고 정리하는 일.',
  },
  {
    word: '新卒採用',
    read: '신소쓰 사이요',
    mean: '신졸 채용.',
    more: '졸업 예정 학생을 뽑아 입사 뒤에 키우는 채용.',
  },
  {
    word: 'ガクチカ',
    read: '가쿠치카',
    mean: '학생 때 힘을 쏟은 일.',
    more: '줄인 말이에요. 면접에서 거의 꼭 물어요.',
  },
  {
    word: '自己PR',
    read: '지코 피아르',
    mean: '자기 PR.',
    more: '나의 강점과 그걸 보여 주는 경험.',
  },
  {
    word: '志望動機',
    read: '시보 도키',
    mean: '지원 동기.',
    more: '왜 이 일, 이 회사를 하고 싶은지.',
  },
  {
    word: '就活の軸',
    read: '슈카쓰노 지쿠',
    mean: '회사를 고르는 기준.',
    more: '모티베이션 그래프에서 찾아요.',
  },
  {
    word: '深掘り',
    read: '후카보리',
    mean: '깊이 묻기.',
    more: '대답 하나를 “왜?”로 계속 파고드는 것.',
  },
  {
    word: '逆質問',
    read: '갸쿠시쓰몬',
    mean: '역질문.',
    more: '면접 끝에 내가 면접관에게 하는 질문.',
    note: 'MIRU에서는 다루지 않아요',
  },
]

const NOTS = [
  {
    icon: Pencil,
    title: '대신 써 주기',
    body: '모범답안을 보여 주거나 문장을 고쳐 쓰지 않아요. “당신의 강점은 이거예요” 같은 결론도 내리지 않아요.', // harness-allow: 모범답안을 "보여 주지 않는다"고 약속하는 시안 문장(15 문서 2장 8, D-001과 같은 뜻)
  },
  {
    icon: Building2,
    title: '회사 연구',
    body: '회사마다 다른 정보나 “왜 이 회사인가”는 찾아 주지 않아요. MIRU는 나를 아는 일에 집중해요.',
  },
  {
    icon: Languages,
    title: '일본어 첨삭',
    body: '번역하거나 일본어 문장을 고쳐 주지 않아요. 일본어로 옮기는 건 수업과 지도 교수님과 함께 해요.',
  },
]

const FAQ: readonly { q: string; a: readonly string[] }[] = [
  {
    q: '개인 프로젝트가 없어도 할 수 있나요?',
    a: [
      '네. 수업 과제, 팀 과제, 아르바이트, 혼자 공부한 일로도 충분해요. 질문 리스트에서 “과제·공부 이야기로 돼요” 표시가 있는 질문부터 시작해 보세요.',
    ],
  },
  {
    q: '시간이 얼마나 걸려요?',
    a: [
      '한 번에 다 하지 않아도 돼요. 질문 하나씩, 시간 날 때 조금씩 하면 돼요.',
      '교수님과 나눈 대화는 마지막으로 말한 날부터 7일이 지나면 지워지지만, 칸에 담긴 말은 남아요.',
    ],
  },
  {
    q: '내가 쓴 글은 누가 보나요?',
    a: [
      '나만 봐요. 만드는 사람도 글을 열어 보지 않아요. 지도 교수님께 보여 드리고 싶으면 내 화면을 직접 보여 드리면 돼요.',
      // D-074: 시안의 "처음에 동의를 받은 뒤에만 보내요"는 옛 결정. 15 문서 2장 9의 고친 글을 쓴다
      '교수님(AI)이 대답하려면 대화 글을 AI 회사에 보내야 해서, 가입할 때 동의를 받아요. 동의하지 않으면 MIRU를 쓸 수 없고, 그만두고 싶으면 탈퇴하면 모든 글이 지워져요.',
    ],
  },
  {
    q: '1학년인데 너무 이르지 않나요?',
    a: [
      '이르지 않아요. 일본 취업은 일정이 빨라서 일찍 시작할수록 편해요. 지금 시작해 두면 새 경험이 생길 때마다 덧붙일 수 있어요.',
    ],
  },
  {
    q: '일본어로 써야 하나요?',
    a: [
      '아니요, 한국어로 이야기해요. 먼저 내 말로 경험을 정리하고, 일본어로 옮기는 건 수업과 지도 교수님과 함께 해요.',
    ],
  },
]

const two = (i: number) => String(i + 1).padStart(2, '0')

// 밝은 구역 사이의 물결 선
const Wave = () => <div className="lp-wave" aria-hidden="true" />

function SectionLabel({ en, children }: { en: string; children: ReactNode }) {
  return (
    <p className="lp-label">
      <span className="en">{en}</span>
      <span className="hw">{children}</span>
    </p>
  )
}

function Art({
  name,
  height,
  className,
  eager = false,
}: {
  name: string
  height: number
  className?: string
  eager?: boolean
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 정적 내보내기(D-070)라 next/image 최적화를 못 쓴다
    <img
      className={className ? `lp-il ${className}` : 'lp-il'}
      src={`/img/landing/${name}.webp`}
      width={900}
      height={height}
      alt=""
      loading={eager ? undefined : 'lazy'}
      decoding="async"
    />
  )
}

function StartButton({ viewer }: { viewer: Viewer }) {
  const { label, href } = startLink(viewer)
  return (
    <Button asChild size="lg" className="lp-start">
      <Link href={href}>
        {label}
        <ArrowRight aria-hidden="true" />
      </Link>
    </Button>
  )
}

// 선 굵기를 고정한(non-scaling-stroke) SVG는 점선 길이를 늘어난 화면 크기로 잰다 → 늘어난 배율만큼 길게 잡는다.
// 1.2는 손글씨 글꼴이 늦게 와서 낱말 폭이 조금 바뀌는 몫
function dashLength(mark: HTMLElement) {
  const svg = mark.querySelector<SVGSVGElement>('svg:not(.lp-star)')
  if (!svg) return 1
  const box = svg.getBoundingClientRect()
  const { width, height } = svg.viewBox.baseVal
  return Math.max(1, box.width / width, box.height / height) * 1.2
}

// 동그라미·밑줄이 화면에 들어올 때 한 번만 그려진다(AC-15.9).
// 숨기는 class는 여기서만 붙인다 → JS가 없거나 움직임 줄이기면 처음부터 다 그려진 채 보인다
function useDrawOnce() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = root.current
    if (!el || !('IntersectionObserver' in window)) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          e.target.classList.add('is-in')
          io.unobserve(e.target)
        }
      },
      { rootMargin: '0px 0px -12% 0px' },
    )
    const marks = el.querySelectorAll<HTMLElement>('.lp-draw')
    marks.forEach((m) => m.style.setProperty('--lp-dash', String(dashLength(m))))
    el.classList.add('lp-anim')
    marks.forEach((m) => io.observe(m))
    return () => io.disconnect()
  }, [])
  return root
}

export function AboutView({ viewer }: { viewer: Viewer }) {
  const root = useDrawOnce()

  return (
    <div ref={root} className="lp">
      {/* 1. 첫 화면 (칠판) */}
      <section className="lp-board lp-hero" aria-labelledby="hero-h">
        <div className="lp-wrap">
          <p className="lp-eyebrow">자기분석이란?</p>
          <h1 id="hero-h" className="lp-hw">
            면접은 나를 <Mark kind="strike">자랑하는</Mark> 자리가 아니라,
            <br />
            나를{' '}
            <Mark kind="circle" stars={['s1', 's2']}>
              알려 주는
            </Mark>{' '}
            자리예요
          </h1>
          <p className="lp-hero-sub">
            일본 신졸 채용은 지금 할 줄 아는 것보다 <strong>“어떤 사람인지”</strong>를 궁금해해요.{' '}
            <br className="pc-br" />내 경험에서 그 이야기를 꺼내 정리하는 일, 그게 자기분석이에요.
          </p>
          <p className="lp-hero-sub2">
            MIRU의 교수님(AI)이 하나씩 물어봐 드릴게요. 대답한 내 말이 그대로 답변이 돼요.
          </p>
          <div className="lp-cta">
            <StartButton viewer={viewer} />
            <a className="lp-link" href="#why">
              왜 중요한지 먼저 볼래요
            </a>
          </div>
        </div>
      </section>

      <nav className="lp-toc" aria-labelledby="toc-h">
        <div className="lp-wrap">
          <h2 id="toc-h">이 페이지에서</h2>
          <ol>
            {TOC.map(([id, label], i) => (
              <li key={id}>
                <a href={`#${id}`}>
                  <b>{two(i)}</b>
                  {label}
                </a>
              </li>
            ))}
          </ol>
        </div>
      </nav>

      {/* 2. 왜 중요할까 */}
      <section className="lp-sec" id="why" aria-labelledby="why-h">
        <div className="lp-wrap">
          <div className="lp-head lp-head--il">
            <div>
              <SectionLabel en="WHY">왜 중요할까</SectionLabel>
              <h2 className="lp-h2" id="why-h">
                일본 신졸 채용은 <Mark kind="under">‘사람’</Mark>을 봐요
              </h2>
              <p className="lp-lead">
                졸업 전에 뽑아서 입사한 뒤에 키우는 방식이라, 지금의 실력보다 앞으로 어떻게 자랄
                사람인지를 더 알고 싶어 해요. 면접에서 묻는 것도 결국 아래 세 가지예요.
              </p>
              <p className="lp-lead lp-lead-2">
                자기분석은 거울을 보듯 <strong>나를 들여다보는 일</strong>이에요. 그래야 세 가지
                모두에 내 말로 답할 수 있어요.
              </p>
            </div>
            <Art name="il-mirror" height={822} eager />
          </div>

          <h3 className="sr-only">면접관이 알고 싶은 세 가지</h3>
          <ol className="lp-3col">
            {WANTS.map(({ icon: Icon, title, body }, i) => (
              <li key={title}>
                <div className="lp-num">
                  <b>{two(i)}</b>
                  <Icon className="lp-ic" aria-hidden="true" />
                </div>
                <h4 className="lp-h3">{title}</h4>
                <p>{body}</p>
              </li>
            ))}
          </ol>

          <h3 className="lp-sub">그래서 자기분석이 먼저예요</h3>
          <ul className="lp-rows">
            <li>
              <h4>지난 행동이 앞으로를 보여 줘요</h4>
              <p>
                면접관은 “그때 무엇을 했나”를 듣고 “입사해서도 이렇게 하겠구나”를 그려 봐요. 그래서
                계획보다 경험을 물어요.
              </p>
            </li>
            <li>
              <h4>일찍 시작할수록 편해요</h4>
              <p>
                일본 취업은 일정이 빨라요. 2학년 1학기부터 시작하는 학생이 많아요. 경험을 떠올리고
                정리하는 데는 생각보다 시간이 걸리거든요.
              </p>
            </li>
          </ul>
        </div>
      </section>

      {/* 深掘り 띠 (칠판) */}
      <section className="lp-board lp-punch" aria-labelledby="punch-h">
        <div className="lp-wrap">
          <p className="lp-eyebrow">
            <span>
              <span lang="ja">深掘り</span> · 한 걸음 더 묻는 면접
            </span>
          </p>
          <h2 className="lp-hw lp-punch-h" id="punch-h">
            외운 답은 <Mark kind="under">“왜요?”</Mark>에서 멈추고,
            <br />
            이해한 <Mark kind="circle">내 경험</Mark>은 <br className="m-br" />
            끝까지 말할 수 있어요
          </h2>
          <ol className="lp-dig" aria-label="면접관이 이어서 묻는 예">
            <li className="lp-hw">그건 왜 했어요?</li>
            <li className="lp-hw">왜 그 방법이었어요?</li>
            <li className="lp-hw">다른 방법은요?</li>
            <li className="lp-hw">
              <Mark kind="under">그래서 뭐가 달라졌어요?</Mark>
            </li>
          </ol>
          <p className="lp-punch-cap">
            면접관은 대답 하나에 이렇게 이어서 물어요. 그래서 MIRU의 교수님도 한 번에 하나씩, 한
            걸음 더 물어봐요.
          </p>
        </div>
      </section>

      {/* 3. 무엇을 꺼낼까 */}
      <section className="lp-sec" id="what" aria-labelledby="what-h">
        <div className="lp-wrap">
          <div className="lp-head">
            <SectionLabel en="WHAT">무엇을 꺼낼까</SectionLabel>
            <h2 className="lp-h2" id="what-h">
              경험 하나를 <Mark kind="circle">네 칸</Mark>으로 나눠 봐요
            </h2>
            <p className="lp-lead">
              거창한 이야기가 아니어도 돼요. 수업 과제 하나도 네 칸으로 나누면 면접에서 꺼낼 수 있는
              이야기가 돼요.
            </p>
          </div>

          <ol className="lp-slots">
            {SLOTS.map((slot, i) => (
              <li className="lp-slot" key={slot.name}>
                <span className="lp-dots" aria-hidden="true">
                  {SLOTS.map((s, j) => (
                    <i key={s.name} className={i === j ? 'on' : undefined} />
                  ))}
                </span>
                <h3>{slot.name}</h3>
                <p className="q">{slot.ask}</p>
                <blockquote>
                  <span>예</span>
                  {slot.example}
                </blockquote>
              </li>
            ))}
          </ol>
          <p className="lp-slots-cap">
            MIRU 질문 리스트의 점 4개가 이 네 칸이에요. 점수가 아니라 아직 비어 있는 칸을 보여 줘요.
          </p>

          <div className="lp-heart">
            <Art name="il-scenes-wave" height={600} className="lp-il--heart" />
            <div>
              <h3 className="lp-sub">
                그리고 <Mark kind="under">마음</Mark>도 꺼내요
              </h3>
              <p>
                모티베이션 그래프에서는 떠오르는 때를 내가 고르면, 교수님이 그때 마음이 움직인
                장면을 같이 찾아 줘요. 장면마다 그때 의욕 높이(1~5)는 내가 골라요. 장면을 이어 보면
                나만의 기준이 보여요.
              </p>
              <ol className="lp-chain">
                <li>
                  <b>마음이 오르내린 장면</b>
                  <span>뿌듯했던 때, 답답했던 때</span>
                </li>
                <li>
                  <b>그때 기분과 그 이유</b>
                  <span>왜 그렇게 느꼈는지</span>
                </li>
                <li>
                  <b>오를 때·내릴 때의 공통점</b>
                  <span>비슷한 장면끼리 나란히 보기</span>
                </li>
                <li>
                  <b>내가 소중히 여기는 것 → 회사를 고르는 기준</b>
                  <span>
                    일본어로 <span lang="ja">就活の軸</span>라고 해요
                  </span>
                </li>
              </ol>
              <p className="lp-vs">
                <strong>질문 대화</strong>는 “무엇을 했나”를, <strong>그래프</strong>는 “무엇에
                마음이 움직이나”를 꺼내요. 그래프는 보여 주려고가 아니라 나를 알려고 그리는
                그림이에요.
              </p>
            </div>
          </div>
        </div>
      </section>
      <Wave />

      {/* 4. MIRU에서는 */}
      <section className="lp-sec" id="how" aria-labelledby="how-h">
        <div className="lp-wrap">
          <div className="lp-head">
            <SectionLabel en="HOW">MIRU에서는</SectionLabel>
            <h2 className="lp-h2" id="how-h">
              교수님과 <Mark kind="under">이야기하다 보면</Mark> 정리돼요
            </h2>
            <p className="lp-lead">
              빈칸에 혼자 쓰지 않아도 돼요. 하나씩 물어보면, 대답한 내 말이 그대로 답변이 돼요.
            </p>
          </div>
          <div className="lp-flow-box">
            <svg
              className="lp-flow-line"
              viewBox="0 0 800 10"
              preserveAspectRatio="none"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M0 5 C 120 1, 260 9, 400 5 S 680 1, 800 5" />
            </svg>
            <ol className="lp-flow">
              {STEPS.map(({ icon: Icon, title, body }, i) => (
                <li className="lp-step" key={title}>
                  <span className="n">
                    <Icon className="lp-ic" aria-hidden="true" />
                  </span>
                  <span className="k">STEP {i + 1}</span>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </li>
              ))}
            </ol>
          </div>
          <p className="lp-note">
            <Info aria-hidden="true" />
            <span>화면에서 “교수님”은 MIRU의 AI예요. 학교의 지도 교수님과는 달라요.</span>
          </p>
        </div>
      </section>
      <Wave />

      {/* 5. 자기분석 팁 */}
      <section className="lp-sec" id="tips" aria-labelledby="tips-h">
        <div className="lp-wrap">
          <div className="lp-head lp-head--il">
            <div>
              <SectionLabel en="TIPS">자기분석 팁</SectionLabel>
              <h2 className="lp-h2" id="tips-h">
                이것만 알면 <Mark kind="under">훨씬 쉬워져요</Mark>
              </h2>
              <p className="lp-lead">
                처음 자기분석을 할 때 많이 막히는 곳을 모았어요. 다 외울 필요 없이, 막힐 때 하나씩
                꺼내 보면 돼요.
              </p>
            </div>
            <Art name="il-writing" height={600} className="lp-il--wide" />
          </div>
          <ol className="lp-cards">
            {TIPS.map(({ icon: Icon, title, body }, i) => (
              <li className="lp-card" key={title}>
                <div className="top">
                  <Icon className="lp-ic" aria-hidden="true" />
                  <b>{two(i)}</b>
                </div>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <Wave />

      {/* 6. 면접에서 말할 때 */}
      <section className="lp-sec" id="talk" aria-labelledby="talk-h">
        <div className="lp-wrap lp-split">
          <div className="lp-head">
            <SectionLabel en="TALK">면접에서 말할 때</SectionLabel>
            <h2 className="lp-h2" id="talk-h">
              준비는 깊게,
              <br />
              대답은 <Mark kind="circle">짧게</Mark>
            </h2>
            <p className="lp-lead">
              면접은 발표가 아니라 대화예요. 다 말하려 하지 말고, 묻는 만큼 꺼내요.
            </p>
            <p className="lp-note">
              <Info aria-hidden="true" />
              <span>
                MIRU에서는 한국어로 이야기해요. 면접 연습에서 일본어로 말해 봐도 되지만, 교수님은
                일본어를 고치지 않아요.
              </span>
            </p>
          </div>
          <ol className="lp-talk">
            {TALK.map(([title, body]) => (
              <li key={title}>
                <div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <Wave />

      {/* 7. 일본 취업 낱말 */}
      <section className="lp-sec" id="words" aria-labelledby="words-h">
        <div className="lp-wrap">
          <div className="lp-head">
            <SectionLabel en="WORDS">일본 취업 낱말</SectionLabel>
            <h2 className="lp-h2" id="words-h">
              자주 듣는 <Mark kind="under">낱말</Mark>, 뜻만 알아 둬요
            </h2>
            <p className="lp-lead">
              설명회나 공고에서 자주 나오는 말이에요. MIRU는 낱말 뜻까지만 알려 드려요. 일본어 답변
              문장은 다루지 않아요.
            </p>
          </div>
          <dl className="lp-terms">
            {WORDS.map((w) => (
              <div className="lp-term" key={w.word}>
                <dt lang="ja">{w.word}</dt>
                <dd>
                  <span className="rd">{w.read}</span>
                  <b>{w.mean}</b> {w.more}
                  {w.note && <span className="out">{w.note}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <Wave />

      {/* 8. MIRU가 하지 않는 것 */}
      <section className="lp-sec" id="not" aria-labelledby="not-h">
        <div className="lp-wrap">
          <div className="lp-head">
            <SectionLabel en="NOT">MIRU가 하지 않는 것</SectionLabel>
            <h2 className="lp-h2" id="not-h">
              MIRU는 <Mark kind="circle">대신</Mark> 해 주지 않아요
            </h2>
            <p className="lp-lead">
              내 답변에는 내가 한 말만 들어가요. 그래야 면접에서 끝까지 내 이야기로 말할 수 있어요.
            </p>
          </div>
          <ul className="lp-3col lp-nots">
            {NOTS.map(({ icon: Icon, title, body }) => (
              <li key={title}>
                <div className="lp-num">
                  <Struck>
                    <Icon className="lp-ic" aria-hidden="true" />
                  </Struck>
                </div>
                <h3 className="lp-h3">{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ul>
          <div className="lp-callout">
            <GraduationCap className="lp-ic" aria-hidden="true" />
            <div>
              <h3>MIRU의 교수님(AI)은 지도 교수님이 아니에요</h3>
              <p>
                화면 속 “교수님”은 질문으로 도와주는 AI예요.{' '}
                <strong>어떤 경험을 면접에 쓸지, 어디를 고칠지는 지도 교수님과 함께 정해요.</strong>{' '}
                정리한 화면을 지도 교수님께 직접 보여 드리면 돼요.
              </p>
            </div>
          </div>
        </div>
      </section>
      <Wave />

      {/* 9. 자주 묻는 질문 — 첫 질문만 펼침 */}
      <section className="lp-sec" id="faq" aria-labelledby="faq-h">
        <div className="lp-wrap">
          <div className="lp-head">
            <SectionLabel en="FAQ">자주 묻는 질문</SectionLabel>
            <h2 className="lp-h2" id="faq-h">
              궁금한 게 있나요?
            </h2>
          </div>
          <div className="lp-faq">
            {FAQ.map(({ q, a }, i) => (
              <details key={q} open={i === 0}>
                <summary>
                  <span>
                    <span className="q" aria-hidden="true">
                      Q.
                    </span>
                    {q}
                  </span>
                  <span className="pm" aria-hidden="true" />
                </summary>
                <div className="a">
                  {a.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 10. 마지막 시작 (칠판) */}
      <section className="lp-board lp-end" id="start" aria-labelledby="end-h">
        <div className="lp-wrap">
          <h2 className="lp-hw" id="end-h">
            오늘은{' '}
            <Mark kind="under" stars={['s3']}>
              질문 하나
            </Mark>
            만 해 봐요
          </h2>
          <p>어디서 시작해도 괜찮아요. 막히면 “기억이 안 나요”를 눌러도 돼요.</p>
          <div className="lp-cta">
            <StartButton viewer={viewer} />
            {/* 로그인 전에는 숨긴다(AC-15.2) — 로드맵은 로그인해야 열린다 */}
            {viewer !== 'guest' && (
              <Link className="lp-link" href="/roadmap">
                로드맵에서 추천 길 보기
              </Link>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

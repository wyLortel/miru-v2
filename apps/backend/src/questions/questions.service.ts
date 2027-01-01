// 질문 리스트(API-07)와 문항 안 첫 판단(API-08). 둘 다 loadFacts + cardState만 써서 상태가 어긋나지 않는다(BR-803, I13).
// progress/ 밖에 둔 이유: progress는 순수 층이라 *.repo를 import하지 못한다(eslint 경계 규칙).
import { catalog, type Catalog } from '../catalog/catalog'
import { expiresAt } from '../cleanup/expiry'
import {
  NO_FACTS,
  cardState,
  filledSlots,
  hasMine,
  pickResume,
  questionState,
} from '../progress/progress'
import { loadFacts } from '../progress/progress.repo'

// cat: 은퇴 문항처럼 지금 파일에 없는 경우를 시험할 때만 바꾼다
export async function listQuestionsFor(
  db: D1Database,
  userId: string,
  now: number,
  cat: Catalog = catalog,
) {
  const facts = await loadFacts(db, userId, now)
  // 은퇴 문항은 내 글이 있을 때만 남긴다 — 목록에서 빠지면 학생에게는 글이 사라진 것이다(BR-417)
  const shown = cat
    .listQuestions()
    .filter((q) => !q.retired || hasMine(facts.get(q.code) ?? NO_FACTS))
  return {
    questions: shown.map((q) => {
      const f = facts.get(q.code) ?? NO_FACTS
      const { state, resting } = cardState(f)
      return {
        code: q.code,
        title: q.title,
        area: q.area,
        core: q.core,
        road_order: q.road,
        course: q.course,
        slots: q.slots.map((s) => s.label),
        retired_mine: q.retired,
        card_state: state,
        filled: filledSlots(q, f),
        total: q.slots.length, // 4로 굳히지 않는다(모듈4)
        drafts_left: f.drafts,
        resting,
        ...(f.restingTalk && {
          expires_at: new Date(expiresAt(f.restingTalk.lastStudentAt)).toISOString(),
        }),
      }
    }),
    resume_code: pickResume(shown, facts),
  }
}

// 문항 파일에 없는 코드면 null — DB를 읽기 전에 끝난다
export async function questionFor(
  db: D1Database,
  userId: string,
  code: string | undefined,
  now: number,
) {
  const q = code ? catalog.getQuestion(code) : null
  if (!q) return null
  const f = (await loadFacts(db, userId, now)).get(q.code) ?? NO_FACTS
  const talk = !f.restingTalk ? 'none' : f.restingTalk.kind === 'probe' ? 'probe' : 'active'
  return {
    question: {
      code: q.code,
      title: q.title,
      type: q.type,
      slots: q.slots.map((s, i) => ({ key: s.key, label: s.label, order: i + 1 })),
      retired: q.retired,
    },
    mine: {
      state: questionState(f),
      card_state: cardState(f).state,
      talk,
      has_answer: f.sentences > 0,
      drafts_left: f.drafts,
    },
  }
}

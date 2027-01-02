// 낱말 목록의 배포 검사(스펙 26). 목록이 비면 care가 늘 거짓이라 힘든 말을 한 학생에게 도움 두 줄이
// 안 나오는데, 겉으로는 아무 오류도 없다 — 그래서 배포 전에 기계가 본다(D-045-5). check-deploy.mjs가 부른다.
import type { CareWord } from './careWords'
import { careOf, needleOf } from './prefilter'

// phrases.ts의 글자를 그대로 가져와 비교하면 늘 같다. 확정 글자(D-055)를 여기 따로 적는다
const CONFIRMED_HELP_LINES = [
  '면접보다 지금 내 마음이 먼저예요.',
  '지도 교수님과 꼭 한번 이야기해 보세요.',
]

// 빈칸을 지우면 위험한 낱말처럼 보이는 평범한 말. 여기 걸리는 낱말을 넣으면 학생의 핵심 문장이
// 칸에 안 담긴다(AC-22.9). 잘못 걸린 말을 찾을 때마다 한 줄 더한다
const ORDINARY = [
  '혼자 살았어요',
  '혼자 살면서 밥을 해 먹었어요',
  '혼자 해결했어요',
  '혼자 해 봤어요',
  '각자 해 온 것을 합쳤어요',
  '시간을 투자해서 공부했어요',
  '사유서를 썼어요',
  '한국에서 계속 살고 싶지 않아서 일본 취업을 골랐어요',
  '기숙사에서 더 살기 싫어서 나왔어요',
  '화분이 죽을까 봐 물을 줬어요',
  '서버가 죽어버릴까 봐 걱정했어요',
  '프로세스가 죽는 게 나타나서 로그를 봤어요',
  '프로세스를 죽이고 다시 켰어요',
  '밤새다 죽는 줄 알았어요',
  '극단적인 선택보다 중간을 골랐어요',
]

// 문제마다 한 줄. 빈 배열이면 통과
export function careProblems(words: readonly CareWord[], helpLines: readonly string[]): string[] {
  const problems: string[] = []
  const usable = words.filter((w) => needleOf(w) !== '')
  if (usable.length === 0) {
    problems.push('위험한 낱말 목록이 비어 있다 → src/turnPolicy/careWords.ts를 채운다(#151, 우영)')
  } else {
    words.forEach((w, i) => {
      if (needleOf(w) === '') problems.push(`${i + 1}번째 낱말은 아무 말도 찾지 못한다 → 지운다`)
    })
  }
  for (const word of usable) {
    const hit = ORDINARY.filter((s) => careOf([s], [word]))
    if (hit.length > 0) {
      problems.push(
        `"${typeof word === 'string' ? word : word.keepSpaces}"이(가) 평범한 말에 걸린다: ${hit.join(' / ')} → 글자를 더 붙이거나 keepSpaces로 적는다`,
      )
    }
  }
  if (helpLines.join('\n') !== CONFIRMED_HELP_LINES.join('\n')) {
    problems.push('도움 두 줄이 확정 글자(D-055)와 다르다 → src/guard/phrases.ts')
  }
  return problems
}

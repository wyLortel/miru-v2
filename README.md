# MIRU

**일본 취업을 준비하는 학생이 자신의 경험을 돌아보고, 면접에서 무엇을 왜 했는지 자기 말로 설명하도록 돕는 서비스입니다.**

> **현재 진행 상황** · 기존 MIRU를 학과에서 사용한 뒤, 학생들이 글을 쓰다가 막혔던 부분을 바탕으로 두 번째 버전을 개발하고 있습니다. 이 저장소에는 화면과 서버의 개발 환경, 데이터베이스 연결, 자동 검사가 준비돼 있습니다. 아래 대화와 그래프는 **개편안**입니다.
>
> [여기서 시작 · 12번 질문과 두 문장 띄우기](https://github.com/wyLortel/miru-v2/issues/21) · [전체 개발 순서와 공개 기준](https://github.com/wyLortel/miru-v2/issues/19)

## 어떤 문제를 풀고 있나요?

면접에서 “팀에 기여한 경험을 말씀해 주세요”라는 질문을 받았다고 해 볼게요. 팀이 무엇을 만들었는지는 기억나도, 정작 내가 한 일을 말하려면 “저는 별로 한 게 없는데요”에서 막힐 수 있습니다.

기존 MIRU에서는 학생이 면접 질문 40개 중 하나를 고르고, 한국어 작성 안내를 읽고, 직접 쓴 답을 저장하고 고칠 수 있었습니다. 학과에서 사용해 보니 어떤 경험을 골라야 할지, 그 경험에서 무엇을 더 생각해야 할지 모르겠다는 의견이 있었습니다.

그래서 v2에서는 **학생이 한 말에 맞춰 한 번에 한 가지만 더 묻는 방식**을 시도합니다.

## 12번 문항에서 달라지는 점

다음은 ‘팀에 기여한 경험’을 선택한 학생의 가상 대화입니다.

| 말한 사람 | 대화 |
| --- | --- |
| 학생 | 팀 발표 때 저는 한 게 별로 없어요. |
| MIRU | 준비하면서 직접 손본 부분이 있었나요? |
| 학생 | 제가 발표 순서를 바꿨어요. |
| MIRU | 순서를 바꾸기로 한 이유가 있었어요? |
| 학생 | 연습할 때마다 설명할 순서가 헷갈렸거든요. |

이제 학생은 **무엇을 했는지**와 **왜 그렇게 했는지**를 설명할 수 있습니다. 발표 결과가 좋아졌는지는 아직 모릅니다. MIRU는 학생이 말하지 않은 성과나 성격을 답변에 덧붙이지 않습니다.

학생은 직접 쓴 문장 중 남길 것만 골라 순서를 정합니다. 마지막에는 글을 가리고 같은 경험을 다시 설명해 봅니다.

## 두 가지 시작 방법

| 이런 상황이라면 | 이렇게 시작합니다 |
| --- | --- |
| 질문은 골랐는데 다음 말이 막혀요. | **면접 문항**에서 바로 쓰거나 짧은 질문에 답합니다. 이미 말한 내용은 건너뛰고, 멈췄다가 다음에 이어 쓸 수 있습니다. |
| 어떤 경험을 말해야 할지 모르겠어요. | **의욕 그래프**에 기억나는 사건부터 표시합니다. 의욕이 오른 구간끼리, 내린 구간끼리 비교하고, 발견한 공통점을 직접 적습니다. |

예를 들어 발표가 아쉬웠어도 그 학기 내내 새로운 일에 도전하고 싶었을 수 있습니다. 그날의 기분과 그 무렵 생활 전반의 의욕을 따로 묻는 이유입니다. 학생이 그 시기의 의욕을 다섯 단계 중 하나로 고르면 그래프에 점이 표시됩니다.

## 운영과 설계 검토를 거치며 바꾼 점

| 처음 방식이나 검토안 | 생긴 문제 또는 예상한 불편 | v2에서 정한 방향 |
| --- | --- | --- |
| 40개 문항을 각각 작성 | 다른 나라를 검토한 적이 없어도 국가를 비교하는 답을 써야 할 수 있습니다. | 기존 번호를 유지합니다. 35개만 목록에 두고 5개는 관련된 이야기가 나왔을 때만 이어 묻습니다. |
| 기존 답변을 열어 수정 | 정리 중인 말과 이미 저장한 글을 구별하기 어렵습니다. | 문항마다 초안 하나와 내 답변 하나를 따로 둡니다. 새 답변을 확정하기 전까지 이전 글을 보존합니다. |
| 게시판과 알림으로 경험 공유 | 자기분석 취지와 다른 글이 올라왔다는 의견이 있었습니다. | 첫 버전은 개인 기록에 집중합니다. 그래프에서 본인이 고른 문장만 문항 초안에 복사합니다. |
| 두 페이지에서 같은 원문을 참조하는 초기 설계 | 한쪽을 지웠을 때 다른 쪽에 어떤 영향이 갈지 헷갈릴 수 있습니다. | 사본을 독립적으로 보관합니다. 원본을 고치거나 삭제해도 복사한 문장은 그대로 유지됩니다. |

## 학생의 글을 다루는 원칙

- **남길 말은 학생이 고릅니다.** AI는 다음 질문을 제안합니다. 학생은 건너뛰거나 직접 쓰거나 지금까지 쓴 문장만으로 정리할 수 있습니다.
- **글부터 저장합니다.** 외부 AI가 늦거나 응답하지 않아도 보낸 글을 잃지 않도록 합니다. 중간에 멈추면 보낸 문장은 초안에 남습니다. 학생이 최종 저장을 확인한 뒤에만 고른 문장을 답변에 남기고 해당 초안과 대화를 지웁니다.
- **동의한 범위만 보냅니다.** 외부 전송을 거절하면 미리 준비한 질문과 직접 쓰기로 끝까지 진행할 수 있습니다. 문항과 그래프의 대화는 자동으로 섞이지 않습니다.
- **본인만 읽습니다.** 공용 PC에서 다시 탭을 열면 먼저 글을 가리고 로그인한 계정을 확인합니다. 말하기 연습은 녹음하거나 채점하지 않습니다.

## 어떻게 개발하고 확인하나요?

처음 시작한다면 [01번 작업](https://github.com/wyLortel/miru-v2/issues/21)을 여세요. 첫 화면에 질문과 두 문장만 띄우면 됩니다. 각 작업의 맨 아래에 다음 이슈가 있습니다.

[두 문장 표시](https://github.com/wyLortel/miru-v2/issues/21) → [각각 선택](https://github.com/wyLortel/miru-v2/issues/22) → [미리보기](https://github.com/wyLortel/miru-v2/issues/23) → [가리고 다시 보기](https://github.com/wyLortel/miru-v2/issues/24)

먼저 12번에서 가상 문장 두 개 중 한 줄만 골라 미리 보는 화면을 만듭니다. 그다음 로그인, 초안 저장, 재개, 답변 확정을 같은 문항에 연결합니다. 외부 AI를 꺼도 이 흐름이 끝까지 동작하는지 확인한 뒤 질문을 확장합니다.

| 순서 | 확인할 결과 |
| --- | --- |
| 1 | [가상 문장 선택](https://github.com/wyLortel/miru-v2/issues/1)과 [시험 배포](https://github.com/wyLortel/miru-v2/issues/2), [기존 방식 관찰](https://github.com/wyLortel/miru-v2/issues/3)을 병행합니다. |
| 2 | [본인 확인](https://github.com/wyLortel/miru-v2/issues/4) 후 [초안](https://github.com/wyLortel/miru-v2/issues/5)을 [이어 쓰고](https://github.com/wyLortel/miru-v2/issues/6) [답변을 확정](https://github.com/wyLortel/miru-v2/issues/7)합니다. [두 창에서 저장](https://github.com/wyLortel/miru-v2/issues/8)해도 글이 중복되지 않아야 합니다. |
| 3 | [AI 질문](https://github.com/wyLortel/miru-v2/issues/9)을 검사하고 [7번과 25번](https://github.com/wyLortel/miru-v2/issues/10)에서 질문을 달리한 뒤 [35개 문항](https://github.com/wyLortel/miru-v2/issues/11)으로 넓힙니다. |
| 4 | [의욕 그래프](https://github.com/wyLortel/miru-v2/issues/12)에서 찾은 말을 [문항으로 복사](https://github.com/wyLortel/miru-v2/issues/13)하고 [운영 점검](https://github.com/wyLortel/miru-v2/issues/14)과 [공개 전 검수](https://github.com/wyLortel/miru-v2/issues/15)를 진행합니다. |
| 5 | [학과 비교](https://github.com/wyLortel/miru-v2/issues/16)와 [질문 효과 분석](https://github.com/wyLortel/miru-v2/issues/17)을 바탕으로 [다음 개선 작업](https://github.com/wyLortel/miru-v2/issues/18)을 정합니다. |

과제를 시작한 학생 중 **기록을 보지 않고 무슨 일이 있었는지, 본인이 무엇을 했는지, 왜 그렇게 했는지 스스로 설명한 비율**을 봅니다. 혼자 글을 쓸 때, 준비된 질문에 답할 때, AI가 학생의 말에 맞춰 물을 때를 비교할 계획입니다. 저장률은 따로 측정하며, 개편 효과는 아직 측정하지 않았습니다.

## 개발 환경

| 위치 | 현재 구성 |
| --- | --- |
| [apps/client](./apps/client) | Next.js, React, TypeScript, Tailwind CSS |
| [apps/backend](./apps/backend) | Hono, Cloudflare Workers, TypeScript |
| [저장소 연결](./apps/backend/src/db) | Cloudflare D1, Drizzle ORM |
| [자동 검사](./.github/workflows/ci.yml) | GitHub Actions, ESLint, Prettier, TypeScript, Vitest |

### 로컬에서 실행하기

CI와 같은 Node.js 24와 저장소에 지정된 pnpm 12.29.0을 사용합니다. 처음 내려받은 저장소의 루트에서 실행합니다. 환경 파일이 이미 있다면 기존 값을 유지하세요.

```sh
pnpm install --frozen-lockfile
cp -n apps/client/.env.example apps/client/.env.local
cp -n apps/backend/.dev.vars.example apps/backend/.dev.vars
pnpm --filter ./apps/backend cf-typegen
pnpm dev
```

- 화면은 [localhost:3000](http://localhost:3000)에서 엽니다. 현재는 Next.js 기본 화면입니다.
- 개발 중에는 화면의 [상태 확인 요청](http://localhost:3000/api/v2/health)을 `BACKEND_URL`로 전달합니다. 기본 서버 주소는 `http://localhost:8787`입니다.
- 응답에 `"status": "ok"`가 있으면 화면에서 서버까지 연결된 것입니다. D1 연결은 별도 백엔드 테스트에서 확인합니다.

### 변경한 코드 확인하기

```sh
pnpm check
pnpm test:typecheck
pnpm test
pnpm build
```

현재 `pnpm test`는 백엔드 테스트를 실행합니다. 화면 동작은 해당 이슈의 완료 조건을 따라 따로 확인합니다. 백엔드 빌드는 배포 없이 빌드 가능 여부를 확인하는 단계입니다.

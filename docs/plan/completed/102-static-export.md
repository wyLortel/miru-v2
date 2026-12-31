# #102 화면을 정적 내보내기로 바꾸고 /api/v2를 Workers로 넘기기

## 왜 (D/BR/DC 번호와 한 줄씩)

- D-070-2 · IF-07 — Vercel에 우리 서버 코드 0줄 → `output: 'export'`. 화면은 미리 만든 HTML·JS뿐이라 RSC 원격 실행 구멍(CVE-2025-55182) 같은 종류가 해당 없다.
- IF-07 — 정적 내보내기에서는 `next.config`의 `rewrites()`·`headers()`가 돌지 않는다(Next 16 문서 `guides/static-exports.md` "Unsupported Features"로 확인) → 배포용은 `vercel.json`, 개발용 rewrite는 `next dev`에서만.
- IF-05 · 06 B6 — 화면 CSP 한 줄을 `vercel.json` headers로. `no-store`, `Referrer-Policy: no-referrer`, `frame-ancestors 'none'`.
- Next 16 문서 — `cacheComponents`·`partialPrefetching`은 정적 내보내기에서 아직 안 됨 → 끈다(쓰는 곳 없음).
- 서버에서 `searchParams`를 읽는 로그인 오류 문구는 요청 때만 아는 값이라 정적 내보내기에서 못 그림 → 브라우저에서 `useSearchParams`로.

## 범위 / 범위 밖

- 범위: next.config, 로그인 오류 문구, `apps/client/vercel.json`, 정적 내보내기를 지키는 하네스 검사.
- 범위 밖: 실제 Vercel 배포·Workers 주소 확정(#153), API 응답 헤더(`no-store`·`x-vercel-enable-rewrite-caching`)는 서버 뼈대(#105).

## 건드리는 불변조건

없음 (I1의 길을 줄이는 일 — 학생 글이 지나는 서버 코드가 Workers 하나)

## 테스트 이름

- 하네스 `harness:check static` — `화면 코드에 서버 전용 기능(route.ts·proxy·middleware·'use server')이 있으면 실패한다`, `next.config에 output: 'export'가 없으면 실패한다`
- 빌드 — `pnpm build:client`가 `apps/client/out/index.html`·`out/login.html`을 만든다 (Next가 서버 기능을 쓰면 빌드가 실패함)
- 로컬 확인 — `out/`을 정적 서버로 열고 `/login?error=google_cancelled`에 안내 문구가 뜬다

## 단계

1. next.config: 개발이 아니면 `output: 'export'`, rewrites는 개발에서만, cacheComponents·partialPrefetching 끄기.
2. login-error를 클라이언트 컴포넌트(`useSearchParams`)로.
3. `apps/client/vercel.json`: rewrite + headers.
4. `scripts/harness/check.mjs`에 static 검사.
5. 빌드·정적 서버 확인.

## 물을 것

- Workers 주소(시험·운영 따로인지)는 #153에서 정한다 → 그때까지 `workers.invalid`(지금 `miru-client.vercel.app/api/v2/me`도 404라 바뀌어 깨지는 것은 없음).
- Vercel 프로젝트의 Root Directory가 `apps/client`인지 → 아니면 `vercel.json` 위치를 옮긴다.

## 결정 기록

- 2026-12-28 (독립 리뷰 [1]) `vercel.json` 목적지를 `https://workers.invalid`로 — 남이 등록할 수 있는 `*.workers.dev` 이름 모양의 자리 표시 값이 배포되면 학생 글·세션 쿠키가 남의 서버로 간다. `.invalid`(RFC 6761)는 아무도 못 가진다. 실제 주소는 #153. `harness:check static`이 자리 표시 주소를 막는다.
- 2026-12-28 (리뷰 [3]) 빌드 뒤 `static-build-check.mjs`가 Next가 실제로 쓴 설정(`.next/required-server-files.json`의 `output`)을 본다 — next.config 글자만 보면 주석·NODE_ENV로 빠져나간다. 화면 `build` 스크립트에 붙여 CI·Vercel 빌드 모두에서 돈다.
- 2026-12-28 (리뷰 [6]) "Vercel 본문 로그 끄기": 외부 rewrite만 있고 Vercel 함수가 0개라 본문을 받을 코드가 없다. 설정할 것 없음. 확인은 #153의 "프록시 로그에 요청 본문이 없다" 시험.

- 2026-12-28 `output: 'export'`를 개발에서 끈다 — Next 16은 export 모드에서 rewrites를 쓰면 `next dev`도 오류. 대신 CI의 `next build`가 서버 기능 사용을 잡는다.

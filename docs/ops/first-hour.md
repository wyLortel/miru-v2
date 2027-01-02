# 운영 절차 — 유출이 의심될 때 첫 1시간

근거: 이슈 #152, D-048, D-070-1, DC-22. 누가: **우영**. 배포 전에 소리 내어 한 번 읽는다.

**언제**: 남의 글이 보였다는 말을 들었을 때, 모르는 배포·승인 요청·로그인을 봤을 때, 비밀값이 저장소나 채팅에 올라갔을 때. 확실하지 않아도 시작한다. 아래 1~4는 학생 글을 지우지 않는다.

먼저 종이나 메모에 **시각**을 적고, 할 때마다 한 줄씩 더한다. 학생 글이나 이름은 적지 않는다.

## 1. AI 끄기 (5분 안)

1. Cloudflare 대시보드 → D1 → 운영 DB → Console에서 한 줄을 돌린다.

   ```sql
   UPDATE settings SET ai_calls_enabled = 0 WHERE id = 1;
   ```

2. `SELECT ai_calls_enabled FROM settings;`가 0인지 본다.

- 다음 호출부터 밖으로 나가지 않는다. 배포는 필요 없다.
- **이미 보낸 요청은 되돌릴 수 없다.**
- 저장과 정리는 계속 된다. 학생이 쓰던 글을 잃지 않게 열어 둔 것이다.

## 2. 모든 학생의 로그인 끊기 (10분 안)

Actions → `revoke-sessions` → Run workflow에서 운영을 고른다(#153, PR #203이 합쳐진 뒤에 생긴다). 글은 그대로 있고, 학생은 다시 로그인하면 된다.

워크플로가 없거나 GitHub 계정이 의심되면 D1 Console에서 직접 돌린다. 시각은 밀리초다.

```sql
UPDATE login_sessions SET revoked_at = max(unixepoch() * 1000, created_at) WHERE revoked_at IS NULL;
```

## 3. 토큰과 비밀번호 바꾸기 (30분 안)

계정부터 바꾼다. 계정이 뚫려 있으면 새 토큰도 바로 샌다.

1. GitHub·Cloudflare·Vercel·Google·OpenAI·Slack: 비밀번호를 바꾸고, 다른 기기의 로그인을 모두 끊고, 2단계 인증을 확인한다.
2. Cloudflare API 토큰: 옛것을 지우고 새로 만든다. GitHub Environment의 `CLOUDFLARE_API_TOKEN`을 바꾼다.
3. Worker의 Secrets: `OPENAI_API_KEY` · `GOOGLE_CLIENT_SECRET` · `SIGNUP_COOKIE_SECRET` · `OPS_HEALTH_TOKEN`. 마지막 것은 GitHub의 `ops`에도 같은 값을 넣는다.
4. Vercel Deploy Hook과 Slack Webhook을 다시 만든다. Webhook은 Worker와 GitHub 두 곳의 `SLACK_WEBHOOK_URL`을 바꾼다.

**`TEXT_KEY_V1`은 여기서 바꾸지 않는다.** 이 열쇠를 바꾸면 이미 잠근 학생 글을 아무도 열지 못한다. 샌 것이 의심되면 5번까지 마친 뒤 열쇠 교체(B-04)를 따로 계획한다.

## 4. 낯선 배포 되돌리기 (45분 안)

1. Cloudflare → Worker → Deployments와 Vercel → Deployments에서 내가 승인하지 않은 배포를 찾는다.
2. 있으면 화면부터, 그다음 서버를 내가 아는 마지막 판으로 되돌린다.
3. GitHub의 main 커밋, Actions 실행, Environment 승인 기록에서 모르는 것을 찾는다.
4. DB 전체를 과거로 되돌리지 않는다(Time Travel 안 씀). 지운 글이 살아나고 새 글이 사라진다.

## 5. 알리고 적기 (1시간 안)

1. 테스터 단톡방에 알린다. 아는 것, 모르는 것, 한 일, 다음에 알릴 때를 쓴다. 추측은 추측이라고 쓴다.
2. 시각·본 것·한 일을 기록으로 남긴다. 학생 글·이메일·비밀값은 적지 않는다.
3. 법에 따라 신고하거나 알려야 하는지는 **아직 확인하지 않았다**(#156의 법 질문과 함께 확인한다). 이 문서를 보고 "안 해도 된다"고 판단하지 않는다.

## 이 절차로 알 수 없는 것

- **누구의 글이 보였는지 짚기 어렵다.** 로그에 학생 번호가 없기 때문이다(BR-514). 그래서 좁히지 못하면 모든 테스터에게 알린다.
- Workers 로그는 최대 7일이다. 그보다 오래된 일은 남아 있지 않다.
- 요청 번호를 받으면 그 요청의 시각·기능·결과까지만 알 수 있다.

// 예약 시각(UTC). wrangler.jsonc의 triggers.crons와 글자까지 같아야 한다 — check-deploy.mjs가 CI에서 대조한다.
// Node가 이 파일을 그대로 읽으므로 다른 파일을 import하지 않는다
export const CLEANUP_CRON = '5 * * * *' // B-01 매시 5분
export const DAILY_CRON = '0 18 * * *' // B-02 03:00 KST

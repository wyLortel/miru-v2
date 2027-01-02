import { createApp } from './app/create-app'
import { scheduled } from './app/scheduled'

// 경로·미들웨어 조립은 app/create-app.ts 한 곳(#105). Cron은 요청이 아니라 따로 들어온다(#129)
export default Object.assign(createApp(), { scheduled })

import { env } from 'cloudflare:workers'
import { applyD1Migrations } from 'cloudflare:test'

//env.DB (지금 현재 테스트용 d1 데이터베이스)
//env.TEST_MIGRATIONS sql마이그레이션
//이걸로 테이블 생성 테스트 환경은 워커환경에서 돌아가 파일을 직접 읽을수없다
//그러니 이렇게해서 빈디비에 테이블을 만드는것 저기  readD1Migrations('./drizzle') 에서 받아서
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)

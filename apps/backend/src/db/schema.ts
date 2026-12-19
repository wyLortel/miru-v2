// 데이터 베이스 스키마
import { sql } from 'drizzle-orm'
import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core'

//d1은 sqlite기반의 데이터 베이스
//컬럼 정의
//const users 타입스크립트에서 사용할 변수 이름
//('users' 여기 유저는 실제 데이터 베이스에 생성할 테이블임
export const users = sqliteTable('users', {
  //id = 타입스크립트에서 사용할 속성이름
  //text('id') = 디비 문자열에 타입의 id컬럼정의
  id: text('id')
    .primaryKey()
    //uuid설정sql은 uuid설정이 없어서 텍스트로 받오 이렇게 변환해야함
    .$defaultFn(() => crypto.randomUUID()),
  googleSub: text('google_sub').notNull().unique(),
  //sqlite는 날짜전용 타입이없어서 날짜를 숫자로 저장
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
})

export const loginSessions = sqliteTable(
  'login_sessions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text('user_id')
      .notNull()
      //references는 왜래키 () => users.id 참조할 대상 지정 , onDelete: 'cascade'참도 대상 삭제시 함께 삭제
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    //세션 만료 시간
    expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
    //세션 폐기 시간
    revokedAt: integer('revoked_at', { mode: 'timestamp' }),
    //세션 생성 시간
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    //마지막 사용 시간 (오래 안 쓰면 만료하기 위해)
    //기존 세션은 0(1970년)으로 채워져 바로 만료 → 다시 로그인하면 됨
    lastUsedAt: integer('last_used_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`0`),
  },
  //로그인 세션 테이블의 유저아이디 컬럼에 인덱스 생성하는코드
  //(t)=> 현재테이블의 컬럼 객체를 전달받는 함수
  //[]인덱스 등의 추가 테이블 설정을 담는 배열
  // index()인덱스 정의 함수 'login_sessions_user_id_idx' 인덱스 이름
  // .on(t.userId)인덱스를 적용할 컬럼
  (t) => [index('login_sessions_user_id_idx').on(t.userId)],
)

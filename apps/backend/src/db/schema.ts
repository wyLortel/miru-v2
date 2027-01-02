// DB 표의 TypeScript 모양 — 쿼리 타입용이다. 진짜 규칙(CHECK·복합 FK·STRICT)은 손으로 쓴 SQL이 정한다.
// drizzle/0002_users_align.sql · 0003_first_tables.sql(05 14절) · 0004_draft_first_slot.sql이 원본이고, 이 파일은 그 칸을 그대로 적는다.
// 왜 손으로 쓴 SQL인가: drizzle-kit은 STRICT·GLOB CHECK·식 인덱스를 못 만들고, 표를 다시 만들 때 쓰는
//   PRAGMA foreign_keys=OFF를 D1이 무시해 CASCADE로 자식 줄이 지워진다(14-0, 스펙 03 정한 것 4).
//   → `pnpm db:generate`로 마이그레이션을 만들지 않는다. 칸을 바꾸면 새 SQL 파일 + 이 파일을 함께 고친다.
//   둘이 어긋나면 test/schema.test.ts [AC-1.2]가 빨개진다.
// 시각: users·login_sessions는 기존 로그인 코드가 Date를 써서 timestamp_ms, 새 표는 readNow()와 같은 number(epoch ms, DC-32).
import { primaryKey, sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'

// ───── 1. 학생과 로그인 ─────
export const users = sqliteTable('users', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  googleSub: text('google_sub').notNull().unique(),
  email: text('email'), // 늘 NULL(D-045-1, DB CHECK)
  aiConsentVersion: text('ai_consent_version').notNull(), // 동의한 판(D-074)
  aiConsentAt: integer('ai_consent_at', { mode: 'timestamp_ms' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
})

export const loginSessions = sqliteTable('login_sessions', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(), // 쿠키 원값의 SHA-256 hex. 원값은 저장하지 않음
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(), // 로그인 후 총시간 한도
  revokedAt: integer('revoked_at', { mode: 'timestamp_ms' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }).notNull(), // 오래 안 쓰면 만료
})

// ───── 2. 대화 (쉬는 동안만 줄이 있음) ─────
export const talks = sqliteTable('talks', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  questionCode: text('question_code').notNull(),
  kind: text('kind', { enum: ['explore', 'probe', 'scene'] }).notNull(),
  targetSentenceId: text('target_sentence_id'),
  sceneId: text('scene_id'),
  questionVersion: integer('question_version').notNull(),
  promptVersion: integer('prompt_version').notNull(),
  version: integer('version').notNull().default(0),
  tipShown: integer('tip_shown').notNull().default(0),
  howToSayTurnsLeft: integer('how_to_say_turns_left').notNull().default(0),
  consecutiveQuestions: integer('consecutive_questions').notNull().default(0),
  progressSignalSent: integer('progress_signal_sent').notNull().default(0),
  wrapupSuggestions: integer('wrapup_suggestions').notNull().default(0),
  pendingReplyTo: text('pending_reply_to'),
  batchToken: text('batch_token'), // 묶음 표시(DC-37)
  createdAt: integer('created_at').notNull(),
  lastStudentMessageAt: integer('last_student_message_at'),
})

export const talkMessages = sqliteTable('talk_messages', {
  id: text('id').primaryKey(),
  talkId: text('talk_id').notNull(),
  userId: text('user_id').notNull(),
  position: integer('position').notNull(),
  role: text('role', { enum: ['student', 'ai'] }).notNull(),
  bodyEnc: text('body_enc').notNull(),
  aiKind: text('ai_kind', { enum: ['reply', 'notice'] }),
  clientSendId: text('client_send_id'),
  replyTo: text('reply_to'),
  stuckButton: text('stuck_button', { enum: ['cant_remember', 'ask_differently'] }),
  turnKind: text('turn_kind'), // 값 목록은 Zod(14-0 M1)
  shape: text('shape'),
  targetSlotKey: text('target_slot_key'),
  excludedReason: text('excluded_reason', { enum: ['skipped', 'removed', 'edited'] }),
  createdAt: integer('created_at').notNull(),
})

export const talkSlotStates = sqliteTable(
  'talk_slot_states',
  {
    talkId: text('talk_id').notNull(),
    slotKey: text('slot_key').notNull(),
    userId: text('user_id').notNull(),
    askedCount: integer('asked_count').notNull().default(0),
    closedReason: text('closed_reason', { enum: ['skipped', 'limit'] }),
    confirmUsed: integer('confirm_used').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.talkId, t.slotKey] })],
)

// ───── 3. 칸 초안 (대화가 지워져도 남음, D-045-2) ─────
export const slotDrafts = sqliteTable('slot_drafts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  questionCode: text('question_code').notNull(),
  slotKey: text('slot_key').notNull(),
  position: integer('position').notNull(),
  bodyEnc: text('body_enc').notNull(),
  sourceMessageId: text('source_message_id'), // 대화를 지우면 SET NULL
  sourceFragmentNo: integer('source_fragment_no'),
  excludedReason: text('excluded_reason', { enum: ['skipped', 'removed', 'edited'] }),
  questionVersion: integer('question_version').notNull(),
  promptVersion: integer('prompt_version').notNull(),
  sceneId: text('scene_id'),
  createdAt: integer('created_at').notNull(),
  firstSlotKey: text('first_slot_key'), // 학생이 옮겼으면 처음 담긴 칸(0004)
})

// ───── 4. 내 답변 ─────
export const answers = sqliteTable('answers', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  questionCode: text('question_code').notNull(),
  version: integer('version').notNull().default(0),
  completedAt: integer('completed_at'),
  batchToken: text('batch_token'),
  createdAt: integer('created_at').notNull(),
})

export const answerSentences = sqliteTable('answer_sentences', {
  id: text('id').primaryKey(),
  answerId: text('answer_id').notNull(),
  userId: text('user_id').notNull(),
  slotKey: text('slot_key').notNull(),
  position: integer('position').notNull(),
  bodyEnc: text('body_enc').notNull(),
  questionVersion: integer('question_version').notNull(),
  promptVersion: integer('prompt_version').notNull(),
  fromObservation: integer('from_observation').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  editedAt: integer('edited_at'),
})

// ───── 4-2. 모티베이션 그래프 (D-052) ─────
export const graphScenes = sqliteTable('graph_scenes', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  pointEnc: text('point_enc').notNull(),
  lineEnc: text('line_enc'),
  nameEnc: text('name_enc'),
  memoEnc: text('memo_enc'),
  clientSendId: text('client_send_id').notNull(),
  version: integer('version').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const graphReflections = sqliteTable('graph_reflections', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  kind: text('kind', { enum: ['rise', 'fall', 'values', 'criteria'] }).notNull(),
  bodyEnc: text('body_enc').notNull(),
  sourcesEnc: text('sources_enc'),
  version: integer('version').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

// ───── 5. AI 호출 수 ─────
export const aiUsage = sqliteTable(
  'ai_usage',
  {
    userId: text('user_id').notNull(),
    dayKst: text('day_kst').notNull(), // 한국 날짜 'YYYY-MM-DD'(D-048)
    count: integer('count').notNull().default(0),
    batchToken: text('batch_token'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.dayKst] })],
)

export const aiUsageTotal = sqliteTable('ai_usage_total', {
  dayKst: text('day_kst').primaryKey(),
  count: integer('count').notNull().default(0),
  batchToken: text('batch_token'),
  failCount: integer('fail_count').notNull().default(0),
  fallbackCount: integer('fallback_count').notNull().default(0),
  inputTokens: integer('input_tokens').notNull().default(0),
})

export const dailyCounts = sqliteTable(
  'daily_counts',
  {
    dayKst: text('day_kst').notNull(),
    name: text('name').notNull(), // 값 목록은 Zod(14-0 M1)
    n: integer('n').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.dayKst, t.name] })],
)

// ───── 6. 운영 (학생 번호·글 없음) ─────
export const keyCanaries = sqliteTable('key_canaries', {
  keyVersion: text('key_version').primaryKey(),
  canaryEnc: text('canary_enc').notNull(),
  createdAt: integer('created_at').notNull(),
})

export const opsHeartbeat = sqliteTable('ops_heartbeat', {
  job: text('job').primaryKey(),
  lastAt: integer('last_at'),
  lastCount: integer('last_count'),
})

export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(),
  aiCallsEnabled: integer('ai_calls_enabled').notNull().default(0),
  updatedAt: integer('updated_at'),
})

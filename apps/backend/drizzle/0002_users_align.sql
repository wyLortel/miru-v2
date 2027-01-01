-- 0002_users_align.sql — 기존 users·login_sessions를 1차 모양으로 맞춘다(05 14-1, 14-0 M2). #106
--
-- 왜 다시 만드나: STRICT·CHECK·NOT NULL은 ALTER TABLE로 더할 수 없다(SQLite). 칸 하나 더하기로는
--   초 단위 시각(DC-32)과 동의 칸 NOT NULL(D-074)을 DB가 막게 할 수 없다.
-- 왜 지금 한 번뿐인가: D1은 외래 키를 끌 수 없어 부모 표 DROP이 CASCADE로 자식 줄을 지운다(14-0).
--   지금은 학생 글 표가 없어서 지워질 것은 시험 계정과 세션뿐이다. 이 파일 뒤로는 부모 표 DROP 금지(M3,
--   harness:check가 막는다 — 이 파일만 예외).
-- 기존 줄은 옮기지 않는다(2027-01-01 우영): 동의 기록이 없어 NOT NULL을 지킬 수 없고, 잃는 것은 "다시 로그인"뿐.
-- 규칙: 시각 = epoch ms INTEGER, SQL 안에서 현재 시각을 읽지 않는다(BR-522).

-- 자식 먼저: users를 지우면 어차피 CASCADE로 비지만, 순서를 드러내려고 먼저 지운다.
DROP TABLE login_sessions;
--> statement-breakpoint
DROP TABLE users;
--> statement-breakpoint
CREATE TABLE users (
  id                 TEXT    NOT NULL PRIMARY KEY,
  google_sub         TEXT    NOT NULL UNIQUE,
  email              TEXT    CHECK (email IS NULL),                                                          -- 저장하지 않는다(D-045-1)
  ai_consent_version TEXT    NOT NULL CHECK (ai_consent_version <> '' AND ai_consent_version NOT GLOB '*[^a-z0-9_.-]*'), -- 동의한 판(D-074). 지금 판은 코드 상수
  ai_consent_at      INTEGER NOT NULL CHECK (ai_consent_at >= 1600000000000),
  created_at         INTEGER NOT NULL CHECK (created_at >= 1600000000000)
) STRICT;
--> statement-breakpoint
-- 설계(05 1절)와 다른 점(2027-01-01 우영): id = UUID, 쿠키 해시는 token_hash(hex 64자), 총시간 한도 expires_at 유지.
-- 쿠키 원값을 저장하지 않는다는 보안 효과는 같다.
CREATE TABLE login_sessions (
  id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
  user_id      TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT    NOT NULL CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'),  -- SHA-256 hex. 원값이 들어오지 않게
  expires_at   INTEGER NOT NULL CHECK (expires_at >= created_at),
  revoked_at   INTEGER CHECK (revoked_at IS NULL OR revoked_at >= created_at),
  created_at   INTEGER NOT NULL CHECK (created_at >= 1600000000000),
  last_used_at INTEGER NOT NULL CHECK (last_used_at >= created_at)
) STRICT;
--> statement-breakpoint
CREATE UNIQUE INDEX uk_login_sessions_token ON login_sessions(token_hash);
--> statement-breakpoint
CREATE INDEX idx_login_sessions_user ON login_sessions(user_id);  -- 모든 기기 로그아웃, 탈퇴 이어 지우기

-- 0003_first_tables.sql — MIRU 1차 표(05 14절 DDL 그대로, users·login_sessions는 0002). #106
-- 규칙: 시각 = epoch ms INTEGER(DC-32), 한국 날짜 = 'YYYY-MM-DD' TEXT, 참/거짓 = INTEGER 0/1,
--       학생 글 = 'v1:' + base64url(IV 12바이트 || 암호문+태그) TEXT(BR-512), 학생 글 표의 id = 앱 UUID v4 TEXT(DC-33).
-- SQL 안에서 현재 시각을 읽지 않는다(BR-522). 기본값에도 시각 함수를 쓰지 않는다.
-- 암호문 하한 41자 = 'v1:'(3) + base64url 패딩 없음(IV 12 + 평문 0 + 태그 16 = 28바이트 → 38자).
-- 부모 표(users·talks·talk_messages·answers·answer_sentences·graph_scenes)는 뒤 마이그레이션에서 DROP하지 않는다(14-0 M3).
-- 자주 바뀔 값(turn_kind·ops_heartbeat.job·daily_counts.name)은 글자 꼴만 DB가, 값 목록은 Zod가 본다(14-0 M1).
-- 손으로 쓴 SQL이다(drizzle-kit은 STRICT·GLOB CHECK·식 인덱스를 못 만든다, 스펙 03 정한 것 4). schema.ts와의 일치는 test/schema.test.ts [AC-1.2].

-- ───────────── 2. 대화 (쉬는 동안만 줄이 있음) ─────────────
CREATE TABLE talks (
  id                         TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND substr(id,15,1) = '4'),
  user_id                    TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_code              TEXT    NOT NULL CHECK (question_code <> '' AND question_code NOT GLOB '*[^a-z0-9_]*'),
  kind                       TEXT    NOT NULL CHECK (kind IN ('explore','probe','scene')),  -- scene = 그래프 장면 대화(D-052)
  target_sentence_id         TEXT,
  scene_id                   TEXT,                                -- 장면 대화만. 문항 코드는 숨은 문항 'graph_scene'(DC-46)
  question_version           INTEGER NOT NULL CHECK (question_version >= 1),
  prompt_version             INTEGER NOT NULL CHECK (prompt_version >= 1),
  -- state 칸 없앰(D-050): 숨 고르기(hold)가 없어져 대화 상태 값이 하나뿐이 됨
  version                    INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  tip_shown                  INTEGER NOT NULL DEFAULT 0 CHECK (tip_shown IN (0,1)),          -- 옛 이름 caution_notified. 중립 이름(최종 점검 반영)
  how_to_say_turns_left      INTEGER NOT NULL DEFAULT 0 CHECK (how_to_say_turns_left >= 0),
  consecutive_questions      INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_questions >= 0),
  progress_signal_sent       INTEGER NOT NULL DEFAULT 0 CHECK (progress_signal_sent IN (0,1)),
  wrapup_suggestions         INTEGER NOT NULL DEFAULT 0 CHECK (wrapup_suggestions BETWEEN 0 AND 2),
  -- 1차에서 뺌(D-046, 06_도메인분석/09 X2): 관찰 후보 보관 칸 4개. 다시 켤 때 0002로 되살림.
  -- observation_candidates_enc TEXT    CHECK (observation_candidates_enc IS NULL OR (
  --                              observation_candidates_enc GLOB 'v[1-9]*:*' AND length(observation_candidates_enc) >= 43
  --                              AND substr(observation_candidates_enc, instr(observation_candidates_enc, ':') + 1) NOT GLOB '*[^A-Za-z0-9_-]*')),
  -- observation_candidate_id   TEXT    CHECK (observation_candidate_id IS NULL OR length(observation_candidate_id) = 36),
  -- observation_for_version    INTEGER CHECK (observation_for_version IS NULL OR observation_for_version >= 0),
  -- observation_for_draft_ids  TEXT    CHECK (observation_for_draft_ids IS NULL OR json_valid(observation_for_draft_ids)),
  pending_reply_to           TEXT    CHECK (pending_reply_to IS NULL OR length(pending_reply_to) = 36), -- FK 없음(04 4-3)
  batch_token                TEXT    CHECK (batch_token IS NULL OR length(batch_token) >= 16),        -- 묶음 표시. 로그 request_id와 다른 새 난수
  created_at                 INTEGER NOT NULL CHECK (created_at >= 1600000000000),
  last_student_message_at    INTEGER CHECK (last_student_message_at IS NULL OR last_student_message_at >= created_at),
  -- UK①은 표 제약이 아니라 표 밖 이름 붙은 유일 인덱스 uk_talks_q(아래). 표 제약의 자동 인덱스는 DROP INDEX가 거절되어
  --   나중에 정책을 바꾸려면 talks를 다시 만들어야 한다(M3 금지). 이름 붙은 인덱스는 지우고 다시 만들 수 있다(D-055-6, 15-10).
  UNIQUE (id, user_id),                                           -- 자식 복합 FK의 짝
  CHECK ((kind = 'probe') = (target_sentence_id IS NOT NULL)),
  CHECK ((kind = 'scene') = (scene_id IS NOT NULL)),                -- D-052
  CHECK ((kind = 'scene') = (question_code = 'graph_scene')),        -- 장면 대화는 숨은 문항 하나에만. 장면마다 대화 하나(uk_talks_q, D-055-6)
  -- CHECK ((observation_candidates_enc IS NULL) = (observation_candidate_id IS NULL)),  -- 1차에서 뺌(D-046)
  FOREIGN KEY (target_sentence_id, user_id) REFERENCES answer_sentences(id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (scene_id, user_id)           REFERENCES graph_scenes(id, user_id)     ON DELETE CASCADE  -- 장면을 지우면 그 장면 대화도
) STRICT;
CREATE INDEX idx_talks_target ON talks(target_sentence_id) WHERE target_sentence_id IS NOT NULL; -- 되묻던 문장을 뺄 때
CREATE INDEX idx_talks_scene  ON talks(scene_id)           WHERE scene_id IS NOT NULL;           -- 장면을 지울 때(D-052)
CREATE UNIQUE INDEX uk_talks_q ON talks(user_id, question_code, ifnull(scene_id, ''));         -- UK① 학생×문항(장면이면 ×장면) 진행 중 대화 하나 + user_id FK 자식 인덱스(D-055-6)

CREATE TABLE talk_messages (
  id               TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND substr(id,15,1) = '4'),
  talk_id          TEXT    NOT NULL,
  user_id          TEXT    NOT NULL,
  position         INTEGER NOT NULL CHECK (position >= 0),
  role             TEXT    NOT NULL CHECK (role IN ('student','ai')),
  body_enc         TEXT    NOT NULL CHECK (body_enc GLOB 'v[1-9]*:*' AND length(body_enc) >= 41
                             AND substr(body_enc, instr(body_enc, ':') + 1) NOT GLOB '*[^A-Za-z0-9_-]*'),
  ai_kind          TEXT    CHECK (ai_kind IS NULL OR ai_kind IN ('reply','notice')),
  client_send_id   TEXT    CHECK (client_send_id IS NULL OR (length(client_send_id) = 36 AND substr(client_send_id,15,1) = '4'
                             AND client_send_id NOT GLOB '*[^0-9a-f-]*')),  -- UUID v4 꼴만(평문 칸이 되지 않게, 최종 점검 반영)
  reply_to         TEXT,
  -- (D-074로 뺌) ai_eligible INTEGER — 글마다 전송 자격. 동의 없이 쓰인 글이 없어 뺐다
  stuck_button     TEXT    CHECK (stuck_button IS NULL OR stuck_button IN ('cant_remember','ask_differently')),
  turn_kind        TEXT    CHECK (turn_kind IS NULL OR (turn_kind <> '' AND turn_kind NOT GLOB '*[^a-z0-9_]*')),  -- 값 목록은 Zod가 검사(14-0 M1)
  shape            TEXT    CHECK (shape IS NULL OR (shape <> '' AND shape NOT GLOB '*[^a-z0-9_]*')),
  target_slot_key  TEXT    CHECK (target_slot_key IS NULL OR (target_slot_key <> '' AND target_slot_key NOT GLOB '*[^a-z0-9_]*')),
  excluded_reason  TEXT    CHECK (excluded_reason IS NULL OR excluded_reason IN ('skipped','removed','edited')),
  created_at       INTEGER NOT NULL CHECK (created_at >= 1600000000000),
  UNIQUE (talk_id, id),                                           -- 답장 복합 FK의 짝 + 대화별 말 찾기
  CHECK (
    (role = 'student' AND client_send_id IS NOT NULL AND ai_kind IS NULL AND reply_to IS NULL
                      AND turn_kind IS NULL AND shape IS NULL AND target_slot_key IS NULL)
    OR
    (role = 'ai' AND client_send_id IS NULL AND stuck_button IS NULL  -- (D-074) ai_eligible = 0 조건 뺌
                 AND ai_kind IS NOT NULL AND ((ai_kind = 'reply') = (reply_to IS NOT NULL)))
  ),
  FOREIGN KEY (talk_id, user_id)  REFERENCES talks(id, user_id)          ON DELETE CASCADE,
  FOREIGN KEY (talk_id, reply_to) REFERENCES talk_messages(talk_id, id)  ON DELETE CASCADE
) STRICT;
CREATE UNIQUE INDEX uk_msg_send  ON talk_messages(talk_id, client_send_id) WHERE client_send_id IS NOT NULL; -- UK② 같은 전송
CREATE UNIQUE INDEX uk_msg_reply ON talk_messages(talk_id, reply_to)       WHERE reply_to IS NOT NULL;       -- UK③ 답 하나

CREATE TABLE talk_slot_states (
  talk_id       TEXT    NOT NULL,
  slot_key      TEXT    NOT NULL CHECK (slot_key <> '' AND slot_key NOT GLOB '*[^a-z0-9_]*'),
  user_id       TEXT    NOT NULL,
  asked_count   INTEGER NOT NULL DEFAULT 0 CHECK (asked_count BETWEEN 0 AND 3),
  closed_reason TEXT    CHECK (closed_reason IS NULL OR closed_reason IN ('skipped','limit')),
  confirm_used  INTEGER NOT NULL DEFAULT 0 CHECK (confirm_used IN (0,1)),
  PRIMARY KEY (talk_id, slot_key),
  FOREIGN KEY (talk_id, user_id) REFERENCES talks(id, user_id) ON DELETE CASCADE
) STRICT;

-- ───────────── 3. 칸 초안 (학생×문항에 붙음, 대화가 지워져도 남음) ─────────────
CREATE TABLE slot_drafts (
  id                 TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND substr(id,15,1) = '4'),
  user_id            TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_code      TEXT    NOT NULL CHECK (question_code <> '' AND question_code NOT GLOB '*[^a-z0-9_]*'),
  slot_key           TEXT    NOT NULL CHECK (slot_key <> '' AND slot_key NOT GLOB '*[^a-z0-9_]*'),
  position           INTEGER NOT NULL CHECK (position >= 0),
  body_enc           TEXT    NOT NULL CHECK (body_enc GLOB 'v[1-9]*:*' AND length(body_enc) >= 41
                               AND substr(body_enc, instr(body_enc, ':') + 1) NOT GLOB '*[^A-Za-z0-9_-]*'),
  source_message_id  TEXT    REFERENCES talk_messages(id) ON DELETE SET NULL,  -- 단일 칸 FK (복합으로 묶지 않음, 04 DC-34)
  source_fragment_no INTEGER CHECK (source_fragment_no IS NULL OR source_fragment_no >= 0),
  -- (D-074로 뺌) ai_eligible INTEGER — 글마다 전송 자격. 동의 없이 쓰인 글이 없어 뺐다
  excluded_reason    TEXT    CHECK (excluded_reason IS NULL OR excluded_reason IN ('skipped','removed','edited')),
  question_version   INTEGER NOT NULL CHECK (question_version >= 1),
  prompt_version     INTEGER NOT NULL CHECK (prompt_version >= 1),
  scene_id           TEXT,                                          -- 장면 칸 글만(D-052). 문항 코드 'graph_scene'일 때만
  created_at         INTEGER NOT NULL CHECK (created_at >= 1600000000000),
  UNIQUE (source_message_id, source_fragment_no),                 -- 같은 조각은 한 칸에만 + FK 자식 인덱스
  CHECK ((question_code = 'graph_scene') = (scene_id IS NOT NULL)),
  FOREIGN KEY (scene_id, user_id) REFERENCES graph_scenes(id, user_id) ON DELETE CASCADE  -- 장면을 지우면 그 칸 글도
) STRICT;
CREATE INDEX idx_drafts_owner  ON slot_drafts(user_id, question_code, slot_key, position);     -- 패널·정리·목록 수
CREATE INDEX idx_drafts_scene  ON slot_drafts(scene_id, slot_key, position) WHERE scene_id IS NOT NULL; -- 장면 카드 칸 글(D-052)
-- 조각 번호 뒷정리(source_message_id IS NULL ...)는 위 UNIQUE 인덱스로 찾는다(따로 만들지 않음, EXPLAIN 확인).

-- ───────────── 4. 내 답변 ─────────────
CREATE TABLE answers (
  id            TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND substr(id,15,1) = '4'),
  user_id       TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_code TEXT    NOT NULL CHECK (question_code <> '' AND question_code NOT GLOB '*[^a-z0-9_]*'),
  version       INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  completed_at  INTEGER CHECK (completed_at IS NULL OR completed_at >= created_at),
  batch_token   TEXT    CHECK (batch_token IS NULL OR length(batch_token) >= 16),
  created_at    INTEGER NOT NULL CHECK (created_at >= 1600000000000),
  UNIQUE (user_id, question_code),                                -- UK④
  UNIQUE (id, user_id)                                            -- 자식 복합 FK의 짝
) STRICT;

CREATE TABLE answer_sentences (
  id               TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND substr(id,15,1) = '4'),
  answer_id        TEXT    NOT NULL,
  user_id          TEXT    NOT NULL,
  slot_key         TEXT    NOT NULL CHECK (slot_key <> '' AND slot_key NOT GLOB '*[^a-z0-9_]*'),
  position         INTEGER NOT NULL CHECK (position >= 0),
  body_enc         TEXT    NOT NULL CHECK (body_enc GLOB 'v[1-9]*:*' AND length(body_enc) >= 41
                             AND substr(body_enc, instr(body_enc, ':') + 1) NOT GLOB '*[^A-Za-z0-9_-]*'),
  question_version INTEGER NOT NULL CHECK (question_version >= 1),
  prompt_version   INTEGER NOT NULL CHECK (prompt_version >= 1),
  from_observation INTEGER NOT NULL DEFAULT 0 CHECK (from_observation IN (0,1)),
  -- (D-074로 뺌) ai_eligible INTEGER — 글마다 전송 자격. 동의 없이 쓰인 글이 없어 뺐다
  created_at       INTEGER NOT NULL CHECK (created_at >= 1600000000000),
  edited_at        INTEGER CHECK (edited_at IS NULL OR edited_at >= created_at),
  UNIQUE (id, user_id),                                           -- talks.target_sentence_id 복합 FK의 짝
  FOREIGN KEY (answer_id, user_id) REFERENCES answers(id, user_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX idx_sentences_answer ON answer_sentences(answer_id, slot_key, position);         -- 칸별 읽기 + FK 자식

-- 1차에서 뺌(D-046, 06_도메인분석/09 X1): 확인한 관찰 표. 관찰은 화면에만 보이고,
-- 학생이 고쳐 쓴 글만 answer_sentences(from_observation=1)로 남는다. 다시 켤 때 아래를 0002로 옮긴다.
-- CREATE TABLE answer_observations (
--   id                    TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND substr(id,15,1) = '4'),
--   answer_id             TEXT    NOT NULL,
--   user_id               TEXT    NOT NULL,
--   position              INTEGER NOT NULL CHECK (position >= 0),
--   body_enc              TEXT    NOT NULL CHECK (body_enc GLOB 'v[1-9]*:*' AND length(body_enc) >= 43
--                                   AND substr(body_enc, instr(body_enc, ':') + 1) NOT GLOB '*[^A-Za-z0-9_-]*'),
--   evidence_sentence_ids TEXT    NOT NULL CHECK (json_valid(evidence_sentence_ids)
--                                   AND json_type(evidence_sentence_ids) = 'array'
--                                   AND json_array_length(evidence_sentence_ids) >= 2),  -- 저장 때 2개 이상(BR-213). FK 아님
--   prompt_version        INTEGER NOT NULL CHECK (prompt_version >= 1),
--   confirmed_at          INTEGER NOT NULL CHECK (confirmed_at >= 1600000000000),
--   FOREIGN KEY (answer_id, user_id) REFERENCES answers(id, user_id) ON DELETE CASCADE
-- ) STRICT;
-- CREATE INDEX idx_observations_answer ON answer_observations(answer_id, position);            -- 관찰 상자 + FK 자식

-- ───────────── 4-2. 모티베이션 그래프 (D-052 — 1차 기본 기능) ─────────────
-- 시기·높이도 잠근다(DC-47): 평문에는 번호·주인·시각·판만. 정렬·선 계산은 코드(BR-808).
CREATE TABLE graph_scenes (
  id             TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND substr(id,15,1) = '4'),
  user_id        TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  point_enc      TEXT    NOT NULL CHECK (point_enc GLOB 'v[1-9]*:*' AND length(point_enc) >= 41
                             AND substr(point_enc, instr(point_enc, ':') + 1) NOT GLOB '*[^A-Za-z0-9_-]*'),   -- 잠근 {"p":시기 코드,"h":1~5 또는 null}. 높이는 학생이 고름(BR-320)
  line_enc       TEXT    CHECK (line_enc IS NULL OR (line_enc GLOB 'v[1-9]*:*' AND length(line_enc) >= 41
                             AND substr(line_enc, instr(line_enc, ':') + 1) NOT GLOB '*[^A-Za-z0-9_-]*')),   -- D-071: 한 줄이 생기기 전 NULL
  name_enc       TEXT    CHECK (name_enc IS NULL OR (name_enc GLOB 'v[1-9]*:*' AND length(name_enc) >= 41
                             AND substr(name_enc, instr(name_enc, ':') + 1) NOT GLOB '*[^A-Za-z0-9_-]*')),  -- 장면 이름(D-053-4). 학생이 붙임, 선택
  memo_enc       TEXT    CHECK (memo_enc IS NULL OR (memo_enc GLOB 'v[1-9]*:*' AND length(memo_enc) >= 41
                             AND substr(memo_enc, instr(memo_enc, ':') + 1) NOT GLOB '*[^A-Za-z0-9_-]*')),  -- 시기 메모, 선택. AI에 보내지 않음
  -- (D-074로 뺌) ai_eligible INTEGER — 글마다 전송 자격. 동의 없이 쓰인 글이 없어 뺐다
  client_send_id TEXT    NOT NULL CHECK (length(client_send_id) = 36 AND substr(client_send_id,15,1) = '4'
                             AND client_send_id NOT GLOB '*[^0-9a-f-]*'),   -- 두 번 눌러도 장면 하나
  version        INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  -- batch_token 칸 없음(교차검토 X1): 보내기는 부모를 바꾸지 않는 복사라 INSERT … WHERE EXISTS(id·user_id·version) 한 문장으로 충분
  created_at     INTEGER NOT NULL CHECK (created_at >= 1600000000000),
  updated_at     INTEGER NOT NULL CHECK (updated_at >= created_at),
  UNIQUE (user_id, client_send_id),                               -- 같은 전송 + user_id FK 자식 인덱스
  UNIQUE (id, user_id)                                            -- talks·slot_drafts 복합 FK의 짝
) STRICT;

CREATE TABLE graph_reflections (                                  -- 공통점 메모: 학생이 직접 쓴 글(BR-209)
  id          TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND substr(id,15,1) = '4'),
  user_id     TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT    NOT NULL CHECK (kind IN ('rise','fall','values','criteria')),  -- 오를 때 공통점 / 내릴 때 공통점 / 소중히 여기는 것 / 회사를 고르는 기준(D-054)
  body_enc    TEXT    NOT NULL CHECK (body_enc GLOB 'v[1-9]*:*' AND length(body_enc) >= 41
                             AND substr(body_enc, instr(body_enc, ':') + 1) NOT GLOB '*[^A-Za-z0-9_-]*'),
  sources_enc TEXT    CHECK (sources_enc IS NULL OR (sources_enc GLOB 'v[1-9]*:*' AND length(sources_enc) >= 41
                             AND substr(sources_enc, instr(sources_enc, ':') + 1) NOT GLOB '*[^A-Za-z0-9_-]*')),  -- 잠근 근거 장면 번호 목록(D-056-2). 평문이면 어느 장면이 하락 쪽인지 보임(DC-47)
  -- (D-074로 뺌) ai_eligible INTEGER — 글마다 전송 자격. 동의 없이 쓰인 글이 없어 뺐다
  version     INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  created_at  INTEGER NOT NULL CHECK (created_at >= 1600000000000),
  updated_at  INTEGER NOT NULL CHECK (updated_at >= created_at),
  UNIQUE (user_id, kind)                                          -- 종류마다 하나 + user_id FK 자식 인덱스
) STRICT;

-- ───────────── 5. AI 호출 수 ─────────────
CREATE TABLE ai_usage (
  user_id     TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_kst     TEXT    NOT NULL CHECK (day_kst GLOB '[0-9][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  count       INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  batch_token TEXT    CHECK (batch_token IS NULL OR length(batch_token) >= 16),
  PRIMARY KEY (user_id, day_kst)
) STRICT;

CREATE TABLE ai_usage_total (                                     -- 학생 번호 없음
  day_kst        TEXT    NOT NULL PRIMARY KEY CHECK (day_kst GLOB '[0-9][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  count          INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  batch_token    TEXT    CHECK (batch_token IS NULL OR length(batch_token) >= 16),
  -- 최종 점검 반영(2026-12-25, 최종3 [2]·[8]): AI가 통째로 안 되는 날을 숫자로 알기 위한 칸. 학생 번호·글 없음.
  fail_count     INTEGER NOT NULL DEFAULT 0 CHECK (fail_count >= 0),      -- OpenAI 호출이 오류·시간초과·검사 탈락으로 끝난 수
  fallback_count INTEGER NOT NULL DEFAULT 0 CHECK (fallback_count >= 0),  -- 준비된 물음으로 대체한 턴 수(D-075: 검사 탈락만. 늦음 안내는 fail_count)
  input_tokens   INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0)     -- 응답 usage.input_tokens 날짜 합계(청구서 대조용)
) STRICT;

-- 최종 점검 반영(2026-12-25, 04_AI설계/08 1-1 (a2)): 하루 버튼·행동 횟수. 학생 번호·문항 코드 없음.
-- name 값 목록(btn_memory·btn_rephrase·btn_skip·btn_stop·delete_now)은 Zod가 검사(14-0 M1). 새 숫자는 줄로 더하므로 마이그레이션이 필요 없다.
CREATE TABLE daily_counts (
  day_kst TEXT    NOT NULL CHECK (day_kst GLOB '[0-9][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  name    TEXT    NOT NULL CHECK (name <> '' AND name NOT GLOB '*[^a-z0-9_]*'),
  n       INTEGER NOT NULL DEFAULT 0 CHECK (n >= 0),
  PRIMARY KEY (day_kst, name)
) STRICT;

-- ───────────── 6. 운영 (학생 번호·글 없음) ─────────────
CREATE TABLE key_canaries (
  key_version TEXT    NOT NULL PRIMARY KEY CHECK (key_version GLOB 'v[1-9]*' AND key_version NOT GLOB 'v*[^0-9]*'),
  canary_enc  TEXT    NOT NULL CHECK (canary_enc GLOB 'v[1-9]*:*' AND length(canary_enc) >= 43),
  created_at  INTEGER NOT NULL CHECK (created_at >= 1600000000000)
) STRICT;

CREATE TABLE ops_heartbeat (
  job        TEXT    NOT NULL PRIMARY KEY CHECK (job <> '' AND job NOT GLOB '*[^a-z0-9_]*'),  -- 값 목록은 Zod가 검사(14-0 M1)
  last_at    INTEGER CHECK (last_at IS NULL OR last_at >= 1600000000000),  -- cleanup·daily: 마지막 성공 / ai_auth_error: 마지막 발생
  last_count INTEGER CHECK (last_count IS NULL OR last_count >= 0)          -- cleanup: 지운 대화 수
) STRICT;

CREATE TABLE settings (                                           -- 한 줄짜리 비상 스위치
  id               INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  ai_calls_enabled INTEGER NOT NULL DEFAULT 0 CHECK (ai_calls_enabled IN (0,1)),
  updated_at       INTEGER CHECK (updated_at IS NULL OR updated_at >= 1600000000000)
) STRICT;

-- 처음 줄: 스위치는 꺼진 채로 시작(읽기 실패 = 꺼짐과 같은 쪽). 배포 확인 뒤 손으로 켠다.
INSERT INTO settings (id, ai_calls_enabled, updated_at) VALUES (1, 0, NULL);
INSERT INTO ops_heartbeat (job, last_at, last_count) VALUES ('cleanup', NULL, NULL), ('daily', NULL, NULL), ('ai_auth_error', NULL, NULL);

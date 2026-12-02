-- 습관 트래커 D1 데이터베이스 구조
-- 적용: npx wrangler d1 execute habit-tracker-db --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY,
  email       TEXT NOT NULL UNIQUE,
  pw_hash     TEXT NOT NULL,          -- PBKDF2-SHA256 결과 (원문 비밀번호는 저장하지 않음)
  pw_salt     TEXT NOT NULL,
  pw_iter     INTEGER NOT NULL,
  role        TEXT NOT NULL DEFAULT 'user',   -- 'user' | 'admin' (관리자 화면 단계에서 사용)
  created_at  INTEGER NOT NULL,       -- 밀리초 타임스탬프
  last_login  INTEGER,
  disabled_at INTEGER                 -- 정지된 시각 (NULL = 정상)
);

CREATE TABLE IF NOT EXISTS sessions (
  id          TEXT PRIMARY KEY,       -- 세션 토큰의 SHA-256 (토큰 원문은 쿠키에만)
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS user_data (
  user_id     TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data        TEXT NOT NULL,          -- 습관·일정·기념일·도전 JSON
  version     INTEGER NOT NULL,       -- 저장할 때마다 +1 (동시 수정 감지)
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_failures (
  key         TEXT NOT NULL,          -- 'login:이메일' | 'ip:주소' | 'signup:주소'
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_failures ON auth_failures(key, at);

-- 관리자 작업 기록 (누가 언제 무엇을 했는지)
CREATE TABLE IF NOT EXISTS admin_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id    TEXT NOT NULL,
  admin_email TEXT NOT NULL,
  action      TEXT NOT NULL,          -- suspend | unsuspend | make_admin | remove_admin | delete
  target_id   TEXT,
  target_email TEXT,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_log_at ON admin_log(at);

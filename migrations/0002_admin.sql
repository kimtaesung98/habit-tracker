-- 2단계(관리자 화면) 업그레이드 — 1단계 DB에 한 번만 실행하세요.
-- npx wrangler d1 execute habit-tracker-db --remote --file=migrations/0002_admin.sql
ALTER TABLE users ADD COLUMN disabled_at INTEGER;

CREATE TABLE IF NOT EXISTS admin_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id    TEXT NOT NULL,
  admin_email TEXT NOT NULL,
  action      TEXT NOT NULL,
  target_id   TEXT,
  target_email TEXT,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_log_at ON admin_log(at);

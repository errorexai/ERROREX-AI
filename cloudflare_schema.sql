-- Cloudflare D1 SQLite Schema for ERROREX AI Complete Backend
-- Apply with: npx wrangler d1 execute errorex-db --file=./cloudflare_schema.sql
-- (Also auto-initialized automatically by server.ts when CLOUDFLARE_D1_DATABASE_ID is configured.)

CREATE TABLE IF NOT EXISTS errorex_accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS errorex_profiles (
  user_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  appearance TEXT NOT NULL DEFAULT 'dark',
  shine_color TEXT NOT NULL DEFAULT 'royal-gold',
  default_language TEXT NOT NULL DEFAULT 'English',
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES errorex_accounts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS errorex_workspaces (
  user_id TEXT PRIMARY KEY,
  settings TEXT NOT NULL DEFAULT '{}',
  threads TEXT NOT NULL DEFAULT '[]',
  active_thread_id TEXT,
  history TEXT NOT NULL DEFAULT '[]',
  favorites TEXT NOT NULL DEFAULT '[]',
  drafts TEXT NOT NULL DEFAULT '[]',
  notifications TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES errorex_accounts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS errorex_backups (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  label TEXT NOT NULL,
  payload TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES errorex_accounts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_errorex_accounts_email
  ON errorex_accounts (email);

CREATE INDEX IF NOT EXISTS idx_errorex_backups_user_created
  ON errorex_backups (user_id, created_at DESC);

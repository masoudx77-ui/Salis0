-- Spexa — Cloudflare D1 (SQLite) initial schema
-- Apply locally:  npx wrangler d1 migrations apply spexa-db --local
-- Apply remote:   npx wrangler d1 migrations apply spexa-db --remote

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user', -- 'user' | 'admin'
  target_band REAL NOT NULL DEFAULT 6.5,
  exam_date TEXT,
  self_level TEXT, -- 'beginner' | 'intermediate' | 'upper_intermediate' | 'advanced'
  onboarded_at TEXT,
  keep_audio_history INTEGER NOT NULL DEFAULT 0, -- 0 = auto-delete after evaluation
  privacy_notice_accepted INTEGER NOT NULL DEFAULT 0,
  first_completed_session_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  part INTEGER NOT NULL, -- 1 | 2 | 3
  scenario_id TEXT NOT NULL,
  topic_label_fa TEXT,
  cue_card_json TEXT, -- JSON Part2Seed for resuming Part 2 sessions
  started_at TEXT NOT NULL,
  finished_at TEXT,
  overall_band REAL,
  audio_available INTEGER NOT NULL DEFAULT 0,
  provisional INTEGER NOT NULL DEFAULT 0,
  confidence TEXT, -- 'low' | 'medium' | 'high'
  report_tier TEXT NOT NULL DEFAULT 'basic', -- 'full' | 'basic'
  criteria_json TEXT, -- JSON matching EvaluationResult
  quota_charged INTEGER NOT NULL DEFAULT 0, -- 1 once first answer is submitted
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'completed'
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_started ON sessions(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS turns (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  question TEXT NOT NULL,
  transcript TEXT NOT NULL DEFAULT '',
  audio_url TEXT,
  audio_retained INTEGER NOT NULL DEFAULT 0,
  has_audio INTEGER NOT NULL DEFAULT 0,
  examiner_text TEXT NOT NULL DEFAULT '',
  stt_source TEXT, -- 'gemini_audio' | 'groq_whisper' | 'web_speech_demo'
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_turns_session_order ON turns(session_id, order_index ASC);

CREATE TABLE IF NOT EXISTS error_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  type TEXT NOT NULL, -- 'grammar' | 'vocabulary' | 'fluency' | 'pronunciation'
  user_said TEXT,
  better TEXT NOT NULL,
  explanation_fa TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_error_logs_user_type ON error_logs(user_id, type);

CREATE TABLE IF NOT EXISTS practice_plans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  date TEXT NOT NULL, -- YYYY-MM-DD (Asia/Tehran)
  focus_fa TEXT NOT NULL,
  drills_json TEXT NOT NULL, -- JSON string[] (3 drills)
  completed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_practice_plans_user_date ON practice_plans(user_id, date DESC);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan TEXT NOT NULL, -- 'free' | 'pro_monthly' | 'pro_yearly' | 'exam_sprint'
  status TEXT NOT NULL, -- 'active' | 'pending' | 'expired' | 'cancelled'
  expires_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_status ON subscriptions(user_id, status);

CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL, -- 'zarinpal' | 'bazaar_iab' | 'admin_manual'
  product_id TEXT NOT NULL, -- 'pro_monthly' | 'pro_yearly' | 'exam_sprint'
  token TEXT NOT NULL UNIQUE,
  ref_id TEXT,
  amount_tom INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL, -- 'pending' | 'verified' | 'cancelled' | 'refunded'
  verified_at TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_purchases_user_provider_status ON purchases(user_id, provider, status);

CREATE TABLE IF NOT EXISTS usage_counters (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  week_start TEXT NOT NULL, -- YYYY-MM-DD (Saturday, Asia/Tehran)
  month_start TEXT NOT NULL, -- YYYY-MM-01 (Asia/Tehran)
  sessions_used INTEGER NOT NULL DEFAULT 0,
  sessions_month_used INTEGER NOT NULL DEFAULT 0,
  daily_calls INTEGER NOT NULL DEFAULT 0,
  daily_date TEXT NOT NULL DEFAULT '',
  UNIQUE (user_id, week_start),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE, -- SHA-256 hex digest of single-use reset token
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);

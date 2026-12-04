-- Cloudflare D1 SQLite Schema for Ball vs Ball (Enterprise Security & Authoritative Economy)
-- Apply locally:  npx wrangler d1 execute ball-vs-ball-db --local --file=./schema.sql
-- Apply remotely: npx wrangler d1 execute ball-vs-ball-db --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT,
  -- Stores SHA-256 hashed Google user subject ID (minimal PII; raw sub & email are not stored)
  google_sub TEXT,
  avatar_url TEXT,
  -- Authoritative balance with strict SQLite non-negative constraint
  coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
  -- AES-256-GCM encrypted balance integrity envelope bound to user id
  encrypted_balance TEXT,
  -- HMAC-SHA256 signature binding server-issued guest UUID v4 sessions
  guest_hmac TEXT,
  is_guest INTEGER NOT NULL DEFAULT 0 CHECK (is_guest IN (0, 1)),
  unlocked_balls TEXT NOT NULL DEFAULT '[]',
  selected_character_id TEXT NOT NULL DEFAULT 'cyberstriker',
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
  elo_rating INTEGER NOT NULL DEFAULT 1000 CHECK (elo_rating >= 100),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_users_username ON users(username COLLATE NOCASE);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub);
CREATE INDEX IF NOT EXISTS idx_users_elo_rating ON users(elo_rating DESC, wins DESC);

-- Server-authoritative online match registry & settlement ledger
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  room_key_hash TEXT NOT NULL,
  p1_user_id TEXT NOT NULL,
  p2_user_id TEXT NOT NULL,
  arena_id TEXT NOT NULL,
  match_seed INTEGER NOT NULL DEFAULT 1337,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SETTLED', 'EXPIRED')),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at TEXT,
  duration_sec REAL NOT NULL DEFAULT 0,
  winner_user_id TEXT,
  winner_reward INTEGER NOT NULL DEFAULT 0,
  loser_reward INTEGER NOT NULL DEFAULT 0,
  p1_telemetry TEXT,
  p2_telemetry TEXT
);

CREATE INDEX IF NOT EXISTS idx_matches_room_status ON matches(room_key_hash, status);
CREATE INDEX IF NOT EXISTS idx_matches_started_at ON matches(started_at);

-- Rate-limited, deduplicated local/bot match sync ledger (enforces hourly coin cap & replay protection)
CREATE TABLE IF NOT EXISTS local_sync_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
  duration_sec REAL NOT NULL DEFAULT 0,
  did_win INTEGER NOT NULL DEFAULT 0,
  had_ko INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_local_sync_user_match ON local_sync_ledger(user_id, match_id);
CREATE INDEX IF NOT EXISTS idx_local_sync_user_created ON local_sync_ledger(user_id, created_at DESC);

-- Migration 0001: Enterprise Security, Minimal PII, Non-Negative Balance & Authoritative Economy Tables
-- Safe for existing D1 databases (idempotent table creation + additive column upgrades).
-- Run locally:  npx wrangler d1 execute ball-vs-ball-db --local --file=./migrations/0001_security_and_economy.sql
-- Run remotely: npx wrangler d1 execute ball-vs-ball-db --remote --file=./migrations/0001_security_and_economy.sql

-- 1. Authoritative online match registry & settlement ledger
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  room_key_hash TEXT NOT NULL,
  arena_id TEXT NOT NULL,
  p1_user_id TEXT NOT NULL,
  p2_user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SETTLED', 'EXPIRED')),
  started_at INTEGER NOT NULL,
  settled_at INTEGER,
  winner_user_id TEXT,
  p1_telemetry_json TEXT,
  p2_telemetry_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_matches_room_status ON matches(room_key_hash, status);
CREATE INDEX IF NOT EXISTS idx_matches_started_at ON matches(started_at);

-- 2. Rate-limited local Bot match sync ledger (enforces hourly coin cap & deduplication)
CREATE TABLE IF NOT EXISTS local_sync_ledger (
  match_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  coins_awarded INTEGER NOT NULL CHECK (coins_awarded >= 0),
  duration_sec REAL NOT NULL CHECK (duration_sec >= 15.0),
  did_win INTEGER NOT NULL CHECK (did_win IN (0, 1)),
  had_ko INTEGER NOT NULL DEFAULT 0 CHECK (had_ko IN (0, 1)),
  synced_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_local_sync_user_window ON local_sync_ledger(user_id, synced_at DESC);

-- 3. Non-negative balance safety trigger for pre-existing users tables created before CHECK (coins >= 0)
CREATE TRIGGER IF NOT EXISTS trg_users_coins_non_negative_insert
BEFORE INSERT ON users
FOR EACH ROW
WHEN NEW.coins < 0
BEGIN
  SELECT RAISE(ABORT, 'CHECK constraint failed: coins must be non-negative');
END;

CREATE TRIGGER IF NOT EXISTS trg_users_coins_non_negative_update
BEFORE UPDATE OF coins ON users
FOR EACH ROW
WHEN NEW.coins < 0
BEGIN
  SELECT RAISE(ABORT, 'CHECK constraint failed: coins must be non-negative');
END;

-- Add these tables to the existing cottonmouth-bigtop-requests D1 database.
-- Existing artist request tables remain unchanged.
CREATE TABLE IF NOT EXISTS community_users (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 handle TEXT NOT NULL UNIQUE COLLATE NOCASE,
 display_name TEXT NOT NULL,
 password_salt TEXT NOT NULL,
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('member','moderator','admin')),
 is_disabled INTEGER NOT NULL DEFAULT 0,
 muted_until TEXT,
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS community_sessions (
 token_hash TEXT PRIMARY KEY,
 user_id INTEGER NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS community_sessions_user ON community_sessions(user_id);
CREATE TABLE IF NOT EXISTS community_messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER NOT NULL REFERENCES community_users(id),
 body TEXT NOT NULL,
 is_removed INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS community_messages_user_time ON community_messages(user_id,created_at);
CREATE TABLE IF NOT EXISTS community_attempts (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 source_hash TEXT NOT NULL,
 kind TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS community_attempts_rate ON community_attempts(source_hash,kind,created_at);
CREATE TABLE IF NOT EXISTS community_reports (
 message_id INTEGER NOT NULL REFERENCES community_messages(id),
 reporter_id INTEGER NOT NULL REFERENCES community_users(id),
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 PRIMARY KEY(message_id,reporter_id)
);

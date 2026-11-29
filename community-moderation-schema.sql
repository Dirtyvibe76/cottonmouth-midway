-- Apply to the existing Cloudflare D1 database (same database as community_users).
-- This migration only adds an audit table; it does not modify existing members or chats.
CREATE TABLE IF NOT EXISTS community_moderation_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 actor_id INTEGER NOT NULL REFERENCES community_users(id),
 action TEXT NOT NULL,
 target_id INTEGER NOT NULL,
 note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS community_moderation_audit_recent
 ON community_moderation_audit(created_at);

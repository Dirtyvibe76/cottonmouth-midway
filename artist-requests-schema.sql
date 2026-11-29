-- Create this table inside the Cloudflare D1 database bound as ARTIST_REQUESTS_DB.
-- Review applications privately in the D1 console; do not expose this table via a GET API.
CREATE TABLE IF NOT EXISTS artist_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 artist_name TEXT NOT NULL,
 channel_url TEXT NOT NULL,
 videos_json TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 contact_email TEXT,
 rate_key TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','declined')),
 notification_status TEXT NOT NULL DEFAULT 'pending' CHECK(notification_status IN ('pending','sent','failed')),
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS artist_requests_recent_by_rate
 ON artist_requests(rate_key, created_at);
CREATE INDEX IF NOT EXISTS artist_requests_by_status
 ON artist_requests(status, created_at);

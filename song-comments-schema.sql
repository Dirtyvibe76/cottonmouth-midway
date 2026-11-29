-- Midway Music Tent comments; run in Cloudflare D1 cottonmouth-bigtop-requests.
CREATE TABLE IF NOT EXISTS song_comments (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 song_id TEXT NOT NULL,
 user_id INTEGER NOT NULL REFERENCES community_users(id),
 body TEXT NOT NULL,
 is_removed INTEGER NOT NULL DEFAULT 0 CHECK(is_removed IN (0,1)),
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS song_comments_song_live ON song_comments(song_id,is_removed,id);
CREATE INDEX IF NOT EXISTS song_comments_user_time ON song_comments(user_id,created_at);
CREATE TABLE IF NOT EXISTS song_comment_reports (
 comment_id INTEGER NOT NULL REFERENCES song_comments(id) ON DELETE CASCADE,
 reporter_id INTEGER NOT NULL REFERENCES community_users(id),
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 PRIMARY KEY(comment_id,reporter_id)
);

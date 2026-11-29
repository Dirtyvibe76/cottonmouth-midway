-- Living Midway: awards are fictional/non-transferable, not cash or redeemable prizes.
CREATE TABLE IF NOT EXISTS midway_discoveries (
 user_id INTEGER NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
 badge_id TEXT NOT NULL,
 found_at TEXT NOT NULL DEFAULT (datetime('now')),
 PRIMARY KEY(user_id,badge_id)
);
CREATE INDEX IF NOT EXISTS midway_discoveries_by_user ON midway_discoveries(user_id,found_at);
CREATE TABLE IF NOT EXISTS midway_live_show (
 id INTEGER PRIMARY KEY CHECK(id=1),
 title TEXT NOT NULL DEFAULT '',
 artist TEXT NOT NULL DEFAULT '',
 youtube_url TEXT NOT NULL DEFAULT '',
 start_at TEXT NOT NULL DEFAULT '',
 end_at TEXT NOT NULL DEFAULT '',
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO midway_live_show(id) VALUES(1);

# Music Tent song comments

The Music Tent at `/music` now has a discussion thread **per track**. Choosing a song in the jukebox loads its own comments. Everyone can read comments; only signed-in Midway members can post or report. Comments are plain text, not HTML. The ringmaster's verified admin account receives a visual badge.

## Deployment

- The Cloudflare D1 tables in `song-comments-schema.sql` must exist in the already bound `ARTIST_REQUESTS_DB` database (`cottonmouth-bigtop-requests`). The schema only creates `song_comments`, `song_comment_reports` and indexes; it does not change earlier community or Big Top tables.
- The Pages Function at `/api/community/song-comments` intentionally lives **under** `/api/community` because the existing Midway membership cookie is scoped to that path. Do not move the endpoint to `/api/song-comments` without also migrating cookie scope.
- All track IDs come from the current curated `music-library.js`. When adding tracks to the library, include their IDs in the endpoint's `known` allowlist or they won't accept comments.
- Song comments are limited to 500 characters. Members may post at most once every 20 seconds and 12 times per hour. Password and session handling are delegated to existing Midway member sessions.
- The original jukebox playback, album filtering, search and audio assets remain unchanged.

## Moderation

Staff can open `/moderation` and select **🎵 SONG COMMENTS** to see the latest 100 comments, including flagged reports and removed posts. Moderators can remove regular-member comments or dismiss reports. Administrators can also restore removed comments. Every moderation action is recorded in `community_moderation_audit`. Muted and disabled accounts cannot post.

Deleting a comment is a soft removal (`is_removed=1`); its text stays visible to moderators but not the public. The user-facing comments endpoint never returns removed comments or private account credentials. The report endpoint never exposes reporter identities.

**Note:** This is a public comment thread per track, not a private member conversation. Posting requires a Midway member account, but anyone may read the text. Apply retention and content rules consistent with the site's community rules.

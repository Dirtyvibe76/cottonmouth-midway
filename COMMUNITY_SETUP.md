# Midway Members and Chat

The public entrance page is `/members`. It supports adult (18+) account signup, password login, a single member-only common chat, message reporting, logout, and auto-refresh every ~6.5 seconds.

## Deploy and enable

This uses the same **Cloudflare Pages project** (`cottonmouth-midway`) and the existing Cloudflare D1 binding `ARTIST_REQUESTS_DB` currently pointing to `cottonmouth-bigtop-requests`. It does not modify Big Top submissions.

1. In Cloudflare D1 console for `cottonmouth-bigtop-requests`, execute each `CREATE TABLE` and `CREATE INDEX` statement in `community-schema.sql`. These only add `community_*` tables; they never drop or overwrite other tables.
2. In **Pages → cottonmouth-midway → Settings → Variables and secrets (Production)** add a **Secret** named `COMMUNITY_AUTH_SECRET`. Generate a unique random 32-byte hex value; never put it in GitHub.
3. Redeploy production (automatic GitHub merge or manual retry) so the secret is available. Confirm `GET https://cottonmouthclown.com/api/community?action=status` returns `{"ready":true}`.
4. Test registration, login, chat send and chat retrieval from a regular browser. The page shows a closed notice if the backend is unavailable.

## Community security and limits

- Registration accepts a unique handle, display name, and password (minimum 12 characters); no emails or public member directory. Password hashes use PBKDF2-SHA256 with a random per-user salt and two chained 100,000-iteration stages plus a private server-side pepper.
- Login uses a random 256-bit token stored **hashed** in D1; HttpOnly, Secure, SameSite=Lax cookie scoped to `/api/community` expires after 7 days. Explicit logout invalidates the server-side session.
- Username display and chat text are rendered through `textContent`, never unsafe HTML; messages max 400 chars. Guests cannot read chat or send messages.
- Rate limits: <=4 registrations per connection/24h; <=12 failed sign-ins/connection/30m; one chat every 6 seconds and <=7 posts/member/minute. Has a signup bot trap and origin checks on all POSTs. Abuse may still require manual intervention.
- Visitor must affirm 18+ and chat rules; no email verification or password reset currently available. Keep this limitation visible.
- D1 has private chat history and reports. **Do not expose D1 to the public.**
- Avoid unnecessary indefinite storage: periodically delete old `community_attempts`, expired `community_sessions` and out-of-retention chat messages; establish a retention policy.

## Moderation

```sql
-- Pending reports:
SELECT r.message_id,m.body,u.handle AS author,r.created_at
 FROM community_reports r
 JOIN community_messages m ON m.id=r.message_id
 JOIN community_users u ON u.id=m.user_id
 ORDER BY r.created_at DESC LIMIT 100;

-- Hide a violating message:
UPDATE community_messages SET is_removed=1 WHERE id=123;

-- Temporarily mute a user for one day:
UPDATE community_users SET muted_until=datetime('now','+1 day') WHERE handle='example';

-- Disable a user:
UPDATE community_users SET is_disabled=1 WHERE handle='example';

-- Clean up expired sessions and old login/sign-up attempt logs:
DELETE FROM community_sessions WHERE expires_at<=datetime('now');
DELETE FROM community_attempts WHERE created_at<datetime('now','-7 days');
```

`role` is reserved for future administrator/moderator capabilities; currently only Cloudflare D1 dashboard operators can moderate. Regular members cannot delete other people's chat or change membership privileges.

**IMPORTANT:** This is a modestly scaled fan chat using D1 and timed polling, not an unrestricted real-time messaging service. For heavy concurrent traffic or complex moderation, migrate the transport to Cloudflare Durable Objects/WebSockets with formal admin controls.

Password hashing uses two serial PBKDF2-HMAC-SHA256 derivations of 100,000 iterations each because the Cloudflare production runtime rejects more than 100,000 in one invocation. A 256-bit Cloudflare secret (\`COMMUNITY_AUTH_SECRET\`) is included as a site-side pepper and must never be exposed in client code. This is not identical to single-pass 200k PBKDF2; protect the secret and schedule a future Argon2id migration as the community grows.

# Midway Moderation Panel

Access: **https://cottonmouthclown.com/moderation**. The panel is restricted server-side to existing signed-in `moderator` and `admin` accounts. A staff link appears in the signed-in Members chat for those roles; a direct URL does not bypass authorization.

## One-time activation

1. Run the SQL in `community-moderation-schema.sql` inside Cloudflare D1 `cottonmouth-bigtop-requests`. It creates only an action audit table and index.
2. Create a normal member account through the public `/members` signup **for the actual site owner**, with a strong, unique password. **Do not guess which member belongs to the owner.**
3. After confirming the owner's exact handle in a private authenticated channel, promote only that account directly in D1:
   ```sql
   UPDATE community_users
   SET role='admin'
   WHERE handle='EXACT_OWNER_HANDLE' AND is_disabled=0;
   ```
   Confirm one row was affected and verify `SELECT id,handle,role FROM community_users WHERE handle='EXACT_OWNER_HANDLE';`. Never promote an arbitrary or first account automatically.
4. The owner signs out and signs back in, then visits `/moderation`. A fresh login is recommended so the new role is reflected.
5. Only an administrator can promote or demote moderators from the panel. The panel never grants the administrator role to anyone, including through public form submissions.

## Moderator capabilities

- Review message reports, view the most recent 100 chat posts, hide messages, and dismiss reports.
- Find members by handle or display name, temporarily mute (1, 24 or 168 hours), lift mutes, ban accounts and restore accounts.
- Ban disables login and revokes existing sessions.
- View an immutable-in-normal-operation audit history of the last 80 moderation actions. Reasons are optional but recommended.
- Moderators **cannot** moderate staff accounts or assign roles.

## Administrator capabilities

In addition to moderator privileges, admins can restore removed messages and appoint or revoke moderators. All admin accounts are protected from modification through this panel, including by other administrators; use an authenticated Cloudflare D1 operator procedure for emergency admin changes.

## Safety

- D1/session cookie access is validated for **every** API request. The server checks user role and rejects unsigned or regular-member moderation calls with HTTP 401/403.
- POST actions require a same-origin `Origin` header. SQL values are bound with parameters, and user-generated text is rendered with `textContent`, never HTML interpolation.
- Sensitive admin claims cannot be made through public APIs. Only pre-existing admins can appoint `moderator` accounts.
- A confirmation dialog is presented before actions. Records are written to `community_moderation_audit` with actor, action, target ID, optional reason and timestamp.
- Roles are reevaluated per request, and role changes invalidate the target's active login sessions.
- The existing chat and public Big Top application workflows are unchanged.

**Caveat:** No moderation notification email, automated content filter, bulk operations, or staff two-factor authentication is included. Before broad public launch, consider stronger admin authentication, a retention policy, and additional spam controls. Cloudflare dashboard D1 access remains the emergency recovery path.

## Big Top artist approvals

On `/moderation`, sign in as an **administrator** and select **🎪 BIG TOP ARTISTS**. Filter the application inbox by Pending, Approved, Declined, or All. Every submission includes the artist's name, channel, links to their YouTube performances, and optional private contact email. No artist application or contact information is exposed by the staff API to regular members.

- **Approve & feature:** sets the application to `approved`; the public read-only Cloudflare route `/api/bigtop-artists` returns only these approved entries. The existing Big Top front end combines them with its curated `bigtop-artists.json` lineup without adding duplicates by channel.
- **Decline:** changes status to `declined` and withdraws any dynamically featured entries.
- **Return to pending:** removes any dynamically approved entry from the public feed, allowing later reconsideration.
- **Action history:** each change is logged with the staff actor, application ID, timestamp, and optional reason.

The manually featured artists in `bigtop-artists.json` remain separate and cannot be removed through this application inbox. For those, edit the curated file.

The published titles for approved application videos currently use generic names such as “Featured performance 1”; submitted videos and descriptions are otherwise retained. Artist contact email, rate-limiting identifiers, notification status and pending/declined requests are **not** included in public output. Public results have a short cache lifetime, so withdrawing an approved act may take up to roughly 30 seconds to be reflected everywhere.

The artist inbox uses the **existing** `artist_requests` table and `community_moderation_audit` table. No additional database migration is needed.

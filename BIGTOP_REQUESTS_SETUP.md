# Big Top — private artist requests (no GitHub login)

Artists submit directly from `https://cottonmouthclown.com/bigtop#join-the-bigtop`.
The form POSTs to `/api/artist-request` (a **Cloudflare Pages Function**) and stores applications privately in Cloudflare D1. The visitor does **not** need a GitHub account or another login.

## One-time Cloudflare setup (required)

**The form remains disabled until these steps are completed** and the Pages Function can successfully query the database and see its email binding and notification addresses. No requests are lost or falsely reported as submitted.

1. In the Cloudflare account serving this website, open **Workers & Pages → D1 SQL Databases** and create a database named `cottonmouth-bigtop-requests`.
2. In its **Console**, execute the statements from `artist-requests-schema.sql`. This creates the `artist_requests` table, notification-delivery status, and indexes.
3. Open **Workers & Pages → your Pages project → Settings → Bindings** for the **production** environment. Add a **D1 database** binding named exactly `ARTIST_REQUESTS_DB`, pointing to `cottonmouth-bigtop-requests`.
4. Under **Settings → Variables and Secrets** (production), add an **encrypted secret** named `RATE_LIMIT_SECRET` with a unique randomly generated value (e.g. a fresh 32-byte hex string). **Do not commit this value** to GitHub.
5. In Cloudflare **Email Service → Email Sending**, enable outbound email for `cottonmouthclown.com` (the sending domain must be onboarded). Verify your chosen **destination email address** in Cloudflare Email Service.
6. In Cloudflare profile → API Tokens, create a **scoped API token** with **Account → Email Sending → Edit** permission, scoped only to the account that owns this site. In the Pages project's **Settings → Variables and Secrets** (production), save the token as an encrypted **Secret** named `CLOUDFLARE_EMAIL_TOKEN`. Never commit the token to GitHub.
7. Under **Settings → Variables and Secrets** (production), add two text variables:
   - `BIGTOP_NOTIFY_TO` — **Therealcottonmouthclown@gmail.com** (the destination you've selected; verify this inbox in Cloudflare before activation).
   - `BIGTOP_NOTIFY_FROM` — a sender on your onboarded domain, such as `notifications@cottonmouthclown.com` (use the address approved for Cloudflare Email Sending).
8. Redeploy the production Pages deployment so all bindings and variables take effect. Verify that the endpoint returns JSON `{"ready":true}` at `https://cottonmouthclown.com/api/artist-request`. Reload the Big Top and confirm that **SEND MY REQUEST** is enabled.
9. Test one application with your own YouTube links, confirm the notification email arrives at **Therealcottonmouthclown@gmail.com**, and inspect its row in the D1 console. Its `status` should be `pending` and `notification_status` should be `sent`.

**Deployment prerequisite:** This repository must be built/deployed through a **Cloudflare Pages project with Functions enabled** and the repository root as its Pages output. If the site is deployed only as static assets or via a separately configured Worker, the `functions/` directory will not automatically create the endpoint; the route must be integrated with that deployment instead.

## Review requests privately

In Cloudflare's D1 database Console:

```sql
SELECT id, artist_name, channel_url, videos_json, description, contact_email, notification_status, created_at
FROM artist_requests
WHERE status = 'pending'
ORDER BY created_at DESC
LIMIT 100;
```

After reviewing an artist's YouTube content and approving them, **manually** add their videos to `bigtop-artists.json`. The submissions database is never a public source of featured music.

```sql
UPDATE artist_requests SET status = 'approved' WHERE id = 123;
-- or:
UPDATE artist_requests SET status = 'declined' WHERE id = 123;
```

Replace `123` with the actual request ID. Nothing publishes automatically.

## Data handling and abuse protection

- Stores stage name, channel URL, up to three canonical YouTube URLs, optional short bio, optional reply email, approval status, and submission timestamp in a **private** D1 database.
- Uses strict YouTube URL allowlists, field size limits, a hidden bot-trap field, origin checks, and a salted SHA-256 IP-derived rate key (3 accepted requests per network per hour). Does not store raw IP addresses.
- The salted rate key is only for abuse limiting; protect the `RATE_LIMIT_SECRET`. IP sharing or VPN use may cause rate limits for multiple people.
- **Applicant email is optional** and is not published. Every accepted request triggers a server-side owner notification via Cloudflare Email Service. Failed delivery is recorded as `notification_status='failed'` and the saved request remains available to review in D1.
- No automatic deletion policy is currently implemented. Periodically delete declined/old applications and no-longer-needed contact details.

If Cloudflare is not configured, `GET /api/artist-request` returns `{"ready":false}` and the page shows a clear "applications temporarily closed" message. Do not claim the booth is accepting requests until verified.

## Debugging

- A 404 or HTML response at `/api/artist-request` means the Pages Function was not deployed/routed. Check Pages project type and build/output configuration.
- `{"ready":false}` means the D1 binding, `RATE_LIMIT_SECRET`, `EMAIL` send binding, the `BIGTOP_NOTIFY_TO`/`BIGTOP_NOTIFY_FROM` variables, or SQL schema is missing or inaccessible.
- A 429 response means a network hit the per-hour limit.
- A 503 POST response means storage is not ready, so **no success confirmation** is shown.

Official documentation: https://developers.cloudflare.com/pages/functions/bindings/ and https://developers.cloudflare.com/d1/get-started/

## Email notification behavior

On successful submission, the function **first stores the application in D1**, then tries to send an email to `BIGTOP_NOTIFY_TO` using the Cloudflare Email Sending REST API and encrypted `CLOUDFLARE_EMAIL_TOKEN`. The message includes the artist name, their channel, submitted videos, introduction, optional reply email, and database request ID. It does not automatically approve the artist or send an email to the applicant.

If Cloudflare's mail service rejects a notification, the application is **not lost**: its `notification_status` is set to `failed` for later inspection in D1. A `sent` status means the email service accepted the message, not that a recipient opened it. Cloudflare sending requires a verified recipient on the Free plan and an onboarded sending domain. [Email Service setup](https://developers.cloudflare.com/email-service/) · [Workers email API](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/)

**Implementation note:** Pages Functions here uses the Cloudflare Email Sending REST API, not a native Workers `send_email` binding, because the Pages project binding UI does not offer one. The token must have **Email Sending Write/Edit** permissions scoped to this Cloudflare account.

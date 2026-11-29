# Big Top — private artist requests (no GitHub login)

Artists submit directly from `https://cottonmouthclown.com/bigtop#join-the-bigtop`.
The form POSTs to `/api/artist-request` (a **Cloudflare Pages Function**) and stores applications privately in Cloudflare D1. The visitor does **not** need a GitHub account or another login.

## One-time Cloudflare setup (required)

**The form remains disabled until these steps are completed** and the Pages Function can successfully query the database. No requests are lost or falsely reported as submitted.

1. In the Cloudflare account serving this website, open **Workers & Pages → D1 SQL Databases** and create a database named `cottonmouth-bigtop-requests`.
2. In its **Console**, execute the statements from `artist-requests-schema.sql`. This creates the `artist_requests` table and indexes.
3. Open **Workers & Pages → your Pages project → Settings → Bindings** for the **production** environment. Add a **D1 database** binding named exactly `ARTIST_REQUESTS_DB`, pointing to `cottonmouth-bigtop-requests`.
4. Under **Settings → Variables and Secrets** (production), add an **encrypted secret** named `RATE_LIMIT_SECRET` with a unique randomly generated value (e.g. a fresh 32-byte hex string). **Do not commit this value** to GitHub.
5. Redeploy the production Pages deployment so both bindings take effect. Verify that the endpoint returns JSON `{"ready":true}` at `https://cottonmouthclown.com/api/artist-request`. Reload the Big Top and confirm that **SEND MY REQUEST** is enabled.
6. Test one application with your own YouTube links, then view its row in the D1 console. Check its initial `status` is `pending`.

**Deployment prerequisite:** This repository must be built/deployed through a **Cloudflare Pages project with Functions enabled** and the repository root as its Pages output. If the site is deployed only as static assets or via a separately configured Worker, the `functions/` directory will not automatically create the endpoint; the route must be integrated with that deployment instead.

## Review requests privately

In Cloudflare's D1 database Console:

```sql
SELECT id, artist_name, channel_url, videos_json, description, contact_email, created_at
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
- **Email is optional** and is not published. The backend does not send notification emails; review pending rows in Cloudflare.
- No automatic deletion policy is currently implemented. Periodically delete declined/old applications and no-longer-needed contact details.

If Cloudflare is not configured, `GET /api/artist-request` returns `{"ready":false}` and the page shows a clear "applications temporarily closed" message. Do not claim the booth is accepting requests until verified.

## Debugging

- A 404 or HTML response at `/api/artist-request` means the Pages Function was not deployed/routed. Check Pages project type and build/output configuration.
- `{"ready":false}` means the D1 binding, `RATE_LIMIT_SECRET`, or SQL schema is missing or inaccessible.
- A 429 response means a network hit the per-hour limit.
- A 503 POST response means storage is not ready, so **no success confirmation** is shown.

Official documentation: https://developers.cloudflare.com/pages/functions/bindings/ and https://developers.cloudflare.com/d1/get-started/

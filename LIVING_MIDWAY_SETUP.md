# Living Midway — visitor interactions, tickets, secrets and live acts

The Living Midway adds a reactive entry experience to the existing static carnival while preserving the original **OPEN THE GATES → WELCOME TO THE MIDWAY** transition and SVG sign alignment.

## Visitor experience

- **Cottonmouth's greeting:** after entering, show a scripted spoken-style message. The opt-in **HEAR IT** button uses the browser/device's speech synthesizer; this is *not* an original Cottonmouth voice recording. Real voice clips can replace it later.
- **Discovery hotspots:** moon (five clicks) and the forbidden bell/Gary tent unlock hidden lore moments. Accessible controls have button labels and keyboard focus.
- **Nighttime transformation:** between local 7 PM and 6 AM the Midway takes on darker lighting and subtle fog. Visitors can preview night effects during the day. Motion is reduced when OS accessibility settings request reduced motion.
- **Fictional ticket passport:** the first visit, secrets and attraction visits award one-time non-monetary points. They **cannot** be bought, traded, cashed out or redeemed for anything. Guest progress persists locally; signed-in Midway members sync badges to D1 on their account. The Member page displays a passport and badge checklist.
- **Big Top live marquee:** displays the next manually scheduled YouTube premiere or current live show, counts down to the start and links to the Member chat. A visitor can opt in to load a YouTube-nocookie embedded player.
- **Staff show scheduling:** administrators can set a title, artist, official YouTube link, and start/end dates in the **🔴 LIVE SHOWS** tab of `/moderation`. The site does not invent upcoming shows; initially it correctly displays **no show scheduled**.

## Cloudflare setup

This uses the existing production Pages project and the already configured private D1 binding `ARTIST_REQUESTS_DB`. In the Cloudflare D1 console for `cottonmouth-bigtop-requests`, execute `living-midway-schema.sql`. It only creates the `midway_discoveries` and `midway_live_show` tables/indexes and seeds a disabled schedule row.

The existing `COMMUNITY_AUTH_SECRET` and secure session cookie (scoped to `/api/community`) are reused; **no new tokens, secrets or scheduled services** are needed.

The server limits badge IDs to a fixed allowlist and ensures each account earns each badge only once. This is a **lighthearted discovery system**, not tamper-proof competition: badge triggers are intentionally browser-facing so technical users could self-report discoveries. Do not attach monetary rewards to them without replacing the trust model.

Live-show publication is enforced server-side by the existing **admin** role; regular members cannot publish or edit events. The public schedule endpoint returns only an enabled event whose end time is still in the future. The schedule is at most 72 hours long.

## Quick checks

1. Visit `/`, click **ENTER THE MIDWAY**, and verify the original opening transition still completes.
2. View the new greeting; open **🎟 TICKETS**. Click the moon five times, ring the small forbidden bell, and confirm both discoveries appear.
3. Use **🌒 NIGHT** to preview dark mode, or visit after 7 PM local time to see it automatically.
4. Log into `/members` and inspect the synced passport; attraction visits should add one-time badges.
5. Visit `/bigtop` while no premiere is scheduled and confirm it does not show a fabricated date.
6. As an admin, open `/moderation` → **🔴 LIVE SHOWS**, enter a real YouTube event date/URL, publish, and check the marquee. Disable it from the same panel.

Files: `midway-world.js`, `midway-world.css`, `midway-show.js`, Pages Functions `/api/community` and `/api/midway-show`, `living-midway-schema.sql`. Existing Music Tent, member chat, song comments, game and Big Top artist features remain separate.

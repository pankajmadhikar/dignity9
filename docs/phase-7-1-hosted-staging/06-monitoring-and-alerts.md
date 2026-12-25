# 06 — Monitoring and alerts

**Verified on the existing host:** HTTPS `/api/health` returned 200, `/api/ready` returned `database: ready`, and an anonymous session check returned 401. Vercel runtime log sampling found 25 application request timing records with only approved fields (route group, status, duration and standard log metadata); this excluded provider access-log metadata.

**Blocked:** No approved receiver, monitoring credentials or alert ownership were supplied. No alert delivery, acknowledgements or escalation were verified. No WhatsApp/SMS provider was enabled.

| Host signal | Probe and proposed initial alert |
|---|---|
| Web/API and DB | HTTPS health and DB readiness every minute; alert after three consecutive failures. |
| Socket.IO | Dedicated staging-role session and `websocket` handshake; detect disconnected transport separately from HTTP health. Do not retain cookies or event data in monitoring. |
| Redis and worker | Use an authenticated private probe, supervisor state, ready/failed counters and oldest due dispatch; page on a terminal job or backlog older than 15 minutes. |
| Private storage | Authorized read/write/delete on a separate synthetic canary key; alert on failure or missing permissions. Never probe patient objects. |
| Application | Count 5xx by allowlisted route group and latency; exclude request bodies, identifiers, cookie headers, file names, full URLs and bearer query parameters. |
| Backups | Check last successful encrypted upload age, manifest integrity and dates of successful isolated restores; alert on missed export, failed decryption or failed restore. |

When the owner provides a destination, trigger a synthetic alert per alert class against a test target, verify delivery and resolution, and document ownership and time to receipt. Use an approved operational destination rather than patient messaging credentials.

## Staging latency follow-up

The original Vercel function ran in Mumbai while PostgreSQL used the Zurich pooler. A `/api/health` probe makes no DB query; the difference between that and `/api/ready` helped isolate the database connection and round-trip cost. Queue and dashboard reads perform multiple database operations, so inter-region delay accumulates. Moving the function to Frankfurt leaves one longer user-to-function trip but shortens repeated backend-to-database trips.

12 sequential samples per route on the same staging alias and client, using an authenticated staging doctor where required. Timings include reading the response. Figures are in milliseconds.

| Request | Mumbai median / p95 | Frankfurt median / p95 |
|---|---:|---:|
| Health (no DB) | 38 / 68 | 161 / 417 |
| DB readiness | 709 / 1,662 | 209 / 425 |
| Session | 1,607 / 1,732 | 268 / 330 |
| Doctor dashboard | 4,651 / 4,954 | 510 / 788 |
| Patient search | 1,633 / 1,839 | 270 / 1,670 |
| Queue | 3,587 / 3,794 | 418 / 631 |

The first Frankfurt readiness request after promotion took **3.73 s**, outside the repeated sample set; the exact contribution of startup and first connection was not separately measured. Patient search also had a slow outlier. This is a small staging sample, not a latency guarantee. Login, secure cookies, Admin dashboard, staff API and logout passed on the Frankfurt release. No clinical data caching, query or approval-rule changes were part of the region move.

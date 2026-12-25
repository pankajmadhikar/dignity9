# 07 — Staging infrastructure and release

| Component | Hosted staging | Full-stack reference rehearsal |
|---|---|---|
| Frontend, DNS, TLS | [Dedicated Vercel staging alias](https://dignity9-staging.vercel.app/login), managed DNS/HTTPS. Vercel labels its stable alias target “production”; the project is Dignity 9 staging only. | Production-built static files on [Caddy](../../deploy/Caddyfile), verified with locally trusted CA. |
| API and proxy | Existing Node 22 Vercel staging Function, same-origin `/api`, strict write Origin, Secure/HttpOnly/SameSite=Lax cookies. Phase 7 replaced only static frontend artifacts. | Compiled Express bound to loopback, Caddy terminates TLS, `/api` and `/socket.io` forwarded; direct ingress left private. |
| Database | Dedicated Supabase Postgres 17, TLS-verified transaction pooler and restricted runtime role. No Phase 7 hosted migrations. | Postgres 16, five existing migrations applied to fresh fictional DBs and a restored copy checked. |
| Redis and worker | No approved Redis or persistent worker host connected. Queue falls back to refresh; Socket.IO endpoint remains disabled. | Loopback Redis with AOF and separate BullMQ worker; disconnect/retry and restart exercised. |
| Private storage | Upload endpoint disabled; no bucket or existing hosted files. | Private persistent-style directory outside static root; restored report served only via authenticated API. |

## Release and rollback checklist

1. On a trusted Node 22 builder, run `npm ci`, Prisma generate with the repository schema, isolated regression tests and the production build. Enable `VITE_STAGING_DEMO_ACCOUNTS` and its fictional shared password only in dedicated staging builds. The hosted artifact uses Build Output API v3 with `static/`, `functions/clinic-api.func`, and routing for `/api` and the SPA. Keep the staging API and verification CA in the versioned artifact. Never package `.env`, database dumps or operator credentials.
2. Verify that `DATABASE_URL` is for the designated fictional target via hostname and role; check migration history and the existing schema. Phase 7 includes no migrations. For later changes use the reviewed `prisma migrate deploy` procedure with separate migration credentials and a verified backup; never use the demo seed as part of cloud deployment.
3. Configure the release using [Phase 6 environment rules](../phase-6-production-readiness/02-environment-and-secrets.md). Full stack needs an approved domain/TLS ingress and trusted loopback proxy, matching `WEB_ORIGIN` and `PUBLIC_APP_URL`, `DATABASE_URL`, private `REDIS_URL`, storage mode and its restricted credentials. Run API and `npm run start:worker -w apps/api` under separate supervisors, with `ENABLE_REMINDER_DELIVERY=false`. Do not relax per-origin checks or point the public demo to a clinic database.
4. Release to the dedicated staging alias only. Smoke-test the HTTPS asset path, readiness, sign-in/out, role policy, cookie flags and anonymous denial. For the full stack also check Socket.IO, a fictional upload/review, Redis readiness and worker restart without delivery.
5. Retain the previous immutable deployment. If the schema remains compatible, restore the previous artifacts/alias and re-run the smoke tests; then promote the corrected release. If incompatible, pause writes/worker and restore the database and files together to a separate isolated target. Reconcile dispatched jobs before restarting. Check worker startup and backlog age after a restart.

**Observed hosted rollback:** verified the release bundle and DB/anonymous probes on new deployment `dpl_9i7BYNSfr3QNABp23qc4W7SYFcsH`, on prior `dpl_7jVxhD6MypHikUBm6kyCPonuAq4P` after rollback, and again after rolling forward. The browser login smoke ran after roll-forward. No schema reversal or worker swap was involved in the hosted rollback.

**Still needed:** authorization and configuration for a persistent hosted API/Socket.IO and worker profile, an authenticated private Redis instance, a private S3-compatible target or controlled persistent volume, an encrypted off-site backup destination and an operational alert recipient. The local reference passed checks but is not a hosted replacement.

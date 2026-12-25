# 01 — Hosted infrastructure audit

Audit date: 25 Dec 2026. Target: [Dignity 9 staging](https://dignity9-staging.vercel.app/login).

| Component | Observed |
|---|---|
| Web and DNS | Vercel `dignity9/dignity9-staging`, managed `vercel.app` DNS/TLS. At audit start the alias served `dpl_C8pDPUbY9aqgsnurenJ9TfdCXrnv`; the Phase 7.1 approval fix promoted `dpl_H3om4moj9LUqmPEJKVguhChJJsgG` to the same staging alias. Vercel calls the stable alias target Production; this is the dedicated fictional-data staging project. |
| API and ingress | Same-origin `/api` routes to the Node 22 `clinic-api` Function. The approval fix originally ran in Mumbai (`bom1`). A configuration-only release moved it to Frankfurt (`fra1`), closer to the existing Supabase Zurich pooler (`eu-central-2`). The Vercel staging entry point handles Express HTTP only. `/api/health` and `/api/ready` passed. |
| PostgreSQL | Dedicated Supabase project `oterondtubfoiyqzkhtd`, PostgreSQL 17.12. Read-only certificate and hostname-verified connection confirmed five applied migrations, one clinic and four staff. The restricted runtime role cannot create schema objects, read Prisma migration history or delete audit entries. |
| Redis and worker | No `REDIS_URL` configured in the linked Vercel environment. No Dignity 9 service in the accessible Render workspace inventory. No running hosted worker or private Redis identified. |
| Private files | No S3 settings on the linked Vercel environment. Supabase reported zero storage buckets, zero public buckets and zero lab/document file records at audit time. The hosted multipart guard is active. |
| Backups and alerts | No independently managed off-site backup target or approved alert destination available. Supabase dashboard backup plan and retention were not independently verified. |

The Vercel inventory includes the server-side `DATABASE_URL`, staging mode, matched public/web origin, storage mode, delivery flag and public demo-build variables. Secret values are omitted. The Data API was previously reported disabled; the setting was not independently re-checked via the Supabase management plane in this audit.

One pre-existing patient row was present before Phase 7.1 testing. Its contents and provenance were not inspected. No full hosted data export or modification of that record was performed.

## Deployable single-host profile

[`deploy/staging.compose.yml`](../../deploy/staging.compose.yml) and its [Dockerfile](../../deploy/staging.Dockerfile) build the full-stack staging profile for a dedicated Docker host. Caddy serves the built web app and proxies `/api` and `/socket.io` on one HTTPS origin. It shares the API's network namespace so Express remains loopback-only. The API uses private S3-compatible storage; the worker and Redis use an internal Docker network, with no Redis port published. The worker also has outbound network access for PostgreSQL. Messaging is forced off in both application containers.

1. Assign a dedicated staging hostname to the Docker host. Allow TCP 80/443 for Caddy; keep Docker admin access restricted. Keep the Vercel alias as the existing reference until the new host passes validation.
2. In a protected Compose settings file, set `DIGNITY_RELEASE` to the source revision, `DIGNITY_SITE` to the new hostname, and `DIGNITY_API_ENV_FILE`, `DIGNITY_WORKER_ENV_FILE`, `DIGNITY_REDIS_ACL_FILE` and `DIGNITY_DATABASE_CA_FILE` to absolute host paths. Keep these files outside the repository and restrict operator access; the mounted ACL and CA must be readable by their respective container users.
3. Set matching HTTPS `WEB_ORIGIN` and `PUBLIC_APP_URL` in both env files, and supply staging `DATABASE_URL` connections for the restricted app and worker identities. For the native Prisma client use `sslmode=require`, `sslaccept=strict` and `sslcert=/run/dignity/postgres-ca.crt`. Supply the API's S3 settings as described in [private storage](04-private-storage-validation.md). Set an explicit `REDIS_URL` in both env files for startup validation; only the worker connects to Redis in this profile. The API's required value can be `redis://127.0.0.1:6379` since the worker alone drains the PostgreSQL outbox.
4. Supply a Redis ACL file with the default user disabled and a named authenticated BullMQ user. Use a password hash in the mounted ACL where practical, restrict keys to `bull:reminders:*`, and confirm the worker's command permissions against BullMQ. Set the worker connection to `redis://<user>:<encoded-password>@redis:6379`. This profile uses plaintext Redis transport only inside the single-host private bridge. Use a private `rediss://` service with certificate verification if Redis is moved across hosts.
5. Run `docker compose --env-file /secure/dignity9/staging.compose.env -f deploy/staging.compose.yml config --quiet`, then `build api edge` and `up -d --no-build` with the same Compose flags. Deploy only to a dedicated fictional-data staging database. Apply any approved migrations separately; the Compose profile never seeds or migrates automatically. Retain previous images by release tag for rollback and do not remove persistent volumes.

This profile does not provision DNS, an S3 bucket, off-site backup storage or an alert receiver. Their access requirements are in [09](09-remaining-blockers.md).

## API placement and latency follow-up

The Frankfurt validation release is `dpl_FUKNwwapVubg2VZrea1BnHRwTQRZ`. For a prebuilt staging release, copy [`deploy/vercel-staging.function.json`](../../deploy/vercel-staging.function.json) to `.vercel/output/functions/clinic-api.func/.vc-config.json`. It specifies `regions: ["fra1"]` for the Zurich database. The deployment response confirmed frontend ingress from Mumbai with function execution in Frankfurt. Rollback target for the region-only change is `dpl_H3om4moj9LUqmPEJKVguhChJJsgG`.

Repeated measurements from the same client and staging alias are in [06](06-monitoring-and-alerts.md#staging-latency-follow-up). The staging database was not moved or modified as part of the region change. For a long-term India-facing deployment, plan to place both compute and PostgreSQL in the same India region rather than moving only the function back to Mumbai.
